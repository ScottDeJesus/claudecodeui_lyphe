import fsp from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { readCompactionStamp } from '@/modules/providers/list/claude/claude-compacted-history.js';
import type { AnyRecord, NormalizedMessage, SubagentActivity } from '@/shared/types.js';

/**
 * The agents of one conversation that its pinned strip must be able to show, read from the
 * WHOLE history rather than from the page a client asked for.
 *
 * The chat's pinned rows (`src/modules/chat/transcript/PinnedSubagents.tsx`) keep an agent in view
 * while it runs and after it finishes, until the reader dismisses it. They are drawn in the strip
 * above the chat box. They used to take their agents from the transcript rows the page had
 * loaded, and a page loads history from the tail, twenty rows at a time — so an agent launched
 * early in a long turn left the rows as soon as the main thread had done twenty rows of work
 * since, which is the exact moment it needs pinning (measured 2026-09-10: a planner still running,
 * sixty rows back, not pinned). This list rides on every latest-page response so the rows no
 * longer depend on what is loaded.
 *
 * Rows are COMPACT copies of the container rows: enough for the strip's reading
 * (`readSubagentSummary`, `describeLatestActivity`, the token figures) and nothing it does not
 * draw — no result text, no prompt, no tool results in the timeline.
 */

/**
 * Mirrors `RUNNING_BELIEVED_FOR_MS` in the chat's pinned rows (`PinnedSubagents.tsx`), drawn in the
 * strip above the chat box: a "running" row older than this is not believed.
 *
 * Read by the sidebar's subagent mark too (`runningSubagents`, and the candidate window in
 * `session-subagent-runs.service.ts`), so the three answers to "is an agent still out there" are
 * one window rather than three.
 */
export const RUNNING_BELIEVED_FOR_MS = 4 * 60 * 60 * 1000;
/**
 * Mirrors `FINISHED_SHOWN_FOR_MS` in the chat's pinned rows (`PinnedSubagents.tsx`), drawn in the
 * strip above the chat box: how long a finished agent stays offered.
 */
const FINISHED_SHOWN_FOR_MS = 2 * 60 * 60 * 1000;
/** A bound on the payload, newest first; a fan-out larger than this has scrolled out of any strip. */
const MAX_AGENTS = 30;

/**
 * The receipt fields the strip reads: the backgrounded flag, the CLI's own total, the agent's id, its
 * launch status, and the model the launch resolved to — which names a row whose container carries no
 * `subagent` metadata (the client's `readLaunchResolvedModel`).
 */
const RECEIPT_KEYS = ['isAsync', 'totalTokens', 'agentId', 'status', 'resolvedModel'];
/** The launch-input fields the strip reads. */
const INPUT_KEYS = ['description', 'subagent_type'];

const isContainer = (message: NormalizedMessage): boolean => (
  message.kind === 'tool_use'
  && Boolean(message.toolId)
  && (Boolean(message.subagent) || message.toolName === 'Agent' || message.toolName === 'Task')
);

const pick = (source: unknown, keys: string[]): AnyRecord | undefined => {
  // Codex writes a container's input as a JSON STRING (`spawn_agent`), Claude as an object.
  const parsed = typeof source === 'string' ? safeParse(source) : source;
  if (!parsed || typeof parsed !== 'object') {
    return undefined;
  }
  const record = parsed as AnyRecord;
  const picked: AnyRecord = {};
  for (const key of keys) {
    if (record[key] !== undefined) {
      picked[key] = record[key];
    }
  }
  return picked;
};

const safeParse = (value: string): unknown => {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

const readTime = (value: unknown): number => {
  const time = typeof value === 'string' || typeof value === 'number' ? new Date(value).getTime() : Number.NaN;
  return Number.isFinite(time) ? time : Number.NaN;
};

/**
 * Every entry keeps its kind and tool name, so the strip's tool count is the same number the full
 * timeline gives; only the newest tool call and the newest prose keep their content, because the
 * strip's latest-activity line reads nothing else.
 */
function compactActivity(entries: SubagentActivity[] | undefined): SubagentActivity[] | undefined {
  if (!entries || entries.length === 0) {
    return entries;
  }
  let lastTool = -1;
  let lastText = -1;
  for (let index = entries.length - 1; index >= 0 && (lastTool < 0 || lastText < 0); index -= 1) {
    if (lastTool < 0 && entries[index].kind === 'tool') lastTool = index;
    if (lastText < 0 && entries[index].kind === 'text') lastText = index;
  }
  return entries.map((entry, index) => {
    if (index === lastTool) {
      return { kind: entry.kind, toolName: entry.toolName, toolId: entry.toolId, toolInput: entry.toolInput, timestamp: entry.timestamp };
    }
    if (index === lastText) {
      return { kind: entry.kind, content: entry.content?.slice(0, 400), timestamp: entry.timestamp };
    }
    return { kind: entry.kind, toolName: entry.toolName };
  });
}

function compactContainer(message: NormalizedMessage): NormalizedMessage {
  const result = message.toolResult;
  return {
    id: message.id,
    sessionId: message.sessionId,
    timestamp: message.timestamp,
    provider: message.provider,
    kind: message.kind,
    toolName: message.toolName,
    toolId: message.toolId,
    toolInput: pick(message.toolInput, INPUT_KEYS) ?? {},
    ...(result
      ? {
        toolResult: {
          content: '',
          isError: Boolean(result.isError),
          toolUseResult: pick(result.toolUseResult, RECEIPT_KEYS),
          ...(result.timestamp ? { timestamp: result.timestamp } : {}),
        },
      }
      : {}),
    ...(message.subagent ? { subagent: message.subagent } : {}),
    ...(message.subagentTools ? { subagentTools: compactActivity(message.subagentTools) } : {}),
  } as NormalizedMessage;
}

/**
 * The conversation's agents that are running, or finished recently enough to still be offered,
 * newest launch first, compacted for the strip. The client applies the same windows again (and
 * the reader's dismissals); this filter only keeps a week-old conversation from shipping every
 * agent it ever ran.
 */
export function collectSessionAgents(messages: NormalizedMessage[], now: number = Date.now()): NormalizedMessage[] {
  const agents: NormalizedMessage[] = [];
  for (let index = messages.length - 1; index >= 0 && agents.length < MAX_AGENTS; index -= 1) {
    const message = messages[index];
    if (!isContainer(message)) {
      continue;
    }
    const launchedAt = readTime(message.timestamp);
    const status = message.subagent?.status;
    const finished = status === 'completed' || status === 'failed' || status === 'stopped';
    if (finished) {
      const finishedAt = readTime(message.toolResult?.timestamp);
      const at = Number.isFinite(finishedAt) ? finishedAt : launchedAt;
      if (Number.isFinite(at) && now - at > FINISHED_SHOWN_FOR_MS) {
        continue;
      }
    } else if (Number.isFinite(launchedAt) && now - launchedAt > RUNNING_BELIEVED_FOR_MS) {
      continue;
    }
    agents.push(compactContainer(message));
  }
  return agents;
}

/**
 * Whether one container is an agent the chat's pinned strip paints as RUNNING — the whole of the
 * rule the sidebar's purple dot rests on, written once.
 *
 * The first reading is the history reader's own word, and the other three are its absence:
 * `readSubagentSummary` on the client falls through to the launch receipt when a container carries
 * no `subagent` metadata, and this is that fall-through, case for case.
 *
 * - `running` — the reader resolved a backgrounded launch with no report back yet, or a resumed
 *   agent still writing. The ordinary case this dot exists for.
 * - no metadata, NO result — the call is still out: the parent transcript has the tool call and
 *   nothing has answered it. A foreground agent mid-flight reads this way, and the strip pins it.
 * - no metadata, a receipt that is not an error and was handed back asynchronously (`isAsync`) —
 *   the launch acknowledgement says the agent went out to work in the background, and no report
 *   has folded back onto the call yet.
 *
 * And NOT anything with an error for a result. That is the reading that would be wrong to take:
 * the harness refusing a launch (a PreToolUse hook denial, the planner go-gate, a rejected
 * dispatch) leaves an error and no agent, and it is dozens a day in this house. The strip paints
 * those `failed`; a dot that counted them would blink purple for four hours over work that never
 * started.
 */
function isRunningContainer(message: NormalizedMessage): boolean {
  const status = message.subagent?.status;
  if (status) {
    return status === 'running';
  }
  const result = message.toolResult;
  if (!result) {
    return true;
  }
  const receipt = result.toolUseResult as { isAsync?: unknown } | undefined;
  return !result.isError && receipt?.isAsync === true;
}

/** One agent the strip paints as running: its model (`''` until recorded) and its launch instant (`null` when the call carries no readable time). */
export type RunningSubagent = { model: string; launchedAt: number | null };

/**
 * Every subagent this conversation has running RIGHT NOW, one entry for each, in the order the strip pins them:
 * the model the agent's own transcript names (`subagent.model`), or `''` for one whose model is not recorded yet, and when it
 * launched. Empty when it has none running: the question the sidebar's subagent mark asks, and the answer the chat's pinned strip
 * draws its own from. The launch is what says when the four-hour window stops believing the agent.
 *
 * Asked through `collectSessionAgents` deliberately, rather than by re-walking the messages: the
 * containers it offers and the four-hour launch window it applies to an unfinished one ARE the
 * strip's selection, so a mark can never light on an agent the strip would not pin.
 *
 * Consumed by `session-subagent-runs.service.ts`, for the running-sessions route's `subagentSessionIds` and `subagentModels`
 * and for the instant that answer lapses (`subagentRunsLapseAt`).
 */
export function runningSubagents(messages: NormalizedMessage[], now: number = Date.now()): RunningSubagent[] {
  return collectSessionAgents(messages, now)
    .filter(isRunningContainer)
    .map((message) => {
      const launchedAt = readTime(message.timestamp);
      return {
        model: typeof message.subagent?.model === 'string' ? message.subagent.model : '',
        launchedAt: Number.isFinite(launchedAt) ? launchedAt : null,
      };
    });
}

/**
 * Whether the session's subagent sidechains moved recently enough that one of its agents could
 * still be believed running — the cheap question a full transcript read may be skipped on.
 *
 * Safe as a gate, and only because of what `running` is made of: a container reads `running` only
 * while its agent's own transcript has not reached a closing reply (`inFlight`), and `inFlight` is
 * itself bounded by `IN_FLIGHT_BELIEVED_FOR_MS`, the same four hours. So an agent the strip calls
 * running wrote its sidechain inside the window, and a session whose sidechains are all older than
 * it holds no running agent.
 */
export async function hasFreshSubagentSidechains(
  transcriptPath: string,
  providerSessionId: string,
  now: number = Date.now(),
): Promise<boolean> {
  const stamp = await readSubagentStamp(transcriptPath, providerSessionId);
  if (!stamp) {
    return false;
  }
  const newestMs = Number(stamp.slice(stamp.indexOf(':') + 1));
  return Number.isFinite(newestMs) && now - newestMs < RUNNING_BELIEVED_FOR_MS;
}

/**
 * Where Claude writes a session's subagent sidechains today: `<projectDir>/<providerSessionId>/subagents/`.
 * Read by the stamp below and by the subagent transcript tail, which watches this directory.
 */
export function subagentsDirectoryOf(transcriptPath: string, providerSessionId: string): string {
  return path.join(path.dirname(transcriptPath), providerSessionId, 'subagents');
}

/**
 * How fresh the session's subagent sidechains are, as one comparable value: the newest write among
 * them, with the count so a removal counts as a change. The history cache folds this into its key
 * (`readCompanionStamp`), because those files are the other half of what a Claude history read
 * parses and they move while the parent transcript is quiet.
 *
 * Both layouts Claude has used are checked: `<projectDir>/<providerSessionId>/subagents/` today,
 * and loose `agent-*.jsonl` beside the parent transcript before that. Empty when there are none.
 * The session's own `subagents/` folder is small and listed on every call; the project folder can
 * hold thousands of transcripts, so its loose agent names come from `listLooseAgentNames`, which
 * lists it again only when its mtime moved. The sidechains themselves are stat'ed on every call.
 */
export async function readSubagentStamp(transcriptPath: string, providerSessionId: string): Promise<string> {
  const subagentsDirectory = subagentsDirectoryOf(transcriptPath, providerSessionId);
  const projectDirectory = path.dirname(transcriptPath);
  const sidechainPaths = [
    ...(await listSessionSidechainNames(subagentsDirectory)).map((name) => path.join(subagentsDirectory, name)),
    ...(await listLooseAgentNames(projectDirectory)).map((name) => path.join(projectDirectory, name)),
  ];
  if (sidechainPaths.length === 0) return '';

  const mtimes = await Promise.all(sidechainPaths.map(readMtimeMsOrZero));
  const newestMs = mtimes.reduce((newest, mtimeMs) => Math.max(newest, mtimeMs), 0);
  return `${sidechainPaths.length}:${newestMs}`;
}

interface LooseAgentListing {
  folderMtimeMs: number;
  looseAgentNames: string[];
}

/**
 * Per project folder, the loose `agent-*.jsonl` names seen at its last listing and the folder's mtime
 * then. Adding or removing a file moves a folder's mtime, so an unchanged mtime means an unchanged
 * name list — but only for a listing taken after the mtime's clock tick had passed: Linux stamps a
 * directory from its COARSE clock (one tick is milliseconds, whatever digits the value carries), so
 * a file added in the tick of the listing leaves the mtime as it was. `readSettledMtimeMs` holds
 * every stored listing to that. One entry per Claude project folder: bounded by the folders.
 */
const looseAgentListings = new Map<string, LooseAgentListing>();

/** Longer than one coarse-clock tick at any kernel HZ (100 Hz ticks are 10 ms). */
const COARSE_CLOCK_TICK_MS = 20;

/** A folder still changing after this many ticks is listed without being cached. */
const MAX_SETTLE_ATTEMPTS = 3;

/** The legacy loose agent sidechains beside a project's transcripts; empty when the folder is unreadable. */
async function listLooseAgentNames(projectDirectory: string): Promise<string[]> {
  let folderMtimeMs: number | null;
  try {
    const statedMtimeMs = (await fsp.stat(projectDirectory)).mtimeMs;
    const cached = looseAgentListings.get(projectDirectory);
    if (cached && cached.folderMtimeMs === statedMtimeMs) return cached.looseAgentNames;
    folderMtimeMs = await readSettledMtimeMs(projectDirectory, statedMtimeMs);
  } catch {
    looseAgentListings.delete(projectDirectory);
    return [];
  }

  // The mtime is read BEFORE the listing: a file added in between moves the mtime past the cached
  // one, so the next call lists again instead of trusting a list that missed it.
  let names: string[];
  try {
    names = await fsp.readdir(projectDirectory);
  } catch {
    looseAgentListings.delete(projectDirectory);
    return [];
  }
  const looseAgentNames = names.filter((name) => name.startsWith('agent-') && name.endsWith('.jsonl'));
  if (folderMtimeMs === null) {
    looseAgentListings.delete(projectDirectory);
  } else {
    looseAgentListings.set(projectDirectory, { folderMtimeMs, looseAgentNames });
  }
  return looseAgentNames;
}

/**
 * The folder's mtime once its clock tick has passed, so any later change stamps a different value;
 * null when the folder kept changing. Waits at most a few ticks, and only for a folder whose entries
 * changed in the last ~20 ms: a cached folder never reaches here.
 */
async function readSettledMtimeMs(directory: string, statedMtimeMs: number): Promise<number | null> {
  let mtimeMs = statedMtimeMs;
  for (let attempt = 0; attempt < MAX_SETTLE_ATTEMPTS; attempt += 1) {
    const settlesInMs = mtimeMs + COARSE_CLOCK_TICK_MS - Date.now();
    if (settlesInMs <= 0) return mtimeMs;
    await sleep(Math.min(settlesInMs, COARSE_CLOCK_TICK_MS));
    mtimeMs = (await fsp.stat(directory)).mtimeMs;
  }
  return null;
}

/** The sidechain transcripts in a session's `subagents/` folder; empty when it does not exist. */
async function listSessionSidechainNames(subagentsDirectory: string): Promise<string[]> {
  try {
    return (await fsp.readdir(subagentsDirectory)).filter((name) => name.endsWith('.jsonl'));
  } catch {
    return [];
  }
}

/** A sidechain removed between listing and stat still counts, as written at 0, so the count stays honest. */
async function readMtimeMsOrZero(filePath: string): Promise<number> {
  try {
    return (await fsp.stat(filePath)).mtimeMs;
  } catch {
    return 0;
  }
}

/**
 * The companion stamp the full-history cache validates a conversation's entry by, beyond the
 * transcript's own path, mtime and size: its subagent sidechains (`readSubagentStamp`) and the
 * compaction records its stitched history is built from (`readCompactionStamp`).
 *
 * Every reader that shares a conversation's cache entry must pass THIS value — the chat's own
 * history read (`sessions.service.ts`) and the sidebar's running-agent poll
 * (`session-subagent-runs.service.ts`) — because two readers passing different stamps for one
 * entry would evict each other's parse on every alternation.
 */
export async function readHistoryCompanionStamp(
  sessionId: string,
  transcriptPath: string,
  providerSessionId: string,
): Promise<string> {
  return `${await readSubagentStamp(transcriptPath, providerSessionId)}${readCompactionStamp(sessionId)}`;
}
