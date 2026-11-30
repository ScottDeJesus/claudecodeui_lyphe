/**
 * The door to the transcript engine (rust/transcript-engine/): the only code that runs its binary.
 * Callers hand it absolute paths; the engine knows no directory. usage, titles and tail are answered by the
 * resident `serve` process (engine-resident.ts); search runs one process per search (engine-process.ts).
 * Refusals are AppErrors with status 503: TRANSCRIPT_ENGINE_UNAVAILABLE (no binary),
 * TRANSCRIPT_ENGINE_STALE (another protocol, a binary with no serve, or a verb its serve does not list)
 * and TRANSCRIPT_ENGINE_FAILED (a refused request with its reason; a non-zero exit, a signal the door
 * did not send or a resident lost twice, with the last stderr line).
 */
import type { AnyRecord, SubagentActivity } from '@/shared/types.js';
import { AppError } from '@/shared/utils.js';

import { isRecord, openEngineRun, protocolFailure, type EngineRun } from './engine-process.js';
import { callEngine, launchResident } from './engine-resident.js';
import { onEngineRecovered } from './engine-status.js';
import type {
  SubagentTranscriptRecord,
  SubagentTranscriptResult,
  SubagentUsageEntry,
  SubagentWindow,
  TitleRowsResult,
  TranscriptEngineVerb,
  TranscriptSearchFileRecord,
  TranscriptSearchJob,
  TranscriptSearchMatch,
  TranscriptSearchRun,
  TranscriptTailAnswer,
  TranscriptTailJob,
  TranscriptToolCall,
} from './transcript-engine.types.js';

export { TRANSCRIPT_ENGINE_PROTOCOL } from './engine-process.js';
export { transcriptEngineStatus } from './engine-status.js';
export type {
  SubagentTranscriptRecord,
  SubagentTranscriptResult,
  SubagentUsageEntry,
  SubagentWindow,
  TitleRowsResult,
  TranscriptEngineStatus,
  TranscriptSearchFileRecord,
  TranscriptSearchJob,
  TranscriptSearchMatch,
  TranscriptSearchRun,
  TranscriptTailAnswer,
  TranscriptTailJob,
  TranscriptToolCall,
} from './transcript-engine.types.js';

// Registering the listener starts nothing: it only runs after a search succeeds while the status is not ok.
onEngineRecovered(launchResident);

/**
 * Starts the resident. The server's boot calls it (server/index.ts startServer); importing the door never does, so a
 * script, probe or case whose imports reach this file starts no engine and prints no [transcript-engine] line until it
 * makes a call (each call starts a resident when none is alive). Safe to call again: it starts one only when none is alive.
 * The boot does not wait on the resident: a missing engine only shows in /health and in its own calls' refusals.
 */
export function startTranscriptEngine(): void {
  launchResident();
}

/** Every assistant row of one transcript whose message carries usage, in file order, reduced to type, isSidechain, message.id and message.usage. */
export async function readClaudeUsageRows(filePath: string): Promise<AnyRecord[]> {
  return callEngine('usage', { args: [filePath] });
}

/**
 * One Claude transcript's history rows, each its line as written, in file order: the rows carrying
 * `providerSessionId` that are not turn lookalikes, a re-written `uuid` in its first copy's place.
 */
export async function readClaudeHistoryRows(filePath: string, providerSessionId: string): Promise<AnyRecord[]> {
  return callEngine('rows', { job: { file: filePath, session: providerSessionId } });
}

const REFUSAL_CODE_PREFIX = 'TRANSCRIPT_ENGINE_';

/** A refusal of this door's: a caller that reads a failure as no rows throws it on, so the route answers 503. */
export function isTranscriptEngineRefusal(error: unknown): error is AppError {
  return error instanceof AppError && error.code.startsWith(REFUSAL_CODE_PREFIX);
}

/** Each file's custom-title, ai-title and last-prompt rows, verbatim and in file order; index-aligned with `filePaths`. */
export async function readTitleRows(filePaths: string[]): Promise<TitleRowsResult[]> {
  if (filePaths.length === 0) {
    return [];
  }
  const records = await callEngine('titles', { job: { files: filePaths } });
  if (records.length !== filePaths.length) {
    throw protocolFailure('titles', `it wrote ${records.length} records for ${filePaths.length} files`);
  }
  return records.map((record, index) => {
    if (record.i !== index) {
      throw protocolFailure('titles', `a record carries i=${JSON.stringify(record.i)} where ${index} was due`);
    }
    return titleResultOf(record);
  });
}

/**
 * Each subagent transcript's window of steps, tool results attached, and the facts its card is drawn
 * from; index-aligned with `filePaths`, an unreadable file being `{ error }`.
 */
export async function readSubagentTranscripts(filePaths: string[], window: SubagentWindow): Promise<SubagentTranscriptResult[]> {
  if (filePaths.length === 0) {
    return [];
  }
  const records = await callEngine('subagents', { job: { files: filePaths, window } });
  if (records.length !== filePaths.length) {
    throw protocolFailure('subagents', `it wrote ${records.length} records for ${filePaths.length} files`);
  }
  return records.map((record, index) => {
    if (record.i !== index) {
      throw protocolFailure('subagents', `a record carries i=${JSON.stringify(record.i)} where ${index} was due`);
    }
    return subagentResultOf(record);
  });
}

/** The tool calls in the complete lines of one appended window, and the byte the next window starts at. */
export async function tailTranscript(job: TranscriptTailJob): Promise<TranscriptTailAnswer> {
  const records = await callEngine('tail', { job });
  if (records.length !== 1) {
    throw protocolFailure('tail', `it wrote ${records.length} records for one window`);
  }
  return tailAnswerOf(records[0]);
}

/** Starts one search over the job's files; each file's record is read when asked for. */
export function openTranscriptSearch(job: TranscriptSearchJob, options: { signal?: AbortSignal } = {}): TranscriptSearchRun {
  const run = openEngineRun('search', { input: job, signal: options.signal });
  let nextUnreadIndex = 0;
  // forFile reads several records per call; chaining the calls keeps a later one from taking an earlier one's record.
  let previous: Promise<unknown> = Promise.resolve();

  const readThrough = async (index: number): Promise<TranscriptSearchFileRecord> => {
    if (index < nextUnreadIndex) {
      throw new Error(`forFile(${index}) was asked after file ${nextUnreadIndex - 1}: indexes must rise.`);
    }
    for (;;) {
      const record = searchRecordOf(await recordAt(run, 'search', null));
      nextUnreadIndex = record.i + 1;
      if (record.i === index) {
        return record;
      }
      if (record.i > index) {
        throw protocolFailure('search', `it wrote file ${record.i} where file ${index} was due`);
      }
    }
  };

  return {
    forFile(index) {
      const answer = previous.then(() => readThrough(index));
      // The chain only orders the calls; each call's own failure reaches its caller through `answer`.
      previous = answer.catch(() => undefined);
      return answer;
    },
    end: run.end,
  };
}

async function recordAt(run: EngineRun, verb: TranscriptEngineVerb, index: number | null): Promise<Record<string, unknown>> {
  const record = await run.next();
  if (record === null) {
    throw protocolFailure(verb, `it ended before the record of file ${index ?? 'asked for'}`);
  }
  if (typeof record.i !== 'number' || !Number.isInteger(record.i) || (index !== null && record.i !== index)) {
    throw protocolFailure(verb, `a record carries i=${JSON.stringify(record.i)} where ${index ?? 'a file index'} was due`);
  }
  return record;
}

function titleResultOf(record: Record<string, unknown>): TitleRowsResult {
  if (typeof record.error === 'string') {
    return { error: record.error };
  }
  const rows = record.rows;
  if (!Array.isArray(rows) || !rows.every(isRecord)) {
    throw protocolFailure('titles', `the record of file ${String(record.i)} has no rows`);
  }
  return { rows };
}

const SUBAGENT_ACTIVITY_KINDS: ReadonlySet<unknown> = new Set(['tool', 'text', 'thinking']);

function subagentResultOf(record: Record<string, unknown>): SubagentTranscriptResult {
  if (typeof record.error === 'string') {
    return { error: record.error };
  }
  const { activity, total, models, usages, stopReason, lastRecordAt, interrupted, failed, mtimeMs } = record;
  if (
    !Array.isArray(activity) || !activity.every(isSubagentActivity) || typeof total !== 'number'
    || !Array.isArray(models) || !models.every(isString) || !Array.isArray(usages) || !usages.every(isSubagentUsageEntry)
    || typeof interrupted !== 'boolean' || typeof failed !== 'boolean'
  ) {
    throw protocolFailure('subagents', `the record of file ${String(record.i)} is malformed`);
  }
  const result: SubagentTranscriptRecord = { activity, total, models, usages, interrupted, failed };
  if (typeof stopReason === 'string' || stopReason === null) {
    result.stopReason = stopReason;
  }
  if (typeof lastRecordAt === 'string') {
    result.lastRecordAt = lastRecordAt;
  }
  if (typeof mtimeMs === 'number') {
    result.mtimeMs = mtimeMs;
  }
  return result;
}

/** The step objects are handed on as the engine wrote them: their key order is the history's bytes. */
function isSubagentActivity(value: unknown): value is SubagentActivity {
  return isRecord(value) && SUBAGENT_ACTIVITY_KINDS.has(value.kind);
}

function isSubagentUsageEntry(value: unknown): value is SubagentUsageEntry {
  return isRecord(value) && typeof value.id === 'string' && 'usage' in value;
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function tailAnswerOf(record: Record<string, unknown>): TranscriptTailAnswer {
  if (typeof record.error === 'string') {
    return { error: record.error };
  }
  const { next, calls, skipped } = record;
  const toolCalls = Array.isArray(calls) ? calls.map(toolCallOf) : null;
  if (typeof next !== 'number' || typeof skipped !== 'boolean' || toolCalls === null || toolCalls.some((call) => call === null)) {
    throw protocolFailure('tail', 'its record has no next, skipped or well-formed calls');
  }
  return { next, calls: toolCalls.filter((call): call is TranscriptToolCall => call !== null), skipped };
}

function toolCallOf(value: unknown): TranscriptToolCall | null {
  if (!isRecord(value) || typeof value.name !== 'string') {
    return null;
  }
  return 'input' in value ? { name: value.name, input: value.input } : { name: value.name };
}

function searchRecordOf(record: Record<string, unknown>): TranscriptSearchFileRecord {
  const i = Number(record.i);
  if (typeof record.error === 'string') {
    return { i, error: record.error };
  }
  if (record.matches === undefined && record.summaries === undefined) {
    return { i };
  }
  const summaries = record.summaries;
  const matches = Array.isArray(record.matches) ? record.matches.map(searchMatchOf) : null;
  if (!isRecord(summaries) || matches === null || matches.some((match) => match === null)) {
    throw protocolFailure('search', `the record of file ${i} has malformed matches or summaries`);
  }
  const summaryTexts: Record<string, string | null> = {};
  for (const [session, summary] of Object.entries(summaries)) {
    summaryTexts[session] = typeof summary === 'string' ? summary : null;
  }
  return { i, summaries: summaryTexts, matches: matches.filter((match): match is TranscriptSearchMatch => match !== null) };
}

function searchMatchOf(value: unknown): TranscriptSearchMatch | null {
  if (!isRecord(value)) {
    return null;
  }
  const { session, role, text, timestamp, uuid } = value;
  if (typeof session !== 'string' || typeof text !== 'string' || (role !== 'user' && role !== 'assistant')) {
    return null;
  }
  return {
    session,
    role,
    text,
    timestamp: typeof timestamp === 'string' ? timestamp : null,
    uuid: typeof uuid === 'string' ? uuid : null,
  };
}
