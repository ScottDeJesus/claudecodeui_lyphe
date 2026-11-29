import path from 'node:path';

import type { TranscriptFileEvent } from '@/modules/providers/index.js';
import { tailTranscript, type TranscriptTailAnswer, type TranscriptToolCall } from '@/modules/transcript-engine/index.js';

/**
 * The byte-offset tail: files that are appended to, followed live, with no replay.
 *
 * This is the whole of the mechanics and none of the meaning — it hands over the TOOL CALLS in each
 * appended window's complete lines, as the transcript engine found them (`tailTranscript`, the
 * `tail` verb of rust/transcript-engine/src/tail.rs), and knows no tool name and no star. It is
 * separated from the transcript tap because the two change for different reasons: the offsets and
 * the windowed read would be untouched by a new tool name, and the tap's mapping would be untouched
 * by a change to how history is skipped.
 *
 * The tail is TOLD, never looking: the transcript feed hands it every add, change and unlink of a
 * file with the size it reached, and the tail asks the engine for one window at a time from its
 * offset toward that size. It asks only of what the feed tells it, so while nothing is written it
 * does no work at all.
 *
 * Offsets are in MEMORY and never on disk, which is the point rather than an omission. The durable
 * cursors next door (`ep_cursors`) are right for a prose index and wrong for a live tap: shared with
 * them, this would replay months of history into the canvas on first paint, and two consumers
 * advancing one cursor would starve each other. A transcript older than the process starts at the
 * size the feed knew before its first change, so its history is never read.
 */

/** Ceiling on how much of one file is read per pass, so a burst of output cannot balloon the heap. */
const MAX_READ_BYTES = 4 * 1024 * 1024;

export type TranscriptTailDependencies = {
  /** The directory whose `*.jsonl` files are followed, at any depth below it. */
  root: string;
  /** The transcript feed's door: every add, change and unlink with its size. Returns the unsubscribe. */
  subscribe: (listener: (event: TranscriptFileEvent) => void) => () => void;
  /** The tool calls the engine found in one appended window, with the file they came from. Called in file order, once per window that holds any. */
  onCalls: (file: string, calls: TranscriptToolCall[]) => void;
  /** The server has no logger; a module that must say something takes a closure. */
  logError: (message: string) => void;
};

export type TranscriptTail = { start(): void; stop(): void };

/**
 * Consumed by `universe-transcript.tap.ts`, which turns the tool calls this hands over into rows.
 */
export function createTranscriptTail(dependencies: TranscriptTailDependencies): TranscriptTail {
  /** Bytes consumed of each known file: the start of the first line not yet parsed. */
  const offsets = new Map<string, number>();

  /**
   * The files whose trouble has already been reported — a read that failed, or a record too long to
   * fit the window — cleared as soon as one reads cleanly. A live transcript is written to many times
   * a second, so without this a file would write one identical line per event for as long as the
   * condition lasted, and a corpus-wide permission fault would bury the journal.
   */
  const reported = new Set<string>();

  /** True from a window the engine could not answer until it answers one: one line for the whole outage. */
  let isEngineUnanswered = false;

  let running = false;
  let unsubscribe: (() => void) | null = null;

  /** The files being read right now: one read per file at a time. */
  const reading = new Set<string>();
  /** The size each running read goes on to: an event that lands mid-read raises it. */
  const targets = new Map<string, number>();
  const rootPrefix = path.resolve(dependencies.root) + path.sep;

  /** Logs `message` once for `file`, unless its trouble is already reported. */
  const reportOnce = (file: string, message: string): void => {
    if (reported.has(file)) return;
    reported.add(file);
    dependencies.logError(message);
  };

  /**
   * Asks the engine for the tool calls in at most one window of what was appended since `offset`, and
   * returns the new offset. Never throws.
   */
  const readAppended = async (file: string, offset: number, size: number): Promise<number> => {
    let answer: TranscriptTailAnswer;
    try {
      answer = await tailTranscript({ file, offset, size, window: MAX_READ_BYTES });
    } catch (error) {
      // The engine could not answer, so the window is skipped, never read late: read at a later answer,
      // its calls would be stamped with that later time. One line says so until a window is answered.
      if (!isEngineUnanswered) {
        isEngineUnanswered = true;
        dependencies.logError(
          `[Universe] the transcript engine could not answer for ${file}, so appended windows are skipped until it answers: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      return size;
    }
    isEngineUnanswered = false;
    if ('error' in answer) {
      reportOnce(file, `[Universe] could not read the transcript at ${file}: ${answer.error}`);
      return offset;
    }
    if (answer.skipped) {
      // One record is longer than the window and no amount of waiting will complete it (a transcript line
      // of 7.9 MB is in the corpus today). Leaving the offset there would keep the file dark forever, so
      // the engine stepped over it and the tail resumes at the next line.
      reportOnce(file, `[Universe] skipped an oversized transcript record in ${file}: over ${MAX_READ_BYTES} bytes with no line break`);
      return answer.next;
    }
    // A window that ends inside a half-flushed line answers `next` at that line's start, so the line is
    // read once and whole when the event that completes it arrives.
    if (answer.calls.length > 0) dependencies.onCalls(file, answer.calls);
    reported.delete(file);
    return answer.next;
  };

  /**
   * Reads `file` from its offset toward `size`, window after window, unless a read of it is already
   * running — then that read is handed `size` as its new target and goes on to it before it ends. A pass
   * that leaves the offset where it was (a half-flushed line) stops: the event that completes the line
   * starts the next read.
   */
  const readTo = async (file: string, size: number): Promise<void> => {
    targets.set(file, size);
    if (reading.has(file)) return;
    reading.add(file);
    try {
      while (running) {
        const offset = offsets.get(file);
        const target = targets.get(file);
        if (offset === undefined || target === undefined || offset >= target) return;
        const next = await readAppended(file, offset, target);
        // An event that moved the offset while this pass read (an add, a shrink, an unlink) wins.
        if (offsets.get(file) !== offset) continue;
        offsets.set(file, next);
        if (next === offset && targets.get(file) === target) return;
      }
    } finally {
      reading.delete(file);
      targets.delete(file);
    }
  };

  /**
   * The feed's event, for a `*.jsonl` under root. A change to a file this tail holds no offset for starts
   * where the feed last knew the file, so a transcript older than the process is read from where its
   * new writing starts and never from 0. No stat is taken here: the event carries the size.
   */
  const onFeedEvent = (event: TranscriptFileEvent): void => {
    const file = event.filePath;
    if (!file.startsWith(rootPrefix) || !file.endsWith('.jsonl')) return;
    if (event.kind === 'unlink') {
      offsets.delete(file);
      targets.delete(file);
      return;
    }
    const known = event.kind === 'add' ? 0 : (offsets.get(file) ?? event.previousSize ?? event.size);
    offsets.set(file, Math.min(known, event.size));
    guard(readTo(file, event.size));
  };

  /**
   * Runs one read without letting it outlive this process. Reads are fire-and-forget by design — the
   * feed calls its listeners inside its own report and must not wait on a file — but an unobserved
   * rejection is not harmless: this server runs on Node, whose default is to terminate on one, and the
   * process it would take down is the one carrying every chat socket. Every path inside the read is
   * guarded, so this is the floor under that, not a substitute for it.
   */
  const guard = (pass: Promise<void>): void => {
    pass.catch((error: unknown) => {
      dependencies.logError(
        `[Universe] the transcript tail's pass threw: ${error instanceof Error ? error.message : String(error)}`,
      );
    });
  };

  return {
    start: () => {
      if (running) return;
      running = true;
      unsubscribe = dependencies.subscribe(onFeedEvent);
    },

    stop: () => {
      if (!running) return;
      running = false;
      unsubscribe?.();
      unsubscribe = null;
      offsets.clear();
      targets.clear();
    },
  };
}
