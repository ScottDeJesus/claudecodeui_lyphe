/**
 * The shapes of the transcript engine's verbs, as its door hands them to callers. The engine's side
 * of each record is written in rust/transcript-engine/src/; a change to either side changes
 * TRANSCRIPT_ENGINE_PROTOCOL (engine-process.ts) and PROTOCOL (main.rs) together.
 */
import type { AnyRecord, SubagentActivity } from '@/shared/types.js';

/** The verbs the resident `serve` process answers (engine-resident.ts); rows and tail land with their seams. */
export type ResidentEngineVerb = 'usage' | 'titles' | 'rows' | 'subagents' | 'tail';
/** Every verb; `search` stays one process per search (engine-process.ts). */
export type TranscriptEngineVerb = ResidentEngineVerb | 'search';

/** The last known state of the engine, as `/health` reports it. */
export type TranscriptEngineStatus = {
  ok: boolean;
  version: string | null;
  protocol: number | null;
  error: string | null;
};

/** One file's answer to `titles`: its custom-title, ai-title and last-prompt rows, or why it could not be read. */
export type TitleRowsResult = { rows: AnyRecord[] } | { error: string };

/** The job `tail` takes: at most `window` bytes of `file` at `offset`, never past `size`. */
export type TranscriptTailJob = { file: string; offset: number; size: number; window: number };

/** One `tool_use` block of a complete transcript line: its name, and its input as written (absent when the block has none). */
export type TranscriptToolCall = { name: string; input?: unknown };

/**
 * One window's answer to `tail`: the tool calls of its complete lines and the byte the next window starts at
 * (`skipped` when a record longer than the window was walked past), or why the file could not be read.
 */
export type TranscriptTailAnswer = { next: number; calls: TranscriptToolCall[]; skipped: boolean } | { error: string };

/** Which steps of a subagent transcript `subagents` returns: the first `count` or the last `count`. */
export type SubagentWindow = { from: 'start' | 'end'; count: number };

/** One usage an assistant row carried: its message id (else the row's uuid, else ''), and the usage as written. */
export type SubagentUsageEntry = { id: string; usage: unknown };

/** One file's answer to `subagents` (rust/transcript-engine/src/subagents/), read row by row in file order. */
export type SubagentTranscriptRecord = {
  /** The window's steps, each tool's result attached before the cut. */
  activity: SubagentActivity[];
  /** Every step the transcript holds. */
  total: number;
  /** Each model an assistant row named, in order; a repeat of the one before is not added. */
  models: string[];
  usages: SubagentUsageEntry[];
  /** The last assistant row's stop reason, null when it had none; absent until an assistant row was read. */
  stopReason?: string | null;
  /** The last non-empty row timestamp. */
  lastRecordAt?: string;
  /** Whether the last user or assistant row is the interruption marker. */
  interrupted: boolean;
  /** Whether the last user or assistant row is an API-error reply. */
  failed: boolean;
  /** The file's modification time, read after its bytes; absent when it could not be read. */
  mtimeMs?: number;
};

/** One file's answer to `subagents`, or why it could not be read. */
export type SubagentTranscriptResult = SubagentTranscriptRecord | { error: string };

/** The job `search` reads from stdin. `transparentWrappers` is the caller's TRANSPARENT_WRAPPER_COMMANDS. */
export type TranscriptSearchJob = {
  words: string[];
  maxPerSession: number;
  transparentWrappers: string[];
  files: Array<{ path: string; sessions: string[] }>;
};

export type TranscriptSearchMatch = {
  session: string;
  role: 'user' | 'assistant';
  /** The row's whole visible text. */
  text: string;
  timestamp: string | null;
  uuid: string | null;
};

/**
 * One file's answer to `search`: `{ i }` when the gate refused it or no row is a hit, `error` when it
 * could not be read, else its matches in line order (at most maxPerSession per session) and one
 * summary for each session that has a match.
 */
export type TranscriptSearchFileRecord =
  | { i: number }
  | { i: number; error: string }
  | { i: number; summaries: Record<string, string | null>; matches: TranscriptSearchMatch[] };

export type TranscriptSearchRun = {
  /** Asked with rising indexes; reads the engine's output only as far as the record asked for. */
  forFile(index: number): Promise<TranscriptSearchFileRecord>;
  /** Sends SIGTERM; safe to call twice; what the signal's abort calls. */
  end(): void;
};
