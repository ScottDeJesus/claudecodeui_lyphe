import { promises as fsPromises, type Dirent } from 'node:fs';
import path from 'node:path';

import parcelWatcher, { type AsyncSubscription, type Event as ParcelEvent } from '@parcel/watcher';

import type { TranscriptFeed } from '@/modules/providers/services/transcript-feed.service.js';
import type { LLMProvider } from '@/shared/types.js';

/**
 * Watches one provider root with @parcel/watcher and hands its transcript events to the transcript feed.
 *
 * Parcel watches directories natively (inotify on Linux), batches create/update/delete events in C++ and
 * never re-lists a directory to learn what changed, so a busy project of thousands of transcripts costs
 * one feed lstat per write instead of one stat per entry per write. Parcel hands no stats: the feed takes
 * its own lstat for every event.
 */

/** The part of the transcript feed a root watcher reports into. */
export type TranscriptFeedReporter = Pick<TranscriptFeed, 'seen' | 'report'>;

// What the watcher never descends into or reports. The deciding filter is a function judged in the event
// callback, never a glob list, so what is reported never rests on how a library reads a glob.
const IGNORED_DIRECTORY_NAMES = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  // Claude writes large tool outputs here, never a transcript, so the watcher does not walk them.
  // Subagent transcripts (under `subagents/`) are watched and reach the transcript feed; the session
  // index's synchronizer refuses them itself.
  'tool-results',
]);
const IGNORED_FILE_NAMES = new Set(['.DS_Store']);
const IGNORED_FILE_SUFFIXES = ['.tmp', '.swp'];

// Parcel's own ignore only keeps it from placing directory watches under the ignored directories; parcel
// resolves each glob against the root, so nothing above a root is judged. It saves watches and decides
// nothing: createWatcherIgnoredMatcher still filters every event.
const PARCEL_IGNORED_DIRECTORY_GLOBS = [...IGNORED_DIRECTORY_NAMES].map((name) => `**/${name}`);

// How many directory levels below a root are watched: a reported file sits at most this many
// directories deep (a file directly in the root is at level 0).
const MAX_WATCH_DEPTH = 6;

const FEED_KIND_BY_PARCEL_TYPE: Record<ParcelEvent['type'], 'add' | 'change' | 'unlink'> = {
  create: 'add',
  update: 'change',
  delete: 'unlink',
};

/**
 * Subscribes to one root, then records every transcript already under it with `feed.seen()`.
 *
 * Parcel reports nothing for files present when it subscribes, so the walk tells the feed the sizes it
 * would otherwise never learn; it publishes nothing, so a boot indexes nothing the initial sync did not.
 * The subscription comes first, so a file created while the walk runs is reported, never missed.
 */
export async function watchProviderRoot(
  provider: LLMProvider,
  rootPath: string,
  feed: TranscriptFeedReporter,
  onError: (error: unknown) => void,
): Promise<AsyncSubscription> {
  const isWatchedPath = createWatchedPathFilter(rootPath);
  const arrivedDirectories = new Set<string>();
  // Folders parcel's root subscription may have missed, each watched by a subscription of its own.
  const nestedSubscriptions = new Map<string, AsyncSubscription>();
  // Folders whose own create a watch reported: parcel watches those itself, so they need no nested subscription.
  const heardDirectories = new Set<string>();
  // Transcripts reported since their last delete, so each is published as an add once per life.
  const reportedTranscripts = new Set<string>();
  let isClosed = false;
  let isDraining = false;

  const subscribe = (directory: string) => parcelWatcher.subscribe(
    directory,
    (error, events) => {
      if (error) {
        onError(error);
        return;
      }
      for (const event of events) {
        handleEvent(event);
      }
    },
    { ignore: PARCEL_IGNORED_DIRECTORY_GLOBS },
  );

  function handleEvent(event: ParcelEvent): void {
    if (!isWatchedPath(event.path)) {
      return;
    }
    if (isWatcherTargetFile(provider, event.path)) {
      reportTranscriptEvent(event);
      return;
    }
    if (event.type === 'delete') {
      heardDirectories.delete(event.path);
      releaseNestedSubscriptions(event.path);
      return;
    }
    // Any other create may be a directory; the drain's readdir tells (a file answers ENOTDIR, and is dropped).
    if (event.type === 'create') {
      heardDirectories.add(event.path);
      arrivedDirectories.add(event.path);
      startDrain();
    }
  }

  // Whichever of a watch and an arrival's listing finds a transcript first reports its add; the other reports at
  // most a change. The universe tail re-reads a file from byte 0 on every add, so a second add doubles its rows.
  function reportTranscriptEvent(event: ParcelEvent): void {
    if (event.type === 'delete') {
      reportedTranscripts.delete(event.path);
      feed.report('unlink', provider, event.path);
      return;
    }
    const kind = growthKindFor(event.type, event.path);
    reportedTranscripts.add(event.path);
    feed.report(kind, provider, event.path);
  }

  // A create already reported is a change. An update to a transcript nothing has reported, in a folder made since
  // boot, is a new file whose create parcel missed before the folder's watch existed: it is an add, so the universe
  // tail reads it from byte 0 instead of starting at its current size.
  function growthKindFor(type: 'create' | 'update', filePath: string): 'add' | 'change' {
    const isReported = reportedTranscripts.has(filePath);
    if (type === 'create') {
      return isReported ? 'change' : 'add';
    }
    return !isReported && isInFolderMadeSinceBoot(filePath) ? 'add' : 'change';
  }

  function isInFolderMadeSinceBoot(filePath: string): boolean {
    for (let folder = path.dirname(filePath); folder.startsWith(rootPath + path.sep); folder = path.dirname(folder)) {
      if (heardDirectories.has(folder) || nestedSubscriptions.has(folder)) {
        return true;
      }
    }
    return false;
  }

  function reportListedTranscript(filePath: string): void {
    if (reportedTranscripts.has(filePath)) {
      return;
    }
    reportedTranscripts.add(filePath);
    feed.report('add', provider, filePath);
  }

  function startDrain(): void {
    if (isDraining || isClosed) {
      return;
    }
    isDraining = true;
    void drainArrivedDirectories()
      .catch(onError)
      .finally(() => {
        isDraining = false;
        if (arrivedDirectories.size > 0) {
          startDrain();
        }
      });
  }

  // Parcel's inotify backend adds a watch to a new directory only once it hears that directory's create, so a
  // folder made inside it first (`mkdir -p <session>/subagents`, a tree moved in) is never watched, and writes
  // in that gap are never heard. So an arriving folder is listed once, its transcripts not yet reported reported
  // as adds, and each folder already inside it whose create no watch reported gets a parcel subscription of its
  // own (a crawl of that small tree only).
  // The root's subscription is never swapped: two parcel subscriptions share inotify watches, and dropping
  // one over the same tree takes the other's watches with it. The listing runs after the nested
  // subscriptions exist, so a write is heard by a watch or found by the listing, never neither.
  async function drainArrivedDirectories(): Promise<void> {
    while (arrivedDirectories.size > 0 && !isClosed) {
      const directories = [...arrivedDirectories];
      arrivedDirectories.clear();
      for (const directory of directories) {
        await watchNestedDirectories(directory);
        await walkWatchedTree(provider, directory, isWatchedPath, reportListedTranscript, onError);
      }
    }
  }

  async function watchNestedDirectories(directory: string): Promise<void> {
    for (const entry of await readDirectoryEntries(directory, onError)) {
      const nestedPath = path.join(directory, entry.name);
      const isCovered = nestedSubscriptions.has(nestedPath) || heardDirectories.has(nestedPath);
      if (!entry.isDirectory() || !isWatchedPath(nestedPath) || isCovered) {
        continue;
      }
      try {
        const nested = await subscribe(nestedPath);
        if (isClosed) {
          await nested.unsubscribe();
          return;
        }
        nestedSubscriptions.set(nestedPath, nested);
      } catch (error) {
        onError(new Error(`Could not watch ${nestedPath}, a folder that arrived inside a new folder`, { cause: error }));
      }
    }
  }

  // A deleted folder takes the nested subscriptions at or below it along; their watches died with it.
  function releaseNestedSubscriptions(deletedPath: string): void {
    for (const [nestedPath, nested] of nestedSubscriptions) {
      if (nestedPath === deletedPath || nestedPath.startsWith(deletedPath + path.sep)) {
        nestedSubscriptions.delete(nestedPath);
        void nested.unsubscribe().catch(onError);
      }
    }
  }

  const rootSubscription = await subscribe(rootPath);

  const close = async (): Promise<void> => {
    isClosed = true;
    const nested = [...nestedSubscriptions.values()];
    nestedSubscriptions.clear();
    await Promise.all(nested.map((subscription) => subscription.unsubscribe()));
    await rootSubscription.unsubscribe();
  };

  try {
    await walkWatchedTree(provider, rootPath, isWatchedPath, (filePath) => feed.seen(provider, filePath, undefined), onError);
  } catch (error) {
    await close();
    throw error;
  }
  return { unsubscribe: close };
}

/**
 * Filters watcher events to provider-specific session artifact file types.
 */
export function isWatcherTargetFile(provider: LLMProvider, filePath: string): boolean {
  if (provider === 'opencode') {
    return path.basename(filePath) === 'opencode.db';
  }

  return filePath.endsWith('.jsonl');
}

/**
 * Builds the watcher's ignore matcher for one watch root.
 *
 * Only the part of the path below `rootPath` is judged, so a home directory that happens to sit under
 * a `build` or `dist` directory cannot hide a whole provider. Segments match whole: a child called
 * `..archive` or a file called `subagents.jsonl` is inside the root and still watched.
 */
export function createWatcherIgnoredMatcher(rootPath: string): (filePath: string) => boolean {
  return (filePath: string) => {
    const relativePath = path.relative(rootPath, filePath);
    // Outside the root is `..` as a whole component, or an absolute result (another drive on Windows).
    const isOutsideRoot = relativePath === '..'
      || relativePath.startsWith(`..${path.sep}`)
      || path.isAbsolute(relativePath);
    if (!relativePath || isOutsideRoot) {
      return false;
    }

    const segments = relativePath.split(path.sep);
    const baseName = segments[segments.length - 1];
    if (IGNORED_FILE_NAMES.has(baseName) || IGNORED_FILE_SUFFIXES.some((suffix) => baseName.endsWith(suffix))) {
      return true;
    }

    return segments.some((segment) => IGNORED_DIRECTORY_NAMES.has(segment));
  };
}

function createWatchedPathFilter(rootPath: string): (filePath: string) => boolean {
  const isIgnored = createWatcherIgnoredMatcher(rootPath);
  return (filePath: string) => !isIgnored(filePath) && isWithinWatchDepth(rootPath, filePath);
}

function isWithinWatchDepth(rootPath: string, filePath: string): boolean {
  const directoryLevels = path.relative(rootPath, filePath).split(path.sep).length - 1;
  return directoryLevels <= MAX_WATCH_DEPTH;
}

/** Hands every transcript under `startDirectory` that the root watches to `onTranscript`. */
async function walkWatchedTree(
  provider: LLMProvider,
  startDirectory: string,
  isWatchedPath: (filePath: string) => boolean,
  onTranscript: (filePath: string) => void,
  onError: (error: unknown) => void,
): Promise<void> {
  const directories = [startDirectory];
  for (let directory = directories.pop(); directory !== undefined; directory = directories.pop()) {
    for (const entry of await readDirectoryEntries(directory, onError)) {
      const entryPath = path.join(directory, entry.name);
      if (!isWatchedPath(entryPath)) {
        continue;
      }
      // Dirent types come from readdir itself and never follow a symlink, as the watcher never does.
      if (entry.isDirectory()) {
        directories.push(entryPath);
      } else if (entry.isFile() && isWatcherTargetFile(provider, entryPath)) {
        onTranscript(entryPath);
      }
    }
  }
}

async function readDirectoryEntries(directory: string, onError: (error: unknown) => void): Promise<Dirent[]> {
  try {
    return await fsPromises.readdir(directory, { withFileTypes: true });
  } catch (error) {
    // A directory removed while the walk ran, or a created path that is a file, has nothing to list.
    const isGone = typeof error === 'object' && error !== null && 'code' in error
      && (error.code === 'ENOENT' || error.code === 'ENOTDIR');
    if (!isGone) {
      // One unreadable directory must not cost the rest of the root its sizes, so the walk goes on.
      onError(new Error(`Could not list ${directory} while recording existing transcripts`, { cause: error }));
    }
    return [];
  }
}
