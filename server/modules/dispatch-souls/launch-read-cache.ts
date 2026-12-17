import fs from 'node:fs';
import path from 'node:path';

import type { SoulLaunchSnapshot } from '@/shared/types.js';

import { chainsRootBeside, readChainRecord } from './chain-record.transport.js';
import type { LaunchMove } from './launch-watch.service.js';
import { isLaunchStillOut, readLaunchFiles, type SoulLaunchFiles } from './soul-launch.transport.js';

/**
 * The souls lane's memory between readings, so a reading costs what moved and not what exists.
 *
 * The launch root holds a fortnight of launches, about a thousand of them inside the lane's six-hour window, and
 * almost all have ended: their files can never change again. Read whole at every write of any running soul they
 * cost 5,100 opens and 141 ms of CPU a pass (card b-157-c-2401). So the launch watch names what each write moved
 * (`LaunchMove`), and this keeps every folder's mtime for each root and, for each launch in the window, the files
 * it last read. A reading reads again only:
 *   - a launch or chain the watch named since the last reading (its folder is stat'd again too),
 *   - a launch or chain not read yet,
 *   - every launch with no receipt: its pids' liveness and its cpu-wait marker change with no write.
 * Every other launch is handed back as read and classified again by the caller against the current clock, so a
 * launch still ages out of the window with no I/O.
 *
 * A blind spot (a root's or `cpu-wait/`'s watch lost and armed again) forgets everything, and the next reading is
 * a full one, as every reading was before.
 *
 * The brief line is kept with the rest although the brief lives outside the launch folder and is not watched: the
 * launcher writes it before `spec.json`, so what was read with the spec is what a full read reads.
 *
 * One lane per server process owns one of these (`dispatch-souls.module.ts`) and shares it with the purple dot's
 * reader (`running-launchers.service.ts`) through {@link laneReadCacheFor}, for its own root only.
 */

/** What the lane remembers between readings, and the doors a reading asks it through. */
export type LaunchReadCache = {
  /** The watch named what a write moved: that launch or chain is read again, or, after a blind spot, everything is. */
  mark(move: LaunchMove): void;
  /** `listLaunchDirs`' answer for the launch root, stat'ing only the folders named since the last listing. */
  listLaunchDirs(soulsRoot: string, notOlderThanMs: number): string[];
  /** One launch's files: as last read when it has a receipt and was not named since, read again otherwise. */
  launchFiles(dir: string, launchId: string, servedModelByLaunchId?: Map<string, string>): SoulLaunchFiles;
  /** `readDispatcherChainLaunchIds`' answer, reading again only the chains named since or not read yet. */
  dispatcherChainLaunchIds(soulsRoot: string, notOlderThanMs: number): Set<string>;
  /** Ends a reading: forgets every launch it did not list, and every name the watch gave that it did not need. */
  keepOnly(listedLaunchIds: readonly string[]): void;
  /** With no I/O, for the purple dot: the launches in the window as last read; `null` before the first listing. */
  heldLaunches(notOlderThanMs: number): SoulLaunchFiles[] | null;
  /** With no I/O: the chain folders in the window; `null` before the first listing. */
  heldChainIds(notOlderThanMs: number): string[] | null;
  /** With no I/O: the launch ids the dispatcher's chains in the window hold; `null` before the first listing. */
  heldDispatcherChainLaunchIds(notOlderThanMs: number): Set<string> | null;
};

/** One root's folders as last seen. */
type FolderIndex = {
  /** Folder name → its mtime, for EVERY folder in the root (a launch resumed after a day writes into an old one); `null` until listed whole. */
  mtimeMsByName: Map<string, number> | null;
  /** Folders the watch named since the last listing: stat'd again before the next listing is answered. */
  named: Set<string>;
};

export function createLaunchReadCache(): LaunchReadCache {
  const launchIndex: FolderIndex = { mtimeMsByName: null, named: new Set() };
  const chainIndex: FolderIndex = { mtimeMsByName: null, named: new Set() };
  const filesByLaunchId = new Map<string, SoulLaunchFiles>();
  const launchesToReread = new Set<string>();
  /** Chain id → the launch ids its record holds when the dispatcher walks it, `[]` when it does not. */
  const dispatcherLaunchIdsByChainId = new Map<string, readonly string[]>();
  const chainsToReread = new Set<string>();

  /**
   * `names` with every launch this cache holds that is still out, however old its folder (a single-session gate has no
   * wall cap, and a running launch's folder mtime is frozen at its start); ascending by name, as `listLaunchDirs` answers.
   */
  const withLaunchesStillOut = (names: readonly string[]): string[] => {
    const listed = new Set(names);
    for (const [launchId, files] of filesByLaunchId) if (isHeldStillOut(files)) listed.add(launchId);
    return [...listed].sort();
  };

  const forgetEverything = (): void => {
    for (const index of [launchIndex, chainIndex]) {
      index.mtimeMsByName = null;
      index.named.clear();
    }
    filesByLaunchId.clear();
    launchesToReread.clear();
    dispatcherLaunchIdsByChainId.clear();
    chainsToReread.clear();
  };

  return {
    mark(move) {
      switch (move.kind) {
        case 'launch':
          launchIndex.named.add(move.launchId);
          launchesToReread.add(move.launchId);
          return;
        case 'chain':
          chainIndex.named.add(move.chainId);
          chainsToReread.add(move.chainId);
          return;
        case 'everything':
          forgetEverything();
          return;
        default: {
          const unhandled: never = move;
          throw new Error(`unknown launch move ${JSON.stringify(unhandled)}`);
        }
      }
    },
    listLaunchDirs(soulsRoot, notOlderThanMs) {
      const listedWhole = launchIndex.mtimeMsByName === null;
      const inWindow = listIndexed(launchIndex, soulsRoot, notOlderThanMs);
      // A root listed whole asks the disk once for the folders past the window that are still out; after that the held
      // reading answers (`withLaunchesStillOut`), since a launch with no receipt is read again at every reading.
      const pastWindow = listedWhole && launchIndex.mtimeMsByName !== null
        ? [...launchIndex.mtimeMsByName]
          .filter(([name, mtimeMs]) => mtimeMs < notOlderThanMs && isLaunchStillOut(path.join(soulsRoot, name)))
          .map(([name]) => name)
        : [];
      return withLaunchesStillOut([...inWindow, ...pastWindow]);
    },
    launchFiles(dir, launchId, servedModelByLaunchId) {
      const held = filesByLaunchId.get(launchId);
      if (held !== undefined && held.result !== null && !launchesToReread.has(launchId)) return held;
      const files = readLaunchFiles(dir, launchId, servedModelByLaunchId);
      filesByLaunchId.set(launchId, files);
      launchesToReread.delete(launchId);
      return files;
    },
    dispatcherChainLaunchIds(soulsRoot, notOlderThanMs) {
      const chainsRoot = chainsRootBeside(soulsRoot);
      const listed = listIndexed(chainIndex, chainsRoot, notOlderThanMs);
      for (const chainId of listed) {
        if (dispatcherLaunchIdsByChainId.has(chainId) && !chainsToReread.has(chainId)) continue;
        const chain = readChainRecord(chainsRoot, chainId);
        // A torn or missing record names nothing this pass and, never kept, is read again at the next one.
        if (chain === null) dispatcherLaunchIdsByChainId.delete(chainId);
        else dispatcherLaunchIdsByChainId.set(chainId, chain.dispatcherMarked ? chain.launchIds : []);
      }
      keepListed(dispatcherLaunchIdsByChainId, listed);
      chainsToReread.clear();
      return launchIdsOf(dispatcherLaunchIdsByChainId, listed);
    },
    keepOnly(listedLaunchIds) {
      keepListed(filesByLaunchId, listedLaunchIds);
      launchesToReread.clear();
    },
    heldLaunches(notOlderThanMs) {
      if (launchIndex.mtimeMsByName === null) return null;
      const held: SoulLaunchFiles[] = [];
      for (const launchId of withLaunchesStillOut(namesInWindow(launchIndex.mtimeMsByName, notOlderThanMs))) {
        const files = filesByLaunchId.get(launchId);
        if (files !== undefined) held.push(files);
      }
      return held;
    },
    heldChainIds: (notOlderThanMs) =>
      chainIndex.mtimeMsByName === null ? null : namesInWindow(chainIndex.mtimeMsByName, notOlderThanMs),
    heldDispatcherChainLaunchIds: (notOlderThanMs) =>
      chainIndex.mtimeMsByName === null
        ? null
        : launchIdsOf(dispatcherLaunchIdsByChainId, namesInWindow(chainIndex.mtimeMsByName, notOlderThanMs)),
  };
}

/**
 * Where a reading of the incremental lane and a full read of the same tree at the same clock disagree, one line per
 * launch: the full read is the reference the incremental one must equal while it proves itself on the live server.
 */
export function differencesFromFullRead(
  incremental: readonly SoulLaunchSnapshot[],
  full: readonly SoulLaunchSnapshot[],
): string[] {
  const incrementalById = new Map(incremental.map((snapshot) => [snapshot.launch_id, snapshot]));
  const fullById = new Map(full.map((snapshot) => [snapshot.launch_id, snapshot]));
  const differences: string[] = [];
  for (const launchId of new Set([...incrementalById.keys(), ...fullById.keys()])) {
    const mine = incrementalById.get(launchId);
    const reference = fullById.get(launchId);
    if (mine === undefined || reference === undefined) {
      differences.push(`${launchId}: only the ${mine === undefined ? 'full' : 'incremental'} read carries it`);
      continue;
    }
    const mineFields = new Map<string, unknown>(Object.entries(mine));
    const referenceFields = new Map<string, unknown>(Object.entries(reference));
    const differing = [...new Set([...mineFields.keys(), ...referenceFields.keys()])].filter(
      (key) => JSON.stringify(mineFields.get(key)) !== JSON.stringify(referenceFields.get(key)),
    );
    if (differing.length > 0) differences.push(`${launchId}: ${differing.join(', ')} differ`);
  }
  return differences;
}

/** The one lane's cache in this process and the root it reads, shared with the purple dot's reader. */
let laneCache: { soulsRoot: string; cache: LaunchReadCache } | null = null;

/** Called by the lane when it starts: the dot's reader may now read `soulsRoot`'s launches from `cache`. */
export function shareLaneReadCache(soulsRoot: string, cache: LaunchReadCache): void {
  laneCache = { soulsRoot, cache };
}

/** Called by the lane when it stops: a cache no watch keeps honest must not be read. */
export function withdrawLaneReadCache(cache: LaunchReadCache): void {
  if (laneCache?.cache === cache) laneCache = null;
}

/** The running lane's cache when it reads `soulsRoot`, else `null`: a hermetic root is walked whole. */
export function laneReadCacheFor(soulsRoot: string): LaunchReadCache | null {
  return laneCache !== null && laneCache.soulsRoot === soulsRoot ? laneCache.cache : null;
}

/** The index's folders written to since `notOlderThanMs`: listed whole the first time, else only the named ones stat'd again. */
function listIndexed(index: FolderIndex, root: string, notOlderThanMs: number): string[] {
  if (index.mtimeMsByName === null) index.mtimeMsByName = readFolderMtimes(root);
  else for (const name of index.named) restat(index.mtimeMsByName, root, name);
  index.named.clear();
  return index.mtimeMsByName === null ? [] : namesInWindow(index.mtimeMsByName, notOlderThanMs);
}

/** Every folder in `root` with its mtime; `null` when the root cannot be listed, so the next reading tries again. */
function readFolderMtimes(root: string): Map<string, number> | null {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    // A root not made yet is an empty lane, as `listLaunchDirs` reads it; its own watch reports its birth.
    return null;
  }
  const mtimes = new Map<string, number>();
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    try {
      mtimes.set(entry.name, fs.statSync(path.join(root, entry.name)).mtimeMs);
    } catch {
      continue; // vanished between the listing and the stat
    }
  }
  return mtimes;
}

/** One named folder's mtime read again, or the folder forgotten when it is gone or no folder. */
function restat(mtimes: Map<string, number>, root: string, name: string): void {
  try {
    const stat = fs.statSync(path.join(root, name), { throwIfNoEntry: false });
    if (stat?.isDirectory() === true) mtimes.set(name, stat.mtimeMs);
    else mtimes.delete(name);
  } catch {
    mtimes.delete(name); // unreadable is not a folder any reading could read either
  }
}

/** A launch as last read with no receipt and its launcher or child still the process it recorded. */
function isHeldStillOut(files: SoulLaunchFiles): boolean {
  return files.result === null && (files.launcherAlive || files.childAlive);
}

/** Ascending by name, as `listLaunchDirs` answers: the launcher's ids are timestamps, so this is by start. */
function namesInWindow(mtimes: ReadonlyMap<string, number>, notOlderThanMs: number): string[] {
  const names: string[] = [];
  for (const [name, mtimeMs] of mtimes) if (mtimeMs >= notOlderThanMs) names.push(name);
  return names.sort();
}

function keepListed<T>(byName: Map<string, T>, listed: readonly string[]): void {
  const keep = new Set(listed);
  for (const name of [...byName.keys()]) if (!keep.has(name)) byName.delete(name);
}

function launchIdsOf(byChainId: ReadonlyMap<string, readonly string[]>, chainIds: readonly string[]): Set<string> {
  const launchIds = new Set<string>();
  for (const chainId of chainIds) for (const launchId of byChainId.get(chainId) ?? []) launchIds.add(launchId);
  return launchIds;
}
