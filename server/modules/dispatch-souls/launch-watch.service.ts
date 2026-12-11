import fs from 'node:fs';
import path from 'node:path';

import { watchDirectory, type DirectoryWatch } from '@/shared/directory-watch.service.js';

import { CHAIN_RECORD_FILE } from './chain-record.transport.js';
import {
  CHILD_LOG_FILE,
  CHILD_LOG_HEAD_BYTES,
  CHILD_PID_FILE,
  LAUNCHER_PID_FILE,
  RESULT_FILE,
  SPEC_FILE,
} from './soul-launch.transport.js';

/**
 * What tells the souls lane that something its snapshot reads was written, and WHAT.
 *
 * Every watch here is `watchDirectory`: the launch root and the chains root, one watch per directory
 * in each (EVERY directory, not only the six-hour window's: a launch resumed after a day writes into an
 * old directory), and the pacer's `cpu-wait` folder. What counts, by directory:
 *   - a root: any event naming a child. A child that is a directory and unwatched gets its watch, one
 *     that is gone loses it; either way it names that child.
 *   - a launch directory: the spec, the receipt and the two pid files on any event; the child's log only
 *     while the lane does not yet hold the launch's served model and the log is still inside the head
 *     the model is read from — the write that takes it past that head is the last of it that counts.
 *     It names that launch.
 *   - a chain directory: its record. It names that chain.
 *   - the cpu-wait folder: a marker, `<launch id>.json`. It names that launch.
 * The name is how the lane reads again only what moved (`launch-read-cache.ts`). A lost child watch armed
 * again names its own directory; a lost root or cpu-wait watch lists its root again and names EVERYTHING:
 * what happened while it was blind is unknown, so the next reading is a full one.
 *
 * A root's watch is ARMED BEFORE THE ROOT IS LISTED (the order `deploy/dev-supervisor/watch.mjs` learned),
 * so a directory born during `start` is in the listing or reported by the watch, never in neither.
 * `onMove` is not settled here: a burst of writes is the caller's to gather.
 */

export type LaunchWatch = { start(): void; stop(): void };

/** What one counted event moved: one launch, one chain, or, after a root's blind spot, everything. */
export type LaunchMove =
  | { kind: 'launch'; launchId: string }
  | { kind: 'chain'; chainId: string }
  | { kind: 'everything' };

const EVERYTHING: LaunchMove = { kind: 'everything' };

export type LaunchWatchDependencies = {
  soulsRoot: string;
  chainsRoot: string;
  cpuWaitDir: string;
  /** Whether the lane already holds this launch's served model. */
  modelKnown: (launchId: string) => boolean;
  /** Something the snapshot reads was written, in what `move` names. Not settled here: the caller settles. */
  onMove: (move: LaunchMove) => void;
  logError: (message: string) => void;
};

/** The files of a launch directory any write of which may change the launch's snapshot. */
const LAUNCH_RECORD_FILES: ReadonlySet<string> = new Set([SPEC_FILE, RESULT_FILE, LAUNCHER_PID_FILE, CHILD_PID_FILE]);

/** The extension a CPU-wait marker carries, `<launch id>.json` (`hooks/plan_runner/pacer/cpu_marker.py`). */
const CPU_WAIT_MARKER_EXT = '.json';

/** How one root's children are watched: which of a child's files count, and what an event in it moved. */
type ChildRule = {
  counts: (childName: string) => (fileName: string) => boolean;
  moved: (childName: string) => LaunchMove;
};

export function createLaunchWatch(dependencies: LaunchWatchDependencies): LaunchWatch {
  const { soulsRoot, chainsRoot, cpuWaitDir, modelKnown, onMove, logError } = dependencies;
  /** Absolute child directory → its watch, for both roots. */
  const childWatches = new Map<string, DirectoryWatch>();
  /** Launches whose log has grown past the model's head: no later write to it counts. */
  const logsPastHead = new Set<string>();
  let rootWatches: DirectoryWatch[] = [];
  let isRunning = false;

  const countsInLaunch = (launchId: string, fileName: string): boolean => {
    if (LAUNCH_RECORD_FILES.has(fileName)) return true;
    if (fileName !== CHILD_LOG_FILE || logsPastHead.has(launchId) || modelKnown(launchId)) return false;
    if (fileSize(path.join(soulsRoot, launchId, fileName)) >= CHILD_LOG_HEAD_BYTES) logsPastHead.add(launchId);
    return true;
  };
  const launchRule: ChildRule = {
    counts: (launchId) => (fileName) => countsInLaunch(launchId, fileName),
    moved: (launchId) => ({ kind: 'launch', launchId }),
  };
  const chainRule: ChildRule = {
    counts: () => (fileName) => fileName === CHAIN_RECORD_FILE,
    moved: (chainId) => ({ kind: 'chain', chainId }),
  };

  const watchChild = (root: string, childName: string, rule: ChildRule): void => {
    const dir = path.join(root, childName);
    if (childWatches.has(dir)) return;
    const counts = rule.counts(childName);
    const move = rule.moved(childName);
    childWatches.set(dir, watchDirectory<true>({
      dir,
      classify: (_kind, fileName) => (counts(fileName) ? true : null),
      onInterest: () => onMove(move),
      onRearm: () => onMove(move),
      logError,
    }));
  };

  const dropChild = (root: string, childName: string): void => {
    const dir = path.join(root, childName);
    childWatches.get(dir)?.close();
    childWatches.delete(dir);
    if (root === soulsRoot) logsPastHead.delete(childName);
  };

  /** One event named `childName` in `root`: its watch is opened or closed to match what is there now. */
  const followChild = (root: string, childName: string, rule: ChildRule): void => {
    if (isDirectory(path.join(root, childName))) watchChild(root, childName, rule);
    else dropChild(root, childName);
  };

  /** Every directory now in `root` watched, and every watched one no longer there dropped. */
  const relist = (root: string, rule: ChildRule): void => {
    const present = new Set(listDirectories(root, logError));
    for (const childName of present) watchChild(root, childName, rule);
    const prefix = root + path.sep;
    for (const dir of [...childWatches.keys()]) {
      const childName = path.basename(dir);
      if (dir.startsWith(prefix) && !present.has(childName)) dropChild(root, childName);
    }
  };

  const watchRoot = (root: string, rule: ChildRule): DirectoryWatch => {
    const watch = watchDirectory<string>({
      dir: root,
      classify: (_kind, childName) => (childName === '' ? null : childName),
      onInterest: (childName) => {
        followChild(root, childName, rule);
        onMove(rule.moved(childName));
      },
      onRearm: () => {
        relist(root, rule);
        onMove(EVERYTHING);
      },
      logError,
    });
    // Listed only once its watch stands: a directory made in between is in one or the other.
    relist(root, rule);
    return watch;
  };

  return {
    start(): void {
      if (isRunning) return;
      isRunning = true;
      rootWatches = [
        watchRoot(soulsRoot, launchRule),
        watchRoot(chainsRoot, chainRule),
        watchDirectory<string>({
          dir: cpuWaitDir,
          classify: (_kind, fileName) => launchIdOfMarker(fileName),
          onInterest: (launchId) => onMove({ kind: 'launch', launchId }),
          onRearm: () => onMove(EVERYTHING),
          logError,
        }),
      ];
    },
    stop(): void {
      if (!isRunning) return;
      isRunning = false;
      for (const watch of rootWatches) watch.close();
      rootWatches = [];
      for (const watch of childWatches.values()) watch.close();
      childWatches.clear();
      logsPastHead.clear();
    },
  };
}

/** The launch a cpu-wait marker is named for, or `null` for any other file. */
function launchIdOfMarker(fileName: string): string | null {
  if (!fileName.endsWith(CPU_WAIT_MARKER_EXT)) return null;
  const launchId = fileName.slice(0, -CPU_WAIT_MARKER_EXT.length);
  return launchId === '' ? null : launchId;
}

/** The directories in `root`; none while it is missing, which its own watch waits out. */
function listDirectories(root: string, logError: (message: string) => void): string[] {
  try {
    return fs.readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  } catch (error) {
    if (!isMissing(error)) logError(`cannot list ${root}: ${error instanceof Error ? error.message : String(error)}`);
    return [];
  }
}

function isDirectory(file: string): boolean {
  try {
    return fs.statSync(file, { throwIfNoEntry: false })?.isDirectory() === true;
  } catch {
    // Unreadable is not a launch this lane can read either; its watch would fail the same way.
    return false;
  }
}

function fileSize(file: string): number {
  try {
    return fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0;
  } catch {
    // A log the lane cannot stat is one it cannot read the model from: the write still counts.
    return 0;
  }
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}
