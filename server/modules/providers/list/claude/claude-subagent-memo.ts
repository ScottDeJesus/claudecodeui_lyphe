import fsp from 'node:fs/promises';

import {
  readSubagentTranscripts,
  type SubagentTranscriptResult,
  type SubagentWindow,
} from '@/modules/transcript-engine/index.js';

/*
 * A per-file memo of the transcript engine's subagents answer. A busy chat's history reload asks for
 * every sidechain it has (848 files, 335 MB on the engine's pipe in card b-157 c-2007) whenever any
 * one of them moves; this sends the engine only the files whose stat moved since their answer was stored.
 *
 * The stored value is the engine's raw record, never the converted card, so claudeSubagentTranscriptOf
 * runs on every read and a reused open agent's inFlight still ages out from its stored mtimeMs.
 * A file whose stat fails, or whose answer is { error }, is not stored: it is asked again next time.
 * A file written between the stat and the engine's read is stored under its older stat; the next read
 * sees the newer stat and asks again, so nothing stale outlives one reload.
 */

/**
 * Bytes of record JSON kept. Sized to hold one busy chat's whole sidechain answer (335 MB measured), so
 * its reloads do not evict their own records. These bytes are the memo's own, on top of the history
 * cache: the history path copies each activity (truncateSubagentActivity), so nothing is shared. Heap
 * runs about 1.6x the JSON (303 MiB retained for 540 records, 196 MB of JSON).
 */
const MAX_MEMOISED_RECORD_BYTES = 384 * 1024 * 1024;
/** Backstop for many small files: past this, the least recently read answer is dropped. */
const MAX_MEMOISED_FILES = 4096;

type FileStat = { mtimeMs: number; size: number };
type MemoEntry = FileStat & { record: SubagentTranscriptResult; bytes: number };
type EngineReader = (filePaths: string[], window: SubagentWindow) => Promise<SubagentTranscriptResult[]>;
type StatReader = (filePath: string) => Promise<FileStat | null>;

/** The engine's subagents answers, index-aligned with filePaths, the unmoved ones from the memo. */
export const readSubagentTranscriptsMemoised = createSubagentTranscriptMemo(
  readSubagentTranscripts,
  statOrNull,
  MAX_MEMOISED_RECORD_BYTES,
  MAX_MEMOISED_FILES,
);

export function createSubagentTranscriptMemo(
  readEngine: EngineReader,
  statFile: StatReader,
  maxBytes: number,
  maxFiles: number,
): EngineReader {
  // Insertion order is recency: a hit is deleted and set again, so the first key is the oldest.
  const entries = new Map<string, MemoEntry>();
  let totalBytes = 0;

  function forget(key: string): void {
    const entry = entries.get(key);
    if (!entry) return;
    entries.delete(key);
    totalBytes -= entry.bytes;
  }

  function reuse(key: string, stat: FileStat | null): SubagentTranscriptResult | undefined {
    const entry = entries.get(key);
    if (!entry || !stat || entry.mtimeMs !== stat.mtimeMs || entry.size !== stat.size) return undefined;
    entries.delete(key);
    entries.set(key, entry);
    return entry.record;
  }

  function remember(key: string, stat: FileStat | null, record: SubagentTranscriptResult): void {
    forget(key);
    if (!stat || 'error' in record) return;
    const bytes = JSON.stringify(record).length;
    if (bytes > maxBytes) return;
    entries.set(key, { ...stat, record, bytes });
    totalBytes += bytes;
    for (const oldest of entries.keys()) {
      if (totalBytes <= maxBytes && entries.size <= maxFiles) break;
      forget(oldest);
    }
  }

  return async function readMemoised(filePaths, window) {
    // The stat is taken before the engine reads, so a write racing the read only costs a re-read later.
    const stats = await Promise.all(filePaths.map(statFile));
    const keys = filePaths.map((filePath) => memoKey(filePath, window));
    const reused = keys.map((key, index) => reuse(key, stats[index]));
    const missedIndexes = reused.flatMap((record, index) => (record === undefined ? [index] : []));
    const fresh = await readEngine(missedIndexes.map((index) => filePaths[index]), window);
    const freshByIndex = new Map<number, SubagentTranscriptResult>();
    missedIndexes.forEach((fileIndex, freshIndex) => {
      freshByIndex.set(fileIndex, fresh[freshIndex]);
      remember(keys[fileIndex], stats[fileIndex], fresh[freshIndex]);
    });
    return filePaths.map((filePath, index) => {
      const record = reused[index] ?? freshByIndex.get(index);
      if (record === undefined) throw new Error('subagents memo: no answer for ' + filePath);
      return record;
    });
  };
}

function memoKey(filePath: string, window: SubagentWindow): string {
  return window.from + '\u0000' + window.count + '\u0000' + filePath;
}

/** A file that cannot be stat'ed is not keyed: the engine is asked and answers its { error }. */
async function statOrNull(filePath: string): Promise<FileStat | null> {
  try {
    const stat = await fsp.stat(filePath);
    return { mtimeMs: stat.mtimeMs, size: stat.size };
  } catch (error) {
    if (error instanceof Error && 'code' in error && typeof error.code === 'string') return null;
    throw error;
  }
}
