import type { BigIntStats } from 'node:fs';
import type { FileHandle } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import type { Readable } from 'node:stream';

import type { ChatCodeModeHooks } from './code-mode-types.js';
import type { ChatLeanHooks } from './lean-context-types.js';
import type { KanbanCardSummary, KanbanLaneCount } from './kanban-types.js';
import type { ChatToolsetHooks } from './toolset-types.js';

//----------------- HTTP RESPONSE SHAPES ------------
/**
 * Canonical success envelope used by backend APIs that return a structured payload.
 *
 * Use this for route handlers that need a stable `success/data` shape so frontend
 * consumers can parse responses consistently across endpoints.
 */
export type ApiSuccessShape<TData = unknown> = {
  success: true;
  data: TData;
};

/**
 * Generic plain-object record used when parsing loosely typed JSON payloads.
 *
 * Use this only after runtime shape checks, not as a replacement for validated
 * domain models.
 */
export type AnyRecord = Record<string, any>;

// ---------------------------
//----------------- WEBSOCKET TRANSPORT TYPES ------------
/**
 * Minimal websocket client contract used by backend broadcaster services.
 *
 * Any transport object added to `connectedClients` must implement these two
 * members so shared services can safely send JSON strings and check whether the
 * socket is still open before broadcasting.
 */
export type RealtimeClientConnection = {
  readyState: number;
  send(data: string): void;
};

/**
 * Authenticated user payload attached to websocket upgrade requests.
 *
 * Platform and OSS auth flows currently use either `id` or `userId`; both are
 * represented here so websocket handlers can resolve a stable writer user id.
 */
export type AuthenticatedWebSocketUser = {
  id?: string | number;
  userId?: string | number;
  username?: string;
  [key: string]: unknown;
};

/**
 * HTTP upgrade request shape after websocket authentication succeeds.
 *
 * `verifyClient` populates `request.user` with the authenticated payload, and
 * downstream websocket handlers rely on this extended request type.
 */
export type AuthenticatedWebSocketRequest = IncomingMessage & {
  user?: AuthenticatedWebSocketUser;
};

// ---------------------------
//----------------- PROVIDER MESSAGE MODEL ------------
/**
 * Providers supported by the unified server runtime.
 *
 * Use this as the source of truth whenever a function or payload needs to identify
 * a specific LLM integration.
 */
export type LLMProvider = 'claude' | 'codex' | 'cursor' | 'opencode';

/**
 * One selectable model row in a provider model catalog.
 */
export type ProviderModelOption = {
  value: string;
  label: string;
  description?: string;
  /** Stable SQLite row id used only by model-management actions. */
  recordId?: number;
  /** True for user-created rows; false for immutable CloudCLI defaults. */
  isCustom?: boolean;
  effort?: {
    default?: string;
    values: {
      value: string;
      description?: string;
      /**
       * Set on the one level a model runs at while a chat names none, where that is a level of the model's own rather
       * than the CLI's default (the self-hosted Qwen row's `off`): the picker offers it in place of a separate Default.
       */
      isDefault?: boolean;
    }[];
  };
};

/**
 * Provider model catalog returned by `GET /api/providers/:provider/models`.
 *
 * `LABELS_BY_MODEL_ID` is present only where the provider reports its own catalog (Claude): the
 * name the picker gives each concrete model id the catalog lists, offered in `OPTIONS` or not, so a
 * stored turn that recorded `claude-sonnet-5` is captioned "Sonnet 5". It is the catalog's name, with
 * the version the entry's description states where the name carries none (`claude-model-options.ts`).
 */
export type ProviderModelsDefinition = {
  OPTIONS: ProviderModelOption[];
  DEFAULT: string;
  LABELS_BY_MODEL_ID?: Record<string, string>;
};

/**
 * One persisted custom-model row in the provider model library.
 *
 * Provider modules use this shape at the database boundary. Predefined models
 * never use this type because each provider adapter supplies them itself.
 * `modelId` is sent to the provider runtime, while `model` is the
 * user-supplied display name shown in pickers.
 */
export type CustomProviderModelRecord = {
  recordId: number;
  provider: LLMProvider;
  modelId: string;
  model: string;
  sortOrder: number;
};

/**
 * User-editable values accepted when creating or changing a custom model.
 *
 * `id` must be the exact provider-facing model identifier and cannot contain
 * whitespace. `model` is a concise display name. The provider is supplied by
 * the route path so a row can never be moved across providers accidentally.
 */
export type CustomProviderModelInput = {
  id: string;
  model: string;
};

// ---------------------------
//----------------- PROVIDER ACTIVE MODEL TYPES ------------
/**
 * Provider-neutral result for the model that is actively driving a session or
 * provider runtime at the time of lookup.
 *
 * `model` must always be populated. Provider adapters should use the
 * provider-specific lookup method requested by the caller, and only fall back
 * to the provider catalog `DEFAULT` value when the active model cannot be read.
 */
export type ProviderCurrentActiveModel = {
  model: string;
};

/**
 * Where a resolved session model came from.
 *
 * `session` means the app has recorded a model for this session (the user
 * picked one, or the session has been sent on at least once) and that value is
 * authoritative. `provider` means the session predates any app-recorded model
 * and the value was read back from the provider's own session state — the case
 * for sessions started directly in a provider CLI. `default` means neither was
 * available and the catalog default is standing in.
 *
 * Routes surface this so the frontend can tell a real selection apart from a
 * placeholder without re-deriving the precedence chain.
 */
export type ProviderSessionModelSource = 'session' | 'provider' | 'default';

/**
 * The model one session runs with, its persisted reasoning effort when one has
 * been recorded, and where the model answer came from.
 *
 * Returned by `providerModelsService.resolveSessionModel` and used by the
 * `/models`, `/cost` and `/status` commands, the active-model route, and the
 * composer's model picker so every surface agrees on one answer.
 */
export type ProviderSessionModel = {
  provider: LLMProvider;
  sessionId: string | null;
  model: string;
  /** NULL means this session has not recorded an effort choice yet. */
  effort: string | null;
  /** The chat's Lean context word; NULL means no send has recorded one. */
  lean: boolean | null;
  /** The chat's Drop thinking word; NULL means no send has recorded one. */
  leanDropThinking: boolean | null;
  source: ProviderSessionModelSource;
};

/**
 * Message/event variants emitted by provider adapters and normalized transports.
 *
 * Keep this union in sync with event kinds produced by provider session adapters.
 */
export type MessageKind =
  | 'text'
  | 'tool_use'
  | 'tool_result'
  | 'thinking'
  | 'stream_delta'
  | 'stream_end'
  | 'error'
  | 'complete'
  | 'status'
  | 'permission_request'
  | 'permission_resolved'
  | 'permission_cancelled'
  | 'session_created'
  | 'history_truncated'
  | 'task_notification'
  | 'compaction';

/**
 * Event kinds added by the chat gateway layer on top of provider message kinds.
 *
 * These are app-level realtime events (subscription acks, sidebar deltas,
 * project loading progress, protocol failures) that are not produced by any
 * provider adapter. Together with `MessageKind` they form the complete set of
 * `kind` values a websocket client can receive, so the frontend only ever
 * needs one kind-based switch.
 */
export type GatewayEventKind =
  | 'chat_subscribed'
  | 'chat_steer_accepted'
  | 'session_upserted'
  | 'loading_progress'
  | 'soul_launch_state'
  | 'kanban_event'
  | 'notes_changed'
  | 'followups_changed'
  | 'session_panel_changed'
  | 'scheduled_messages_changed'
  | 'cerberus_changed'
  | 'cerberus_run_output'
  | 'cerberus_diag_step'
  | 'simple_list_changed'
  | 'session_archive_changed'
  | 'session_toolsets_changed'
  | 'session_host_liveness'
  | 'universe_activity'
  | 'universe_map'
  | 'memory_changed'
  | 'accounts_changed'
  | 'drafts_changed'
  | 'cpu_limit_changed'
  | 'claude_updates_changed'
  | 'cli_version_changed'
  | 'heal_changed'
  | 'jev_changed'
  | 'deepseek_usage_changed'
  | 'subagent_transcript_changed'
  | 'running_sessions_state'
  | 'accounts_usage_state'
  | 'deepseek_balance_state'
  | 'app_release_state'
  | 'pong'
  | 'protocol_error'
  | 'rules_changed'
  | 'test_suite_changed';

/**
 * Complete set of `kind` values emitted to websocket clients.
 *
 * Every server-to-client websocket frame carries a `kind` from this union.
 * Provider runtimes emit `MessageKind` values; gateway services emit
 * `GatewayEventKind` values.
 */
export type ServerEventKind = MessageKind | GatewayEventKind;

/** The owning project as it appears inside a `session_upserted` delta. */
export type SessionUpsertedProject = {
  projectId: string;
  path: string;
  fullPath: string;
  displayName: string;
  isStarred: boolean;
};

/**
 * The `session_upserted` sidebar delta, built only by
 * `modules/websocket/services/session-upsert-broadcast.service.ts`.
 *
 * Typed rather than assembled as an untyped object literal because the payload
 * used to be built in two places and silently drifted apart: one copy set
 * `providerSessionId` and the other did not, and nothing could detect it.
 *
 * `providerSessionId` is how a client recognises that a row it is currently
 * showing has been merged into its canonical app-session row, so it is always
 * present — `null` only while the provider has not reported an id yet.
 */
export type SessionUpsertedEvent = {
  kind: 'session_upserted';
  sessionId: string;
  providerSessionId: string | null;
  provider: LLMProvider;
  session: {
    id: string;
    summary: string;
    messageCount: number;
    lastActivity: string;
    /** He pinned the chat: the project tree marks it and draws it first in its project. */
    pinned: boolean;
  };
  project: SessionUpsertedProject | null;
  timestamp: string;
};

/**
 * The board frame: one write has committed, and this is what it left behind.
 *
 * Built and sent by exactly one function, `writeKanban` in
 * `modules/kanban/kanban-write.service.ts` — no verb, route or repository ever constructs one.
 * It is assembled AFTER the transaction commits, so a write that rolled back never told a client
 * it happened, and the card and lane totals it carries are read fresh rather than predicted.
 *
 * `card` is null for a board-level write; `lanes` is the board's per-status totals after the
 * write, which the panel sums through its own lane policy. `at` is epoch MILLISECONDS.
 *
 * `boardId` is null for the writes made against the ESTATE rather than a board — a lesson staged
 * with no card behind it — and `lanes` is `[]` there, since a boardless write has no lanes to
 * count. Every consumer tests the board id before it trusts the rest of the frame, so such a frame
 * is inert where it does not apply and still a signal where it does.
 *
 * Declared here rather than in `kanban-types.ts` because `GatewayEventKind` lives here, and a
 * frame belongs beside its siblings. Mirrored field-for-field in `src/shared/kanban-types.ts`.
 */
export type KanbanBoardEvent = {
  kind: 'kanban_event';
  boardId: string | null;
  event: { id: number; ts: string; kind: string; cardId: string | null; actor: string };
  card: KanbanCardSummary | null;
  lanes: KanbanLaneCount[];
  at: number;
};

/**
 * The simple chat list's shape changed: a folder was made, renamed, folded, moved or deleted, or a
 * chat changed place or folder. It names nothing: a reader that hears it re-reads the feed.
 * Built only by `modules/providers/services/simple-list.service.ts`.
 */
export type SimpleListChangedEvent = { kind: 'simple_list_changed'; at: number };

/**
 * A chat was closed or reopened (`isArchived` true or false): the row stays, its transcript, last reply and followups with it, but the
 * lists of his chats gain or lose it. Built only by `modules/websocket/services/session-archive-broadcast.service.ts`, which the close
 * and the reopen of `sessions.service.ts` and the sleep-time auto-close all go through. A page that hears it re-reads the simple
 * feed and, for a close, drops the chat from the project tree; a reopen reaches the tree as the `session_upserted` the same door sends.
 *
 * The ids ride an ARRAY and not a `sessionId` key on purpose, for the reason `session_host_liveness` does: the workspace flags a chat
 * for attention (the unread mark) when any frame carries a `sessionId` that is not the one on screen (`useProjectsState`), and a
 * chat being filed away is no news in its transcript. `at` is epoch milliseconds.
 */
export type SessionArchiveChangedEvent = { kind: 'session_archive_changed'; sessionIds: string[]; isArchived: boolean; at: number };

/**
 * Which chats have a live session host (a tmux session on the keepalive server, or on a node's
 * warden), built only by `modules/providers/list/claude/session-host/host-liveness.ts`.
 *
 * A chat with no host is ASLEEP: no CLI runs for it, and its next message starts one. One shape, three
 * `change`s, each naming its chats in `sessionIds`:
 * - `snapshot` — every chat with a host right now. Sent once to a socket as it connects, so a page
 *   that applies it and then each change below holds the same set the server does.
 * - `live` — these chats gained their first host (a message spawned one, or a restart re-adopted one).
 * - `asleep` — these chats lost their last host (an idle close, a crash, the tmux server going down).
 *
 * The ids ride an ARRAY and not a `sessionId` key on purpose: the workspace flags a chat for attention
 * (the unread mark) when any frame carries a `sessionId` that is not the one on screen
 * (`useProjectsState`), and a host ending is no news in the chat. Like `notes_changed`, the frame
 * carries no `seq` and no `sessionId`, so it can never become a transcript row or a mark.
 *
 * Only Claude chats ever have a host, so a chat of another provider is in no snapshot and a reader
 * must not read its absence as asleep. `at` is epoch MILLISECONDS. Mirrored by the client's
 * `SessionHostLivenessContext`, which reads these fields off the loose `ServerEvent`.
 */
export type SessionHostLivenessEvent = {
  kind: 'session_host_liveness';
  change: 'snapshot' | 'live' | 'asleep';
  sessionIds: string[];
  at: number;
};

/** Sent to every open socket after a note is created, replaced or deleted. It names no note and no account: a client that hears it reads its own list again. It carries no `seq` and no `sessionId`, so it can never become a transcript row. */
export type NotesChangedEvent = { kind: 'notes_changed'; at: number };

/**
 * A hint frame sent to every open socket when what one route answers has moved: `{ kind, at }` and
 * nothing else, so a client that hears it reads that route again. No `seq` and no `sessionId`, so it
 * never becomes a transcript row (MAN-453). Paced by `createPacedHint`.
 */
export type ServerHintEvent<TKind extends ServerHintKind> = { kind: TKind; at: number };

/** The hint kinds, each named for the route its listeners read again. */
export type ServerHintKind =
  | 'memory_changed'
  | 'accounts_changed'
  | 'drafts_changed'
  | 'cpu_limit_changed'
  | 'claude_updates_changed'
  | 'cli_version_changed'
  | 'heal_changed'
  | 'jev_changed'
  | 'deepseek_usage_changed'
  | 'rules_changed'
  | 'test_suite_changed';

/** The memory-intake queue changed: a candidate staged or reviewed. */
export type MemoryChangedEvent = ServerHintEvent<'memory_changed'>;
/** The Claude accounts store changed: a switch, a seed, a removal. */
export type AccountsChangedEvent = ServerHintEvent<'accounts_changed'>;
/** A queued draft was appended, cleared, claimed, restored or deleted. */
export type DraftsChangedEvent = ServerHintEvent<'drafts_changed'>;
/** The CPU line was written through `PUT /api/settings/cpu-limit`. */
export type CpuLimitChangedEvent = ServerHintEvent<'cpu_limit_changed'>;
/** The Claude update job or its stored check was written. */
export type ClaudeUpdatesChangedEvent = ServerHintEvent<'claude_updates_changed'>;
/** The installed CLI version, or the runs still on an older one, moved. */
export type CliVersionChangedEvent = ServerHintEvent<'cli_version_changed'>;
/** The heal reflex's ledger committed a write (`friction.db` or its WAL changed). */
export type HealChangedEvent = ServerHintEvent<'heal_changed'>;
/** The Jev ledger was appended to; paced to one frame per ten seconds. */
export type JevChangedEvent = ServerHintEvent<'jev_changed'>;
/** A transcript the DeepSeek usage counts was written. */
export type DeepseekUsageChangedEvent = ServerHintEvent<'deepseek_usage_changed'>;
/** A watched subagent transcript moved. Sent only to the sockets watching `key`, never to all. */
export type SubagentTranscriptChangedEvent = { kind: 'subagent_transcript_changed'; at: number; key: string };

/**
 * A state frame: `{ kind, at }` plus the whole body its route answers, so a listener sets its state
 * from the frame and never reads the route for it. No `seq` and no `sessionId`. `TBody` is the
 * route's own answer type, named by the lane that sends it.
 */
export type ServerStateEvent<TKind extends ServerStateKind, TBody extends object> = { kind: TKind; at: number } & TBody;

/** The state kinds, each carrying the body of one route. */
export type ServerStateKind = 'running_sessions_state' | 'accounts_usage_state' | 'deepseek_balance_state' | 'app_release_state';

/** GET /api/providers/sessions/running's answer. */
export type RunningSessionsStateEvent<TBody extends object> = ServerStateEvent<'running_sessions_state', TBody>;

/**
 * One in-flight run, as the sidebar's Running list needs it: the registry's
 * status fields plus the project the session belongs to, so the list never
 * depends on which sessions a client has paged in.
 */
export type RunningSessionListItem = {
  sessionId: string;
  provider: LLMProvider;
  startedAt: number;
  lastSeq: number;
  cliVersion: string | null;
  projectId: string | null;
  projectPath: string | null;
  projectDisplayName: string;
  sessionTitle: string;
  lastActivity: string | null;
  /** A question or permission prompt in this run is waiting on the user. */
  awaitingInput: boolean;
  /**
   * The model the chat runs with, as the app recorded it for the session (`sessions.model`, written when a send names one), or
   * `null` while none is recorded. What Autopilot's At work face draws the chat's core in: the model's material.
   */
  model: string | null;
};

/**
 * The body of `GET /api/providers/sessions/running`, and of the `running_sessions_state` frame that carries it
 * (`running-sessions.lane.ts`).
 *
 * `subagentSessionIds` is a TOP-LEVEL list rather than a field on each run, and that is the whole
 * point of it: a conversation whose turn has ended is no longer a run and cannot appear in
 * `sessions`, which is exactly the state the sidebar's purple dot exists to show. A list beside
 * them can name a session the run registry has already forgotten.
 */
export type RunningSessionsPayload = {
  sessions: RunningSessionListItem[];
  /** Conversations with an agent still running, whether or not they carry a live run. */
  subagentSessionIds: string[];
  /**
   * For each of those conversations, the model of every agent it has running, `''` for one whose model is not recorded yet: what
   * the sessions board draws a dot for, in the model's colour. The same conversations as `subagentSessionIds`, from the same pass.
   */
  subagentModels: Record<string, string[]>;
  /** Conversations with a question or permission prompt waiting, whether or not they carry a live run. */
  awaitingInputSessionIds: string[];
};
/** The usage window's reading, under `usage`. */
export type AccountsUsageStateEvent<TBody extends object> = ServerStateEvent<'accounts_usage_state', TBody>;
/** GET /api/deepseek/balance's answer for one server reading. */
export type DeepseekBalanceStateEvent<TBody extends object> = ServerStateEvent<'deepseek_balance_state', TBody>;
/** GET /api/app-release's answer: the newest release. */
export type AppReleaseStateEvent<TBody extends object> = ServerStateEvent<'app_release_state', TBody>;
/** One published release of the app, as the update prompt and the About tab draw it. */
export type AppReleaseInfo = { title: string; body: string; htmlUrl: string; publishedAt: string };
/** GET /api/app-release's body and app_release_state's: `tag` is GitHub's tag name verbatim (`v1.2.3`); both fields are null when the repository has published no release. */
export type AppReleaseReading = { tag: string | null; release: AppReleaseInfo | null };

/** Sent to every open socket after a followup is filed, closed or reopened. It names the chat by its APP session id under `appSessionId` — deliberately NOT `sessionId`: the workspace flags a chat for attention (the unread mark) when any frame carries a `sessionId` that is not the one on screen (`useProjectsState`), and a chat's items moving is no news in the transcript. A widget re-reads when the id is its own chat's and ignores the frame otherwise. It carries no `seq`, so it can never become a transcript row. */
export type FollowupsChangedEvent = { kind: 'followups_changed'; appSessionId: string; at: number };

/** Sent to every open socket after a chat's panel changed: a thing shown, a new version of it, or the panel cleared. It names the chat by its APP session id under `appSessionId` (never `sessionId`, which would raise the chat's unread mark), and nothing else: a panel of that chat reads its versions again. */
export type SessionPanelChangedEvent = { kind: 'session_panel_changed'; appSessionId: string; at: number };

/** Sent to every open socket after a chat's scheduled messages changed: one was scheduled, cancelled or dismissed, claimed by the dispatcher as its turn starts, or failed to send. It names the chat by its APP session id under `sessionId` and nothing else — no message and no text — so a composer showing that chat re-reads the list through the authenticated per-user GET and every other composer ignores the frame. Because it carries `sessionId`, the workspace's unread mark (`useProjectsState`) and the transcript handler (`useChatRealtimeHandlers`) each name this kind and leave it alone; it carries no `seq`, so it can never become a transcript row. */
export type ScheduledMessagesChangedEvent = { kind: 'scheduled_messages_changed'; sessionId: string; at: number };

// ---------------------------
//----------------- DISPATCHER: the store's one status document, mirrored key for key ------------
// The dispatcher keeps its plans in a SQLite store rather than in files, so the ONE picture of them
// is a document: `hooks/dispatcher/report.py::snapshot`, what `dispatcher status --json` prints. The
// types below mirror it key for key and name for name. The server converts NOTHING — every key, word
// and string below is the document's own — and the client's `epochOf` is the single ISO-to-epoch
// edge, because every time below is the store's own `YYYY-MM-DDTHH:MM:SSZ` UTC string, never a
// number. ONE TEXT IN TWO FILES (`src/shared/types.ts` and `server/shared/types.ts`, the two
// builds' shared trees): a change to either shape belongs in both at once.

/** One stage of a phase's chain: a row of the store's `stages` table, `phase_chain`'s projection of the chain record (`chain.json`). `settle` REPLACES a phase's rows rather than appending, so a stage a walk re-enters is one row again (INV-181). `soul` is the soul the stage launched and `launch_id` that launch's own id; `resumed_sid` is the session a resume ran it under. `verdict` is the soul's own outcome word and is free text, reaching the DOM as a text node. `cost_usd` is PAID dollars — `0` on a stage on the operator's Claude subscription — and the `tokens`/`tokens_in`/`tokens_out` beside it are THE SUBSCRIPTION'S ALONE: a spend figure is dollars OR tokens, by who was used (operator rule, 2026-09-24), so a stage a vendor billed reads `0` in all three beside its `$`. All three come off the launch's own `result.json` at the dispatcher's report time, never from a store column (INV-172). `tokens_cache_read` is the part of `tokens_in` SERVED from the prompt cache (`costs.claude_cache_read`) — the card's `(94% cache)` numerator — and `null` where nothing states it: a record written before the field (no backfill), or on a phase, plan or arc, a sum over any such record, since a partial numerator under a whole `in` would understate the share. `paid_vendor` names the vendor those paid dollars were billed by (`DeepSeek`, `Claude API`, or `""` for a mix or a row whose record is gone), read tolerantly: a build older than the field writes none. */
export type DispatcherStage = { name: string; soul: string | null; launch_id: string | null; session_id: string | null; resumed_sid: string | null; launched_at: string | null; returned_at: string | null; output_path: string | null; verdict: string | null; cost_usd: number; paid_vendor: string | null; tokens: number; tokens_in: number; tokens_out: number; tokens_cache_read: number | null };
/** How a single session's model was chosen, `single.pick`'s `as_dict()` on the house side. `by` is `auto` when the automatic pick sized the design (`files`, the distinct file names it names, against the threshold `at`: the launch table's `[single.auto]`) and `row` when the Single session row's own model stood. `model` and `effort` are what the session launched at, `effort` `null` where the table names none. `files` and `at` are filled either way. Drawn by `SingleTag`. */
export type DispatcherPick = { by: 'auto' | 'row'; model: string; effort: string | null; files: number; at: number };
/** A plan one session builds whole (`report_gates.single_of`): `files` is the count its cut recorded and `pick` the launch's own pick, `null` until the session has launched. Derived from the plan's event log at every read, never stored (INV-172). */
export type DispatcherSingle = { files: number; pick: DispatcherPick | null };
/** One of a single-session plan's four gates (`report_gates.gates_of`), always in the order `scenarios`, `build`, `review`, `docs`, derived at every read (INV-172). `state` is `next` (no stage yet), `live` (a stage is out), `done`, `failed` (the walk ended dead or blocked in it) or `waiting` (the walk waits or is at a ruling in it). `launch_id` is its newest stage's launch, `null` before one; `sent_back` is true when the gate holds more than one launch. The spend keys are sums of its stages' own and read as a stage's are, dollars OR tokens (INV-4299); `runtime_s` is the seconds its stages' spans cover. Drawn by `PlanGates`. */
export type DispatcherGate = { gate: 'scenarios' | 'build' | 'review' | 'docs'; state: 'next' | 'live' | 'done' | 'failed' | 'waiting'; launch_id: string | null; sent_back: boolean; runtime_s: number; cost_usd: number; paid_vendor: string | null; tokens: number; tokens_in: number; tokens_out: number; tokens_cache_read: number | null };
/** One phase of a plan, addressed by its stable `key` (INV-183 — never by position, which `put_phases` renumbers on every reload). `busy` is `phase_chain.busy`: the walker alive OR the soul it has in flight still out, which is the question the rule and the daemon ask — a phase whose walker was killed while its soul still bills reads busy, so the status column alone is never the liveness answer (INV-186). `waits_on` carries the waited phases' KEYS in position order, `start_here` the phase row's own JSON list of entry points. `rounds` is `store.rounds` — the DISTINCT `athena-*` stage names, never the launch count — and `cost_usd` sums this phase's stage rows; both are derived at read time, never stored (INV-172). `tokens*` are the same sum over the stages' own records, PAID dollars' token counterpart. `paid_vendor` labels that sum the same way, `""` for a mix. */
export type DispatcherPhase = { key: string; position: number; title: string; assignee: string; status: 'not started' | 'running' | 'done'; chain_id: string | null; done_at: string | null; waits_on: string[]; busy: boolean; /** Why this phase's run has ENDED with nothing to record it (`report_stall`), or `null` while it is moving, settled or not the daemon's to move: `dispatcher_down` — no daemon holds the home — or `ended_unrecorded` — a daemon does and has not recorded the ending. Never the status column, which is the thing that lags: a phase reads `running` here for as long as nothing settles it. */ stalled: DispatcherStall | null; rounds: number; cost_usd: number; paid_vendor: string | null; tokens: number; tokens_in: number; tokens_out: number; tokens_cache_read: number | null; /** `asked` while this phase's walk waits on its designer's ruling (`report.phase_dict.ruling`), else `null` — and `null` against a build older than the key. */ ruling: DispatcherPhaseRuling | null; /** The second this phase's walk holds for and the builder's own words for why (`report.phase_dict.waiting`, `waits.waiting`): `until` is the store's UTC stamp, `why` free text that reaches the DOM as a text node. `null` while the walk does not wait, and against a build older than the key. */ waiting: DispatcherPhaseWaiting | null; /** The pipeline's type of work for this phase (`screen`, `port`) and that type's case, or null for a phase cut before types. */ work?: string | null; case?: string | null; /** Every soul that reviews this phase, the round's own reviewer first; `[]` when the document names none. */ reviewers?: string[]; /** Who picked the crew: `odysseus` or `script` (the pipeline file), or null when the document does not say. */ crew_by?: string | null; start_here: string[]; stages: DispatcherStage[] };
/** One line of a plan's log, oldest first in `DispatcherPlan.events`. `phase` is the phase's KEY or null — the table stores a phase id, and an id is not an address (INV-183). `detail` is free text and reaches the DOM as a text node. */
export type DispatcherEvent = { id: number; at: string; phase: string | null; kind: string; detail: string | null };
/** ONE planner outing: the soul the dispatcher's daemon has out on one piece of work, on one model, for one stretch of time — `store_planners`' row as `report_planners._entry` reads it. A planner is NOT a phase and not a stage: nothing in a session dispatches it, it rides the operator's Claude subscription (so `tokens` is the figure and `cost_usd` is `0`), and its liveness is the store's own `state` rather than a column a card has to derive. `target` is the bare name the outing is FOR — a plan's, or an ARC's for the arc's own design, its cut and its judgment — and `plan` is the name it lands in, equal to `target` except for a judgment, which targets its arc and lands in `<arc>--judgment`. `verb` is the work it is doing and `state` is the row's own: `queued` and `out` are LIVE (the rule owes each something), `ended` is the record that the child is gone. `stalled` is the document's ONE derived word and is true on exactly the endings whose work is still unfinished — every `ended` entry the document carries is one, so a reader never re-asks the question to tell them apart. `outcome` is what an ending left behind: `done` when it did what it was for, else the crash the launch's own `result.json` carried. `launch_id` names the launch, and `tokens`/`cost_usd` are read off that launch's result at report time and never stored (INV-172). `paid_vendor` is the label of those dollars, off the launch's own bill word. */
export type DispatcherPlanner = { id: number; target: string; plan: string; soul: string; verb: 'design' | 'judge' | 'tell' | 'cut'; model: string; state: 'queued' | 'out' | 'ended'; stalled: boolean; launch_id: string | null; created_at: string; launched_at: string | null; ended_at: string | null; outcome: string | null; tokens: number; cost_usd: number; paid_vendor: string | null; /** The pacer's clause on THIS queued outing, with its `pace:` lead, or `''` (`report.snapshot` → `pace_report.mark_outings`, off the document's one walk): the words `dispatcher`'s `held planner …` line prints for it. The board draws it with an Override on the outing's Planning line only while its subject has neither a plan card nor a deck drawn on the screen (`PlanningCard`, `PlanningLine.drawn`: an epic's design before any plan of it exists, or a feature or epic the operator has put away); an outing whose card or deck is drawn is held on it (`plan.pace_hold`, `arc.pace_hold`), so each hold has one press. `''` against a dispatcher build older than the key (read tolerantly, `plannerOf`). */ pace_hold: string; /** Whether the outing's target carries the operator's override (`dispatcher override <name>`, a plan's or an epic's) — a lifted outing reads `pace_hold` `''` and a Planning line whose subject has no card or deck drawn then draws `Override on` with its Turn off. `false` against a build older than the key. */ overridden: boolean; /** The agent THIS outing is out on, waiting for CPU (`report.snapshot` → `cpu_report.mark_outings`): `{launch, since, words}`, or `null`. The Planning line draws it with an Override that lets THAT agent start now only while the outing's subject has neither a plan card nor a deck on screen — a drawn card or deck carries it (`plan.cpu_wait`, `arc.cpu_wait`), so each wait has one press. `null` against a build older than the key (read tolerantly, `cpuWaitSince`). */ cpu_wait: DispatcherCpuWait | null; /** Whether a standing planning pause HOLDS this outing — the feature's own or its epic's (`report_planners.mark_paused`, by `store_planning.holder`) — whatever the outing's `state`: queued, out, or the ENDED entry the pause itself left. The pause ends the outing in flight, and the ending stays in the document as a stalled entry while its work is short, so a loose Planning line (an epic's design with no feature yet, no epic on the lane to read its own `planning_paused` from) reads its own flag here: `true` draws Resume planning, `false` Pause planning (`loosePress`). `false` against a dispatcher build older than the key (read tolerantly, `plannerOf`). */ planning_paused: boolean; /** Why a QUEUED outing has not been launched (`planner_holds.hold_of`, put on the list by `planner_holds.mark_waiting` off the document's one read-only pace context): the take-up's own reason for passing the row over, in the words its `held planner …` line ends with — `planning paused`, `queue: Pause all is on`, the pacer's clause with its `pace:` lead, `waits for its own outing to end`, `a launch of it is being recorded` — so a queued outing is never one a reader cannot account for. `''` for an outing that is not queued, for one nothing holds (the daemon takes it up at once), and against a dispatcher build older than the key (read tolerantly, `plannerOf`). The pacer's clause is also this outing's `pace_hold`, which the card draws with its Override: the badge says it there once and leaves it out of its own line. */ waiting: string; /** The sentence of the house's open `no-run` record for this outing (`report_planners._entry`, `run_record.open_alert`): the house could not get a run behind it — it could not heal the claim, or the launch was refused outright — and the sentence says what it tried and why, in plain words with no row or launch id. `''` while no record stands since the outing's latest stamp, and against a dispatcher build older than the key (read tolerantly, `plannerOf`). Read at every report and never stored (INV-172), so a later outing of the same work starts clean; the endings notifier pushed the same sentence once, as `dispatcher.no_run`, when the record was written. The badge draws it in the `danger` tone, in place of the outing's own state word. */ no_run: string };
/** A card row's state in the dispatcher's store (`store_cards.STATES`). */
export type DispatcherCardState = 'told' | 'queued' | 'walking' | 'asking' | 'done' | 'handed-back' | 'stopped' | 'withdrawn';
/** One case a card's walk wrote or ran, its word derived at the dispatcher's read and never stored (INV-172). */
export type DispatcherCardCase = { suite: string; name: string; word: string };
/** One stage entry of the card's walk, read off its chain record as a walking phase's stages are (`phase_chain.stage_rows`); `cost_usd` is paid dollars. */
export type DispatcherCardStage = { name: string; soul: string | null; launch_id: string | null; status: string | null; verdict: string | null; cost_usd: number; /** The sitting's own tokens: its spend when it rode the Claude subscription, where `cost_usd` is 0. */ tokens_in: number; tokens_out: number };
/** One board card the dispatcher walks, as `dispatcher status --json`'s `cards` lists it (`report_cards.py`): `board`/`card` are the board's own ids, `hold` is the sentence a queued card waits on (null otherwise), `waits_on` the dispatcher's row id of the card it waits for. Read by `dispatcher-card.reader.ts`. `flow` `cure` is the night's cure walk of a regression; `waited_days` and `rides_as` say how long a queued card has waited and the priority it is taken at once ageing moved it (null on any other card, and from a dispatcher build older than them). `single` is the single session's pick when one session walks the card (`report_cards`), else `null`; read tolerantly, a build older than the key writes none. */
export type DispatcherCard = { board: string; card: string; title: string; state: DispatcherCardState; flow: 'bug' | 'change' | 'tweak' | 'cure' | 'diagnosed' | null; part: 'whole' | 'fix' | 'change'; sorted_by: string | null; confidence: number | null; hold: string | null; waits_on: number | null; waited_days: number | null; rides_as: 'high' | 'medium' | 'low' | null; chain_id: string | null; cases: DispatcherCardCase[]; stages: DispatcherCardStage[]; single: DispatcherPick | null };
/** The two causes a phase's or a plan's `stalled` word carries (`report_stall`): `dispatcher_down` when no daemon holds the home, so nothing can record anything, and `ended_unrecorded` when one does and has not. Both are answered by Resume, which wakes or starts the daemon. */
export type DispatcherStall = 'dispatcher_down' | 'ended_unrecorded';
/** The plan's word, in ONE precedence: `complete`, `hidden`, `scheduled`, `paused`, `queued`, `stalled`, `live`, `parked`, else `idle`. `hidden` is a plan the operator hid (`DispatcherPlan.hidden` says since when): held out of the queue and paused until he Shows it, and it outranks every word below it — an hour armed for it fires into a refusal, so a card reading `scheduled` over it would promise a start nothing makes. `stalled` is a released plan (approved, unpaused) whose only running work has ENDED with nothing to record it — never `live`, because nothing is moving it; `DispatcherPlan.stalled` says why. `scheduled` outranks the pause flag on purpose — a paused plan with an hour set is going to start by itself, and calling it merely `paused` would hide the one fact the operator needs. `paused` and `queued` are told apart by whether a walk ever launched: a paused plan that has run is stopped mid-plan, one that never launched is still waiting at the gate. */
export type DispatcherPlanStatus = 'idle' | 'parked' | 'queued' | 'scheduled' | 'paused' | 'stalled' | 'live' | 'hidden' | 'complete';
/** Since when the operator has had a plan hidden, and the epic whose press it was (`hooks/dispatcher/store_hidden.py`, `report.hidden_reading`): `at` is the hide's own store stamp — the moment the card's news let-go compares against — and `arc` is the epic's bare name when the press was the epic deck's (its plans then leave and return as one), else `null`. */
export type DispatcherPlanHidden = { at: string; arc: string | null };
/** The operator's planning brake on ONE feature or ONE epic (`dispatcher pause-planning <name>`; the dispatcher's own record, `hooks/dispatcher/store_planning.py`): `at` is the press's store stamp (`YYYY-MM-DDTHH:MM:SSZ`) and `by` the door that pressed it — `cli` (his terminal) or `app:card` (this app's card). It is NOT the walk's `paused` flag, which also means the gate's hold, a Hide, park-at-peak and the backoff. `DispatcherPlan.planning_paused` and `DispatcherArc.planning_paused` carry it, each `null` while that subject's OWN brake does not stand; read tolerantly (`planningPausedSince`), and a key that IS there and is neither `null` nor `{at, by}` text is refused by name. */
export type DispatcherPlanningPause = { at: string; by: string };
/** One agent the runner is holding back because the box's CPU is full (`hooks/plan_runner/pacer/cpu_wait.py`): `launch` is the launch id an Override lets go (`POST /api/dispatch-souls/launches/:id/cpu-release`), `since` the epoch SECONDS it began to wait, `words` the gate's own sentence for why — drawn as written, never composed here. */
export type DispatcherCpuWait = { launch: string; since: number; words: string };
/** One of the Accept prompt's four answers (`hooks/intent_lock.py` `OPTIONS`): `queue` (starts on its turn), `hold` (queued, held until released), `hide` (held until shown) and `rework` (notes back to the designer). Read off an option's label by `acceptAnswerOf`, never off its position. */
export type DispatcherAcceptAnswer = 'queue' | 'hold' | 'hide' | 'rework';
/** The prompt CloudCLI has put up for a plan — on its card in the Roadmap tab's In flight face and in the Runs widget — and is still waiting on (`hooks/dispatcher/ask.py:asking`) — `null` on every plan it is not asking. `accept` is the intent lock: `question` is `dispatcher question`'s prompt word for word, markdown (the census line, what the plan delivers, its facts and open questions, then the phase lines with the done ones marked), `token` the lock it carries, `options` the three answers in their contract order — Queue, Hide, Rework — and `rework` the designer targets a Rework's notes are told to; `plans` is every plan the one lock names (an arc's lock names each plan of it still owing an Accept). `questions` is the designer's round: each question's text and options as `dispatcher show` prints them, and `target`, the name `dispatcher tell` sends the answers to. `asked` is the store's own record of the ask — the `asked` event's id and stamp — which is what makes a prompt the same ask across a restart. The card, the phone's buttons and every verb an answer runs are drawn from this and nothing else. */
export type DispatcherAsk = { plan: string; plans: string[]; asked: { id: number; at: string } } & ({ kind: 'accept'; header: string; question: string; token: string; options: Array<{ label: string; description: string }>; rework: string[] } | { kind: 'questions'; questions: Array<{ text: string; options: string[] }>; target: string });
/** Who settled a choice a walk met (`store_decided`): `builder` — the builder took a default he can undo and wrote it down (a `DECIDED:` block); `rule` — the walk's own rule ruled a dispute, or noted a tool that would not run; `designer` — the plan's designer ruled a dispute he was asked. */
export type DispatcherDecidedBy = 'builder' | 'rule' | 'designer';
/** One choice made FOR the operator since the plan's last load (`report.plan_dict.decided`, `store_decided.since_load`), oldest first. `id` is the row's own and `at` its stamp; `task` is the TITLE of the phase it was made in (never its key, INV-76), `null` for a choice of no phase. `what` is what was left open, `choice` what was done, `why` one line, `undo` what reverses it. */
export type DispatcherDecided = { id: number; at: string; task: string | null; by: DispatcherDecidedBy; what: string; choice: string; why: string; undo: string };
/** A phase whose walk waits on its designer (`report.phase_dict.ruling`, `decider.waiting`): `asked` while his ruling is owed. */
export type DispatcherPhaseRuling = 'asked';
/** A phase whose walk holds until a second its proof needs (`report.phase_dict.waiting`): the instant and why. */
export type DispatcherPhaseWaiting = { until: string; why: string };
/** One plan whole: its row, its waits, its armed hour, its books, its phases in position order and its log oldest first. `state` is the STORE's own state word — `designing`, `designed`, `questions`, `loaded`, `parked` — a string rather than a union, because the store's vocabulary belongs to the store. `goal` is null on a plan that has been opened and not yet designed. `session` is the session that opened it, `author` the soul that wrote its design. `schedule` is the armed hour read back out of systemd at this instant (`schedule.armed`), `{ start_at, unit }` with `start_at` the timer's own ISO stamp — so a timer stopped or fired by hand reads null here at once. `cost_usd`, `rounds` and `tokens*` sum this plan's phases — and `cost_usd` is PAID dollars, so a plan that rode the operator's Claude subscription reads `0` there while its tokens count everything it spent. `paid_vendor` names the vendor those dollars were billed by (`DeepSeek`, `Claude API`, or `""` for a mix or a swept record), read tolerantly. `launched` is whether a walk has ever gone out for it — see the field. `single` and `gates` are `report_gates`' two keys, both `null` for every plan but one a single session builds whole: `single` is its cut and its pick, `gates` its four gates, which the card draws in place of the track, the receipt and the task list. Read tolerantly: a build older than the keys writes neither. */
export type DispatcherPlan = { name: string; state: string; status: DispatcherPlanStatus; /** Since when the operator has had this plan hidden, or `null` while it is shown (`DispatcherPlanHidden`). Set exactly when `status` is `hidden`. Read tolerantly: a dispatcher build older than the key writes none, which reads as shown. */ hidden: DispatcherPlanHidden | null; repo: string; goal: string | null; delivers: string | null; session: string | null; /** The ONE field the server ADDS, which is why this type is not a pure mirror: the plan's `session` resolved through `sessionsDb.resolveAppSessionId` (the rule `dispatcher-state.service.ts` follows), `null` when the plan names no session or the id resolves to none. The document's own `session` travels untouched beside it. */ session_app_id: string | null; author: string | null; /** The name of the ARC this plan belongs to (`plans.arc_id` read through the arc row), or `null` for a plan of no arc — the join a card makes against the same document's `arcs` list. The bare name, with no `.arc` adornment. */ arc: string | null; /** The ONE planner outing this plan reports (`report_planners.of_plan`): its own newest live row, else its arc's when it has none of its own, then the newest ending of either whose work is still SHORT of a plan. So a plan of an arc being designed whole reports the arc's design, and a plan whose own cut died reports that cut. `null` on a plan no planner is on. Read tolerantly (`plannerSince`), so a dispatcher build older than the field draws no badge rather than blanking every card. */ planner: DispatcherPlanner | null; /** The plan's EFFECTIVE model word (`dispatcher/model.py:model.of`): its own, else its arc's, else the HOUSE switch's reading now (`deepseek_flash.flag`, the one Settings and the chat box draw) — what this plan's next chain will really be launched with, never a bare column. `null` only against a dispatcher build older than the field, which reads the house switch (`effectiveModelWord`). */ model: DispatcherModelWord | null; /** The plan's OWN model word (`plans.model`), or `null` while it carries none and follows its epic and then the house switch — the override a card's fold names. `null` against a build older than the field. */ model_own: DispatcherModelWord | null; /** THIS plan's posture in one phrase (`width.word`): the route it walks, as the gate acts on it — `claude route`. The card's caption reads it in place of the box's `DispatcherRoute.word`, so a plan is never captioned with a word that is not the one in force for it. `null` against a build older than the field, where the box's phrase is the only one there is. */ posture: string | null; /** Why this plan waits for its epic's turn (`report.plan_dict.queue_hold`): the QUEUE clause the gate (`line_gate.hold`, the first of the two `width.reason` asks) returns for the plan's first ready phase — `queue: Pause all is on` or `queue: <epic> goes first` — while the plan is eligible, and `null` otherwise (an epic that has started, an epic whose turn it is, a plan of no epic). It is the clause as the dispatcher words it, with the `queue:` lead; the card strips the lead. `null` against a dispatcher build older than the field, where no line is drawn. Read tolerantly (`textSince`). */ queue_hold: string | null; /** Why this plan waits for the pacer's room (`report.plan_dict.pace_hold`, interface VI's gate): the PACE clause of the first of the plan's OWN asks the pacer holds (`pace_report.plan_hold`, off the document's one walk) — any ready phase, not only the first (`pace: no room on the weekly window — …`, or `pace: <plan> <phase> goes first`), else a queued planner outing aimed at the plan (a design, tell or cut the pacer has not let out); an outing aimed at its EPIC is the epic's (`DispatcherArc.pace_hold`) — and `""`/absent otherwise — always `""` while `overridden` is `true`, since the override is what lifts the hold. It is the clause as the dispatcher words it, with the `pace:` lead; the card strips the lead and draws it in the same row as `queue_hold`, beside it when both are set (a plan the queue holds carries a clause only for a planner outing aimed at it). Absent against a dispatcher build older than the field, where no line is drawn. Read tolerantly (`textSince`). */ pace_hold?: string; /** Whether the plan starts PAST THE PACER by the operator's override (`report.plan_dict.overridden`, the `pace-overridden` record on the plan's log — `dispatcher override`): the pacer's hold is lifted for this plan's phases and for the queued planner outings aimed at it, and nothing else is. `pace_hold` is `""` while this is `true`: a held plan the operator lifted reads `overridden: true` and no clause. `false` for a finished plan (unless a planner outing aimed at it is queued or out — a hand `tell` the pacer holds) and against a dispatcher build older than the field. The card draws `Override on` with `Turn off` from it, and `Override` beside `pace_hold` while it is `false`. Read tolerantly (`flagSince`). */ overridden: boolean; /** The agent of this plan that waits for the box's CPU to have room — one of its phases' stages, else a planner outing aimed at the plan (`report.plan_dict`, `cpu_report.of_plan`) — or `null`. The card says it with an Override that lets THAT agent start now and leaves the check on; it is a fact about an agent and not a hold on the plan, so `pace_hold` and `overridden` do not move with it. `null` against a build older than the key. */ cpu_wait: DispatcherCpuWait | null; /** The operator's planning pause on THIS feature alone (`DispatcherPlanningPause`), or `null` while its own does not stand — its epic's is `DispatcherArc.planning_paused` (`report.plan_dict`, `store_planning.plan_pause`). The pause holds the feature's designs, tells, cuts and judgments and ended the outing in flight; its walk, the queue and the pacer go on as they were, so `status` does not move with it. The card's head draws `Planning paused` from it, and the feature's Planning line its Resume planning, and no Resume planner while it stands. `null` against a dispatcher build older than the key (read tolerantly, `planningPausedSince`). */ planning_paused: DispatcherPlanningPause | null; created_at: string; updated_at: string; completed_at: string | null; prompted_at: string | null; paused: boolean; /** Whether a walk has EVER gone out for this plan (`report.launched`, read off the plan's own event rows and never stored — INV-172). It is the ONE fact the status word cannot state on its own: `paused` and `scheduled` both describe a plan that is not moving, and neither says whether it was stopped mid-walk or is still waiting at the gate. So it is also the word on the card's primary button — Resume for the first, Start for the second (a feature's own Start, the override of the board's one Start). An epic's deck draws nothing off it: its Resume is drawn for a plan stopped mid-walk or stalled, and its Pause for a released one (`report_arcs.midwalk` / `.stalled` / `.walking`). `false` against a dispatcher build older than the field. */ launched: boolean; /** Why the plan's ONLY running work has ended with nothing to record it (`report_stall`), or `null`: the cause beside the `stalled` status word, derived once by the dispatcher so no card works it out. */ stalled: DispatcherStall | null; approved: { at: string; by: string } | null; /** The operator's "Accept when cut" press on this plan (`store_armed`) — the door that pressed it, when, and the design stamp he read — or `null`. Set only while the plan is `designed` or its cut is landing; the daemon approves the first cut of that exact design and clears it. */ accept_armed: { at: string; by: string; design: string } | null; /** The stamp of the design the plan carries now (`designs.loaded_at`), or `null` before one is loaded: the card sends it back with its press, so a press on a design that has since moved is refused. */ design_loaded_at: string | null; /** The prompt CloudCLI has put up for this plan and is waiting on (`DispatcherAsk`), or `null`. Read tolerantly (`askingSince`): a dispatcher build older than the key asks nothing. */ asking: DispatcherAsk | null; waits_on: string[]; schedule: { start_at: string; unit: string } | null; cost_usd: number; paid_vendor: string | null; tokens: number; tokens_in: number; tokens_out: number; tokens_cache_read: number | null; /** How long at least one agent was out on this plan, in whole seconds (`report_runtime`): the union of its planner outings' and its stage tries' intervals — overlaps counted once, pauses and waits not at all — derived at read time, never stored. An interval still open ends at the document's own reading time, so the figure moves while an agent is out and stands still otherwise; a card ticks it between frames only while `agentsOut` says one is (`workingTime.ts`). The frame's lane compares pictures WITHOUT this key (`dispatcher-watcher.service.ts`), because it moves on every read of a live plan. `0` against a build older than the field. */ runtime_s: number; rounds: number; /** The choices made FOR the operator since this plan's last load (`report.plan_dict.decided`), oldest first — `[]` against a dispatcher build older than the key. */ decided: DispatcherDecided[]; phases: DispatcherPhase[]; events: DispatcherEvent[]; single: DispatcherSingle | null; gates: DispatcherGate[] | null };
/** An arc's derived word, in ONE precedence (`store_arcs.arc_word`): `empty`, `complete`, `hidden`, `judging`, `stalled`, `live`, then its plans' OWN waiting word — `scheduled`, `paused`, `queued` — else `designing`. `empty` comes FIRST because an arc whose every plan was dropped has no plan row for anything below it to read; `complete` next, when every plan of it carries its completion stamp, its judgment's included (an epic created with one feature opens none, and never reads `judging`); `hidden` when EVERY open plan of it is hidden — the operator put the whole epic away, and it keeps its place out of the queue's line; `judging` while the arc's own judgment plan exists and has not finished (no stamp, and not every phase of it done), because that plan IS a plan of its arc and would otherwise read as work still being designed, queued or live; then `live` while any phase of any of its plans is walking (`phase_chain.busy`, never the status column — INV-186) or while a plan of it is approved, unpaused and unfinished and so the rule's to take up (the same set `DispatcherArc.walking` draws Pause for); then the STRONGEST waiting word its plans carry (`report.status_word`), for an arc none of whose plans is still being designed: `scheduled` with an hour armed, `paused` stopped mid-walk, else `queued` at the gate. Never a column: INV-172. */
export type DispatcherArcStatus = 'empty' | 'complete' | 'hidden' | 'judging' | 'stalled' | 'live' | 'scheduled' | 'paused' | 'queued' | 'designing';
/** An epic's place in the queue (`report_arcs.arc_dict.queue`, from `line_gate.places`): `position` is its place counted from 1, top down — the run order the operator gave In flight — and `turn` says what that place means NOW: `now` (it is running, it is the first epic not started that can start with no epic above it able to, or a plan of it was let through the queue's order by its own press or by a wait of an epic in progress), `waiting` (its turn is behind an epic above it), `paused` (the dial's Pause all is on, so no epic starts) or `hidden` (every open plan of the epic is hidden: it keeps its place and is out of the line). Never a column and never the arc's status word (INV-172): the store holds only the place the operator gave and when, and membership and turns are derived at every read (`epic_line`, `line_gate`). Where an epic is NOT in the queue — its turn is over, or it has no open plan — the arc's `queue` is `null`, never a place. */
export type DispatcherArcQueue = { position: number; turn: 'now' | 'waiting' | 'paused' | 'hidden' };
/** An epic's open `no-run` record as the document states it: `id` is the record's row in the epic's own log (`arc_events`), a SEQUENCE OF ITS OWN — never an event id of a plan's log — so the endings notifier keeps a mark of its own for it (`dispatcher-arc-alerts.service.ts`) and pushes each record once; `at` is the record's store stamp, which the mark reads beside the `id` because the store hands an id out again once the row holding it is removed (`arc_events.id` has no AUTOINCREMENT) and a stamp only climbs, and `detail` the sentence that says why the house could not get a run behind the epic's outing and what it tried first. It stands while the epic's newest own outing has not moved past it. */
export type DispatcherArcNoRun = { id: number; at: string; detail: string };
/** The mark the endings notifier keeps on an EPIC's `no-run` alerts (`dispatcher-arc-alerts.service.ts`; `dispatcher.module.ts` stores it in `app_config`): the highest record `id` told and the latest record stamp `at` told, each the maximum of its own, so one pair stands for every alert told. It is a PAIR because the store hands an id out again — `arc_events.id` has no AUTOINCREMENT, so removing the epic that holds the newest row lets the next alert take the same id — and a record that took one is told apart by its stamp, which only climbs: a record is due when its `id` is above `id` or its `at` is after `at`. `at` is `null` for a mark stored before the stamp was kept (a bare id), which compares ids alone until the next announcement writes the pair. */
export type DispatcherArcAlertMark = { id: number; at: string | null };
/** One feature of an epic's one-session builds (`report_single`): `name` is the join key and never drawn, `title` the words the card says it in, `status` the feature's own plan status word (`live`, `paused`, `stalled`, …). */
export type DispatcherSingleFeature = { name: string; title: string; status: string };
/** An epic's one-session builds (`report_arcs.arc_dict.single_build`, `report_single.reading`): `width` is how many of its features may build at once (Settings → Usage-saving mode, 1 to 8), `movable` how many its `Build in one session` would move now (the press is drawn while it is above 0), `building` the features with a session out, `next` those that wait on nothing and start as soon as a place is free, `waiting` those that consume a feature not done yet (`on`: those features with their status words — a paused or stopped one holds its dependants), and `left` the features the last press left as they were with the dispatcher's reason. */
export type DispatcherArcSingleBuild = { width: number; movable: number; building: DispatcherSingleFeature[]; next: DispatcherSingleFeature[]; waiting: (DispatcherSingleFeature & { on: DispatcherSingleFeature[] })[]; left: (DispatcherSingleFeature & { why: string })[] };
/** One arc of the store (`report_arcs.arc_dict`): its words, its own model word, its derived status and the NAMES of its plans, in `store.arc_plans` order — the arc file's order, except for a member that pre-dated its arc — which is what a reader joins against `plans[].arc` in the same document. `model` is the ARC's own word, never one plan's effective one: it is what the arc's control draws and what `dispatcher model <arc> <word>` hands to every plan of the arc. `cost_usd`, the four token keys and `runtime_s` are the epic's books: the plan cards' figures in the same document (`report.plan_dict`'s own, a phase mid-walk counted as its card counts it) cut at the moment each feature JOINED the epic — a stage counts when it launched at or after it, a feature born in the epic counts whole — so an epic that took a finished feature in after it ran does not carry that feature's past, while the feature's own card keeps it (`report_arcs._books`, INV-4299). `paid_vendor` labels those dollars over the same cut. `walking`, `stopped` and `schedule` are its own verbs' readings, taken off the same document's plan rows — so the header and `dispatcher stop|resume|schedule <arc>` can never disagree about what a press reaches. */
export type DispatcherArc = { name: string; goal: string | null; architecture: string | null; delivers: string | null; /** The epic's OWN model word (`report_arcs.arc_dict`), or `null` while it carries none and follows the house switch — never one of its plans' effective words. Pressing it hands the word to every plan of the epic (`store.set_arc_model`), and `default` clears the epic's and theirs. */ model: DispatcherModelWord | null; status: DispatcherArcStatus; /** Whether any of the arc's plans is LIVE (`report_arcs.walking` — the `live` ones): a walk is out on it, or it is approved and unpaused and so the rule's to take up when its waits are complete. This is what `dispatcher stop <arc>` acts on and the set the header draws Pause for — so Pause reaches the plans waiting their turn as well as the one in flight, and the next one cannot start the moment the walker of the one before it ends. */ walking: boolean; /** Whether any of the arc's plans is STOPPED — approved, paused and unfinished (`report_arcs.stopped`): `queued` at the gate, `paused` mid-walk, `scheduled` with an hour armed — never `hidden`, which waits for Show. It is the set a terminal's `dispatcher resume <arc>` and `dispatcher schedule <arc>` act on; the deck draws no press for the whole set (the plans held for their first Start are the board's Start's), only for `midwalk` and `stalled`. */ stopped: boolean; /** Whether any of the arc's plans is STOPPED MID-WALK (`report_arcs.midwalk`): a walk has gone out for it and it is not moving — `paused`, or `scheduled` with an hour armed after a walk. The deck draws Resume for it, beside `stalled`; a plan never launched (waiting for its first Start) is not one, so an epic whose waiting plans are all of that kind draws no Resume. */ midwalk: boolean; /** Whether any of the arc's plans is STALLED (`report_arcs.stalled`): released, with its only running work ended and nothing to record it (`report_stall`). It is what the deck draws Resume for beside `midwalk` — `dispatcher resume <arc>` takes these plans along with the stopped ones, waking the daemon — and it never replaces Pause: a stalled plan is released, so Pause still reaches it (`walking`). */ stalled: boolean; /** The ONE hour the arc's STOPPED plans are armed for, as the timer's own ISO stamp, or null (`report_arcs.hour`). Over the same set the arc's Cancel reaches — which is the set its Start reaches — whoever armed it. One stamp because one press wrote them all; null when none of them is armed, and when they were armed apart — the header then offers the press again rather than naming a time half its plans are not waiting for. */ schedule: string | null; /** How many of the arc's plans the "Accept when cut" press reaches now — `designed` and not yet armed (`report_arcs.armable`). The deck draws the press while this is above zero. */ armable: number; /** How many of the arc's plans carry an "Accept when cut" press (`report_arcs.armed`): what the deck's Cancel reaches. */ armed: number; plans: string[]; /** The one planner outing of the ARC — its design, its cut, its judgment (`report_planners.of_arc`: the newest live row whose `target` IS the arc, else its newest ending still short of a plan). A row naming one of the arc's plans is that PLAN's, and rides `plan.planner` instead, so the deck's header and a card inside it can never state one outing twice. `null` on an arc no planner is on, and against a dispatcher build older than the field. */ planner: DispatcherPlanner | null; /** The usage pacer's clause on the epic's OWN queued outings — the planner rows whose target IS the epic: its design before any plan of it exists, its whole-arc cut, a tell, its judgment (`report_arcs.arc_dict.pace_hold`, `pace_report.arc_hold`), with its `pace:` lead — or `''`. The deck draws it with the epic's Override, and a plan card never repeats it. `''` while `overridden` is true, and against a dispatcher build older than the key (read tolerantly, `arcOf`). */ pace_hold: string; /** Whether the operator has let the epic's own outings start past the pacer (`dispatcher override <arc>`, `store_override.overridden_arcs`) — the deck then draws `Override on` with its Turn off. Derived by the dispatcher from the epic's own log; `false` against a build older than the key. */ overridden: boolean; /** The epic's own planner outing that waits for the box's CPU to have room (`report_arcs.arc_dict`, `cpu_report.of_outings`), or `null`. The deck says it with an Override that lets THAT agent start now; none of its plans' agents is this one's. `null` against a build older than the key. */ cpu_wait: DispatcherCpuWait | null; /** The operator's planning pause on THIS epic (`DispatcherPlanningPause`), or `null` while its own does not stand (`report_arcs.arc_dict`, `store_planning.arc_pause`): it holds the epic's design and cut and every outing of its features, the judgment's included, and ended the ones in flight. Each feature it holds carries `null` of its own — the epic's Planning line holds the one Resume planning that lifts it. `null` against a dispatcher build older than the key (read tolerantly, `planningPausedSince`). */ planning_paused: DispatcherPlanningPause | null; created_at: string; completed_at: string | null; cost_usd: number; paid_vendor: string | null; tokens: number; tokens_in: number; tokens_out: number; tokens_cache_read: number | null; /** How long at least one agent was out on the epic, in whole seconds (`report_arcs.arc_dict`): the UNION of its plans' intervals and the outings whose subject is the epic itself — its design, its cut, its judge — never its plans' `runtime_s` added, because features of one epic walk at the same time. Read like `DispatcherPlan.runtime_s`: derived, ticked between frames only while an agent is out, `0` against a build older than the field. */ runtime_s: number; /** The epic's place in the queue (`report_arcs.arc_dict.queue`, from `line_gate.places`), or `null` for an epic not in it — its turn is over, or no plan of it is open — and against a dispatcher build older than the field, where nothing is drawn of a queue. Read tolerantly (`arcOf`); a key that IS there and does not read is refused by name. */ queue: DispatcherArcQueue | null; /** The epic's OWN open `no-run` record (`DispatcherArcNoRun`), or `null` while none stands (`report_arcs.arc_dict.no_run`, `run_record.open_arc_alert`): the house could not get a run behind an outing that names the epic itself — its design, its whole-arc cut. A record on a PLAN's log is that plan's, never the epic's (`DispatcherPlanner.no_run`, the plan's events). `null` against a dispatcher build older than the key (read tolerantly, `arcOf`). */ no_run: DispatcherArcNoRun | null; /** The epic's one-session builds (`DispatcherArcSingleBuild`, `report_arcs.arc_dict.single_build`): what its `Build in one session` would move, which features build now, which are next and which wait on what. `null` against a dispatcher build older than the key (read tolerantly, `arcOf`). */ single_build: DispatcherArcSingleBuild | null };
/** The week of the pacer's picture (`route.pace.week`), every figure a FRACTION 0..1 like the rest of the dispatcher's document: `used` the newest reading, `projected` the end of the window with the work committed so far, `ceiling` the point the pacer holds new starts under, and `resets_at` epoch SECONDS (multiply by 1000 before `new Date`). EACH FIGURE IS `null` WHEN THE PACER COULD NOT READ IT — the probe's `projected` until the account's cost is measured, a window with no reset behind it — never a reason to refuse the document: a reader that demanded a count kept the last good picture on the board through a probe (measured 2026-10-20). A projected end may stand above the ceiling, and above 1, and is drawn as it is. */
export type DispatcherPaceWindow = { used: number | null; projected: number | null; ceiling: number | null; resets_at: number | null };
/** The reading the pacer's picture was built on (`route.pace.reading`): its epoch SECONDS or `null`, its source word (`stream`, `meter`, `backfill`), and whether it is fresh enough to pace on. */
export type DispatcherPaceReading = { at: number | null; source: string; fresh: boolean };
/** The pacer's picture in the dispatcher's document (`route.pace`, interface VI), every figure a FRACTION 0..1: the account, the reading behind it, the week or `null` when the pacer has none, `probe` while it cannot see the window, `held` how many asks this context held, `opens_at` the earliest moment one is projected to fit (epoch SECONDS) or `null`, and `words` the dispatcher's own one sentence for the board. ABSENT against a dispatcher build older than the field; `null` is the document saying it has no picture. The line draws only on a pace with words. */
export type DispatcherPace = { account: string; reading: DispatcherPaceReading; week: DispatcherPaceWindow | null; probe: boolean; held: number; opens_at: number | null; words: string };
/** This box's posture, as `report.snapshot` reads it on every call: the provider the walks take (`width.route` — the DeepSeek switch, read live, never cached). `word` is the BOX's whole posture in one phrase (`width.word()`): its route — never a `held` line's ending, which names the clause that refused (`width.reason`); one plan's own phrase is `DispatcherPlan.posture`. `park_at_peak` is the operator's third switch file; `peak_until` is when the CURRENT DeepSeek peak window ends, as an ISO stamp, or null outside one — on the Claude route the peak has no price, so it is null whatever the toggle says. */
export type DispatcherRoute = { provider: 'claude' | 'deepseek'; word: string; park_at_peak: boolean; peak_until: string | null; /** The pacer's picture (`route.pace`, interface VI), or `null`/absent while no picture is drawn: the master controller's pace line reads only `words`, and draws nothing without them. */ pace?: DispatcherPace | null; /** How many plans the board's one Start (`dispatcher start`) would let go now — the plans held for their FIRST Start (`first_start.held`: approved, paused, never launched, and an epic's waiting judgment), counted by the dispatcher so the button is drawn for exactly the plans its press reaches. `undefined` against a build older than the field, which draws no Start. */ waiting?: number; /** The EPIC QUEUE's census (`route.epics`, `line_gate.census`): `paused` whether Pause all is on (no epic starts; an outing already out finishes), `planning_through` whether the operator has let PLANNING through the pause (`dispatcher epics run-planning`: planner outings launch while every phase and the queue stay held — true only under a pause, and `false` against a build older than the key, which holds planning under Pause all), and `running` how many epics of the queue have STARTED. The queue runs top down; no limit is drawn. `null` against a dispatcher build older than the field, where the controls are not drawn (the key is absent: another build talking, never a torn document); a key that IS there and does not read is refused by name — `paused` or `planning_through` not a flag, `running` not a whole count. */ epics: { paused: boolean; planning_through: boolean; running: number } | null };
/** This home's daemon. `alive` is the LOCK, not the file: the daemon takes a blocking exclusive flock on `<home>/daemon.lock` before anything else, so an exclusive flock taken by a reader answers without blocking — refused means somebody holds it, and that somebody is the daemon. `pid` and `unit` are therefore only reported on the alive branch: a lock file nobody holds is a dead daemon's, whatever pid it still names, and the unit comes from `/proc/<pid>/cgroup` — the kernel's answer, the one thing the daemon's four-name environment cannot have been handed. */
export type DispatcherDaemon = { alive: boolean; pid: number | null; unit: string | null };
/** The whole picture, pushed on change over `/ws` by the dispatcher lane. It is the document's own keys — `plans`, `arcs`, `planners`, `cards`, `bugs`, `route`, `daemon`, `offpeak_at`, `home`, `generated_at` — with the frame's clock added as `at`, epoch MILLISECONDS (`Date.now()`), unlike every time inside. `offpeak_at` is always a stamp — the next DeepSeek off-peak moment, and the literal `none` when the clock cannot answer — so it is a string and never null. `bugs` is a fingerprint of the bug board's rows (`report_bugs.digest`) that no screen draws: it moves when a ticket, a proposal or a hunt row is written, so the lane speaks and the Proposed features face and the hunters section re-read; `null` from a dispatcher build older than the key. */
export type DispatcherStateEvent = { kind: 'dispatcher_state'; arcs: DispatcherArc[]; plans: DispatcherPlan[]; planners: DispatcherPlanner[]; cards: DispatcherCard[]; bugs: string | null; route: DispatcherRoute; daemon: DispatcherDaemon; offpeak_at: string; home: string; generated_at: string; at: number };
/** The verbs this server may relay: `stop`, `resume`, `schedule` (a stopped plan's Resume at a time — `offpeak`, an ISO timestamp, or `none` to clear), `park` (a designed plan set aside), `unpark` (handed back to be cut), `model` (a plan's or an arc's own DeepSeek / Claude word; restarts nothing and wakes nobody — the word is read when a chain is launched), `drop` (a plan taken out of the store with everything it holds of it — refused while a phase of it walks or a planner outing for it or its arc is live; the one verb no press undoes), `planner-resume` (a plan's stalled planner outing put back to work through the verb the house already has for it — `cut`, `judge`, or a `tell` of `continue` — read fresh off the store at the press; refused when nothing of the plan ended short), `arm-accept` / `disarm-accept` (the operator's "Accept when cut" on a designed plan — or on every designed plan of an arc — and its Cancel; the press carries `--by app:card` and, on a plan, the design stamp it read), `queue` (an epic moved in the queue — `--before` another epic, `--last`, or `--at` a place; an epic's verb alone, relayed only through `POST /arcs/:name/queue`), `epics` (the epic dial's word — `pause` or `resume`; a BOARD verb that names no plan or arc, relayed only through `POST /epics`, so its answer carries `plan: ""`) `start` (the board's one Start — every plan held for its first Start let go at once, the queue and the dial then ordering them; a BOARD verb too, relayed only through `POST /start`, answered with `plan: ""`), `hide` (plans, or an epic's open plans, paused and held out of the queue until shown — relayed only through `POST /hide`) and `unhide` (Show: the hidden plans take their turn in the queue — relayed only through `POST /unhide`); both take plan or epic names in the request body, and their answers carry `plan: ""`. Beside them stands `override` (the operator's lift of the usage pacer's hold for ONE plan, and nothing else — the card's `Override`, and `Turn off` with `--off`; both carry `--by app:card`, and the dispatcher refuses the lift inside a Claude session, which this server's relay never is), and `pause-planning` / `resume-planning` (the operator's brake on ONE feature's or ONE epic's designing and planning, and its lift — the card's `Pause planning` and `Resume planning`; both carry `--by app:card`, the dispatcher resolves the name plan first and then epic, and it refuses `resume-planning` inside a Claude session too, which this server's relay never is; relayed under `/plans/:name` and `/arcs/:name`), and `single` (the card's `Build in one session` on a feature already cut into steps, none started, on Claude: its steps replaced by one session's; an approved feature keeps its approval and its place in the queue, and one not yet approved is accepted by the press as the card's Accept would; it carries `--by app:card`, and the dispatcher refuses it inside a Claude session, which this server's relay never is; relayed under `/plans/:name` alone). Last, `pipeline` (the dispatcher's pipeline acts; a BOARD verb relayed with an empty name, only by the settings module's `pipeline-crew.ts`: `switch` to read or set who picks a phase's crew, and `picks` for how often the two pickers agreed, both `--json`). */
export type DispatcherVerb = 'stop' | 'resume' | 'schedule' | 'park' | 'unpark' | 'model' | 'drop' | 'planner-resume' | 'arm-accept' | 'disarm-accept' | 'queue' | 'epics' | 'start' | 'hide' | 'unhide' | 'override' | 'pause-planning' | 'resume-planning' | 'pipeline' | 'single';
/** What one relayed verb did. A refusal is a RESULT, not an error: the dispatcher prints its refusals on STDOUT (`REFUSED <verb> <name>: <reason>`, exit 2 — `REFUSED epics '<word>': <reason>` for the board's `epics`, which names no plan and whose answer carries `plan: ""`; a not-found line, exit 1 — `no plan <bare>`, or `no plan or arc <bare>` from one of the six verbs an arc's own name also reaches), so `stdout` carries the dispatcher's own first line whole and the reader never gets our paraphrase. `reason` is present only when the dispatcher never got to answer: it timed out, or its binary could not be spawned. */
export type DispatcherVerbResult = { ok: boolean; verb: DispatcherVerb; plan: string; exit: number | null; stdout: string; stderr: string; reason?: 'timeout' | 'spawn-failed' };
/** A plan's or an arc's OWN model word, as the store records it: `deepseek` or `claude`. A row that carries none is `null` everywhere this word is read, and follows its epic and then the HOUSE switch (`deepseek_flash.flag`). The two words have ONE home, `hooks/plan_runner/run_model.py:WORDS`, unpacked by `hooks/dispatcher/model.py` rather than re-spelled. */
export type DispatcherModelWord = 'deepseek' | 'claude';
/** What the model control sends through `POST /plans/:name/model` and `POST /arcs/:name/model`: a `DispatcherModelWord`, or `default` — no word of its own, follow the top (the dispatcher clears the row). The server checks a request against exactly these three (`readDispatcherModelChoice`) before anything is spawned, so the argv word is always ours. */
export type DispatcherModelChoice = DispatcherModelWord | 'default';
/** `GET /plans/offpeak`: the dispatcher's next DeepSeek off-peak moment in epoch SECONDS (`dispatcher offpeak`, derived from `deepseek.PEAK_UTC`), or `null` when the dispatcher could not answer. The card's `Start at …` button shows it in the reader's clock and never computes it. */
export type DispatcherOffpeak = { at: number | null };

// ---------------------------
//----------------- DISPATCHER ANSWERS: how the dispatcher took an operator's answer ------------

/**
 * What the dispatcher did with ONE operator answer carried to it (`carryReply`): `took` — every verb
 * the answer ran exited 0; `already-answered` — the Accept reached a plan the store had approved
 * already (`dispatcher accept` exit 3), so the answer changed nothing and the plan's own approval
 * stands; `refused` — a verb refused, failed or never answered (a stale lock, a plan no longer
 * loaded, a timeout). Consumed by the answer service (which derives it from the verbs' exit codes)
 * and the asks service (which keeps a `took` or `already-answered` prompt down and puts a `refused`
 * one back). It is `DispatcherCardAnswer`'s first three outcomes: the card's door answers this word
 * itself when the dispatcher heard the answer, and its own when it never reached it.
 */
export type DispatcherAnswerOutcome = 'took' | 'already-answered' | 'refused';

/** The card's answer door's reply (`POST /api/dispatcher/answer`). `took`, `already-answered`, `refused`: what the dispatcher did (`carryReply`). `not-open`: no open ask carries the name the card's ask derives — answered, re-cut, changed since it was drawn, or already being carried. `no-answer`: the decision names no offered option, or a Rework carries no notes. `unread`: the store could not be read to find the ask. */
export type DispatcherCardAnswer = {
  outcome: 'took' | 'already-answered' | 'refused' | 'not-open' | 'no-answer' | 'unread';
  /** The one line the card toasts: the dispatcher's own first line when it heard the answer, else the lane's sentence for why it never reached it — the field every relayed verb's sentence travels in. */
  stdout: string;
};

// ---------------------------
/**
 * How a launcher soul is going while it is out, and how it ended once its receipt landed.
 *
 * `stopped` is a cap, not a fault — the wrapper's own hour or its idle bound ended the child — and
 * it is kept apart from `failed` for the same reason the pinned agents keep them apart: the
 * reader's next move differs. These are the pinned strip's own words, one lane down the app.
 */
export type SoulLaunchState = 'running' | 'completed' | 'failed' | 'stopped';
/**
 * One launcher soul — a soul a session started by hand through `plan-runner soul` — as its pin draws it.
 *
 * `provider` is the one the pin PAINTS, and it is settled the way a bill is: `result.json`'s word
 * once that landed, and `spec.json`'s pin before then, because that is the only reading there is.
 * `blocked` marks a launch DeepSeek refused or never answered: it did no work, and the launcher
 * never re-routes a soul to Claude.
 *
 * `model` is the model the soul ran on, from the first record that names one: the id `result.json` records once
 * the receipt landed, else the id the child itself announced on its log's init event (there seconds after the
 * launch, which is what names a running soul that took the default model), else the word `spec.json` launched
 * it with — `''` while none names one, which a pin draws as no model at all.
 *
 * `launched_by` is the CLI session id the launcher stamped into `spec.json` from its own
 * `CLAUDE_CODE_SESSION_ID` at the moment it minted the launch — ownership recorded by the process
 * that made the launch, never read off a transcript. A chain's stages are minted later by the
 * detached walker and carry the stamp of the chat that launched the chain. `null` when the spec
 * names no launcher (a launch from a bare terminal, or one older than the stamp). A client anchors a
 * launch to a chat only on an EXACT match between this and that chat's CLI session id.
 *
 * Every timestamp is epoch SECONDS, which is what the launcher's Python wrote with `time.time()`.
 * `cost_usd`, `tokens`, `tokens_in`/`tokens_out` and `duration_s` are `null` until the receipt lands: a
 * live soul's spend is not knowable from here, and a zero would read as "free" rather than as "not yet".
 *
 * AND ONE HALF OR THE OTHER, NEVER BOTH (operator rule, 2026-09-24): `cost_usd` is PAID dollars — a soul
 * on the operator's Claude subscription reads `0` there — and `tokens*` are THE SUBSCRIPTION'S, `null`
 * throughout on a soul a vendor billed, whose tokens are that vendor's own business. So the pin draws
 * `$0.28 DeepSeek` with no tokens or `1.2M in · 48k out` with no `$`.
 */
export type SoulLaunchSnapshot = { launch_id: string; launched_by: string | null; dispatcher_work: boolean; role: string; agent: string; brief: string; provider: 'deepseek' | 'claude'; model: string; blocked: boolean; /** Set while the launch is waiting for the box's CPU to have room (`hooks/plan_runner/pacer/cpu_marker.py`'s marker, read while its launcher is alive and its soul has not started): the pin says "Waiting for CPU" with an Override instead of `running`. `null` otherwise. */ cpu_wait: DispatcherCpuWait | null; state: SoulLaunchState; status: string; cause: string; started_at: number; ended_at: number | null; duration_s: number | null; cost_usd: number | null; tokens: number | null; tokens_in: number | null; tokens_out: number | null };
/** The whole picture, pushed on change over `/ws`. `launches` is ordered by `started_at` ascending, oldest first. `at` is epoch MILLISECONDS (`Date.now()`), unlike every field inside a snapshot. */
export type SoulLaunchStateEvent = { kind: 'soul_launch_state'; launches: SoulLaunchSnapshot[]; at: number };
// ---------------------------
//----------------- UNIVERSE: the estate map and its live activity ------------
/**
 * One node of the estate map — a star (a tracked file), a body (a directory), a galaxy (a repo),
 * the sun (`core`), or an endpoint (a Postgres database or an MCP server).
 *
 * The keys are the crawler's own short ones and the numbers are the crawler's own, carried through
 * untouched: `l`, `t` and `c` come off the git history, and `p` is an index into the map's `nodes`
 * array, assigned by the one process that wrote them. Nothing downstream recomputes an index — a
 * second assignment rule is a second answer to the same question.
 */
export type UniverseNode = {
  /** Basename only — the path a node sits at is the chain of `p` links above it. */
  n: string;
  /** Parent node index, `-1` for a node that hangs off nothing: a repo, the sun, an endpoint. */
  p: number;
  /** `system` is a directory the crawler's `systems.json` names as an integration folder — one
   *  per outside system the repo talks to — a body like `dir` in every way but the mark. */
  k: 'galaxy' | 'core' | 'dir' | 'endpoint' | 'system' | 'source' | 'config' | 'docs' | 'data-sql' | 'assets' | 'other';
  /** Lines of the file; `0` for a directory or an endpoint, which have no length. */
  l: number;
  /** Epoch SECONDS of the newest commit touching it, from the same `git log` the map was built on. */
  t: number;
  /** Commits touching it — churn, the number that says whether a file is alive or a fossil. */
  c: number;
};

/**
 * The whole estate as one payload: every repo the registry covers, flattened into one node list
 * with every index already global.
 *
 * This is `merged.json` exactly as the crawler wrote it, and it is the only thing the fork reads —
 * the per-repo files beside it are the crawler's own working form. `mapId` is the first 12 hex of
 * the four repo HEAD shas joined by a newline, so it changes when, and only when, a repo's HEAD
 * moves: a client holding a different one refetches, and that is the entire invalidation rule.
 *
 * `resolve` is shipped as DATA rather than restated as code: a consumer takes the FIRST entry its
 * path starts with, and never re-sorts. The entries are ordered longest path first because the
 * ordering IS the rule — without it `/home/me/.claude` swallows the repo inside it.
 */
export type UniverseMap = {
  mapId: string;
  /** Epoch SECONDS of the crawl that wrote this map. */
  builtAt: number;
  repos: {
    id: string;
    head: string;
    /** Index of this repo's node in `nodes` — where its file tree begins. */
    base: number;
    files: number;
    dirs: number;
    builtAt: number;
  }[];
  nodes: UniverseNode[];
  /** Flat `[from, to, weight]` triples over `nodes` indices, one list per relation. */
  edges: {
    tree: [number, number, number][];
    import: [number, number, number][];
    cochange: [number, number, number][];
    endpoint: [number, number, number][];
  };
  /** The HTTP routes the app serves; `n` is the node of the file that declares one. */
  routes: { m: string; p: string; n: number }[];
  /** Logger name -> the node of the file that logs under it. */
  loggers: Record<string, number>;
  /** Table name -> the node of the file that touches it. */
  tables: Record<string, number>;
  /** The non-file nodes, appended after the file nodes and carrying no parent. */
  endpoints: { id: string; k: 'pg' | 'mcp' }[];
  /**
   * Cross-repo edges by SHARED ATTENTION: `w` counts the sessions that read, named or edited files
   * in both repos. It is not an edit edge, and nothing on screen may call it one.
   */
  attention: { a: string; b: string; w: number }[];
  resolve: { id: string; path: string }[];
  /** What a best-effort tap could not answer — a route dump that timed out, a repo it could not read. */
  warnings: string[];
};

/**
 * One row of the estate's live activity: what happened, where, and how much of it since the last
 * frame. Rows are aggregated before they are sent — the raw stream is an edit per keystroke and an
 * execution per log line, and the wire carries neither.
 */
export type UniverseActivityRow = {
  /** Node index into the map; `-1` when nothing resolved. */
  node: number;
  kind: 'edit' | 'exec';
  /** Raw events this row aggregates since the last frame. */
  count: number;
  /** Epoch MILLISECONDS of the newest raw event in this row. */
  at: number;
  /** A systemd unit name, or `'session'`. */
  source: string;
  /** The Claude session id, when `source === 'session'`. */
  session?: string;
};
/**
 * One raw row as a tap pushes it, before the coalescer counts it: the coalescer's `push` input, and
 * therefore what `universe-journal.tap.ts` and `universe-transcript.tap.ts` produce. Named because
 * the one shape crosses three files — the two readers and the throttle between them.
 */
export type UniverseActivityInput = Omit<UniverseActivityRow, 'count'>;

/**
 * The activity digest, broadcast over `/ws`. `at` is epoch MILLISECONDS (`Date.now()`), unlike the
 * epoch-second timestamps on the map.
 *
 * Every frame carries the `mapId` its node indices belong to, so a client holding a different one
 * refetches the map and drops the in-flight rows rather than pointing them at the wrong stars.
 * `dropped` counts rows discarded for volume, so a busy window is visibly lossy instead of quietly
 * incomplete.
 */
export type UniverseActivityEvent = {
  kind: 'universe_activity'; mapId: string; rows: UniverseActivityRow[]; dropped: number; at: number;
};
/**
 * The announcement that a crawl landed: a new map is on disk, and the `mapId` in the frame is the
 * one a client should compare against the map it holds. Sent only when a repo's HEAD moved — a
 * crawl that changed nothing puts nothing on the wire.
 */
export type UniverseMapEvent = { kind: 'universe_map'; mapId: string; builtAt: number; at: number };

/**
 * One uvicorn app living in a registered repo, as `repos.json` declares it.
 *
 * `unit` is the pairing the journal tap needs: a systemd unit's HTTP access lines are routed to the
 * routes of the app served BY that unit, which is how a request to `web-app.service` pulses a star
 * in `backend-repo` — the two apps in that repo listen on two different units.
 */
export type UniverseRegistryApp = {
  name: string;
  /** The ASGI target, e.g. `backend.main:app`. */
  module: string;
  python: string;
  cwd: string;
  unit: string;
};

/**
 * One repo as `repos.json` declares it — the registry, and the only thing "deploying a project to
 * the universe" means (`scripts/universe/registry.py`). Adding a repo is one entry here and nothing
 * written into the repo itself, ever.
 *
 * The crawler WRITES this file, so the reader tolerates it: a hand-edited entry missing a field
 * follows nothing rather than failing, and every list below is normalized to `[]` instead of being
 * trusted. `role` is `sun` for the root project and `galaxy` for every other repo — a label for the
 * map's own use, not a behaviour switch.
 */
export type UniverseRegistryEntry = {
  id: string;
  /** Absolute path to the repo root — the key of the prefix rule `resolve` ships. */
  path: string;
  role: 'sun' | 'galaxy';
  /** systemd units whose journal lines belong to this repo. */
  units: string[];
  /** Repo-relative path of the star a journal line pulses when nothing else about it resolves. */
  entry_file: string;
  apps: UniverseRegistryApp[];
  /** Postgres endpoint names, e.g. `eis` -> node `pg:eis`. */
  pg: string[];
  /** MCP server names, e.g. `archpulse` -> node `mcp:archpulse`. */
  mcp: string[];
};
// ---------------------------

/**
 * Provider-neutral message envelope used in REST responses and realtime channels.
 *
 * Every provider-specific message must be converted into this shape before being
 * emitted outside provider-specific modules.
 */
export type NormalizedMessage = {
  id: string;
  /**
   * The provider's own identifier for the transcript row this message came
   * from, when the provider has stable per-row identity (today: Claude's
   * `uuid`). It is what "edit this message" and "fork from here" address, so it
   * has to survive a reload — never a value this app synthesized.
   */
  transcriptAnchorId?: string;
  sessionId: string;
  timestamp: string;
  provider: LLMProvider;
  kind: MessageKind;
  /**
   * Monotonic per-run sequence number assigned by the chat run registry when a
   * live event is forwarded to the websocket. History messages loaded over
   * REST do not carry it. Clients use it with `chat.subscribe` to replay only
   * the live events they missed across websocket reconnects.
   */
  seq?: number;
  role?: 'user' | 'assistant';
  content?: string;
  /**
   * The model id that produced this assistant turn, when the provider records one
   * per row (today: Claude). A conversation can change model mid-way, so this
   * belongs to the turn and not to the session. Mirrored, with this same comment,
   * on the client's own NormalizedMessage in src/shared/types.ts.
   */
  model?: string;
  /**
   * Set on a user `text` row that came to this chat through Kaylee, the voice companion: the live
   * echo of a brief she sent carries it, and a history read puts it back on the persisted row by
   * matching the row's trimmed text (and a time at or after the send) against the chat's
   * `relayed_sends` records, so the mark survives a reload. The transcript draws it as "Through
   * Kaylee". Absent on every other row. Kept identical, with this same comment, on the
   * NormalizedMessage in server/shared/types.ts and in src/shared/types.ts.
   */
  spokenVia?: 'kaylee';
  /**
   * Optional display-oriented metadata used by providers that need to expose
   * richer transcript artifacts without introducing a brand-new message kind.
   *
   * Current Claude usage:
   * - local slash commands expose parsed command fields
   * - compact summaries are flagged so the UI can treat them differently later
   */
  displayText?: string;
  commandName?: string;
  commandMessage?: string;
  commandArgs?: string;
  isLocalCommand?: boolean;
  isLocalCommandStdout?: boolean;
  isCompactSummary?: boolean;
  images?: unknown;
  /** Non-image files attached to a user turn after provider history normalization. */
  files?: unknown;
  toolName?: string;
  toolInput?: unknown;
  toolId?: string;
  toolResult?: {
    content?: string;
    /** Pictures the tool returned (a Read of an image), drawn by the transcript under the call: an inline data URL on a live frame, the `path` of a stored chat asset in a loaded history. */
    images?: Array<{ data?: string; path?: string }>;
    isError?: boolean;
    toolUseResult?: unknown;
    /** When the result landed — for an agent, when it finished. Absent when the transcript does not say. */
    timestamp?: string;
  };
  isError?: boolean;
  text?: string;
  tokens?: number;
  canInterrupt?: boolean;
  requestId?: string;
  input?: unknown;
  context?: unknown;
  reason?: string;
  newSessionId?: string;
  status?: string;
  summary?: string;
  tokenBudget?: unknown;
  /**
   * What this assistant row's request cost, reduced to the two figures a subagent's row is
   * read by (see `SubagentUsage`). Every row cut from one API message carries the same
   * `usageMessageId`, and a streamed message reaches the transcript as several records whose
   * `outputTokens` grows — so a reader keeps the LAST value per id, never a sum of rows.
   * Absent when the provider reports no usage, or an all-zero one (Claude's synthetic rows).
   */
  usage?: { contextTokens: number; outputTokens: number };
  usageMessageId?: string;
  /**
   * Timeline of everything a subagent did, attached to the `tool_use` that
   * spawned it. Present for Claude `Agent`/`Task` calls and Codex
   * `spawn_agent` calls; absent for every other tool.
   */
  subagentTools?: SubagentActivity[];
  /** Identity and lifecycle of the subagent this `tool_use` spawned. */
  subagent?: SubagentInfo;
  /** Stored memory the reply drew on, when the provider reports it. */
  memoryCitations?: MemoryCitation[];
  /**
   * What a custom compaction did, on the one `compaction` row it leaves in a chat's history and
   * live stream. Present only when `kind` is `compaction`. Mirrored on the client's own
   * NormalizedMessage in src/shared/types.ts.
   */
  compaction?: ChatCompactionMarker;
  toolUseResult?: unknown;
  sequence?: number;
  rowid?: number;
  [key: string]: unknown;
};

/**
 * One stored memory an assistant reply drew on.
 *
 * Codex appends these to a reply that used its memory files, naming the file
 * and line range it read plus a short note on what it took from there. The
 * transcript shows them as a footnote so a memory-derived claim is traceable
 * rather than arriving as an unattributed assertion.
 */
export type MemoryCitation = {
  /** File and line range that was read, e.g. `MEMORY.md:137-142`. */
  source: string;
  /** What the reply took from that range, when the provider states it. */
  note?: string;
};

/**
 * One entry in a subagent's recorded timeline.
 *
 * Providers store a subagent's work in a separate transcript (Claude:
 * `<session>/subagents/agent-<id>.jsonl`; Codex: a sibling rollout keyed by
 * `agent_thread_id`). Both are flattened into this shape so the transcript can
 * replay a subagent's run with the same renderers the main thread uses.
 *
 * `kind` decides which fields matter: `tool` uses the tool fields, `text` and
 * `thinking` use `content`. Consumers must not assume tool fields exist on the
 * text kinds.
 */
export type SubagentActivity = {
  kind: 'tool' | 'text' | 'thinking';
  timestamp?: string;
  /** Tool-call identity; only set when `kind` is `tool`. */
  toolId?: string;
  toolName?: string;
  toolInput?: unknown;
  toolResult?: { content?: string; isError?: boolean } | null;
  /** Message body; only set when `kind` is `text` or `thinking`. */
  content?: string;
};

/**
 * Identity and lifecycle of one spawned subagent, normalized across providers.
 *
 * `status` is `running` until the call that spawned the agent resolves. After
 * that it is whatever the provider reported — Claude's task notification
 * carries one — and `completed` when the provider reported nothing. A failed
 * tool call *inside* the agent is not a failed agent, so it is never inferred
 * from the transcript.
 */
export type SubagentInfo = {
  /** Provider-native agent id — Claude `agentId`, Codex `agent_thread_id`. */
  id: string;
  /** Human-facing label: Claude's agent type, or Codex's assigned nickname. */
  name?: string;
  /** Agent type/preset when the provider records one (Claude `agentType`). */
  type?: string;
  /** One-line task summary shown in the collapsed header. */
  description?: string;
  /** `stopped` is the reader's own Stop, an interrupt or a teardown — not a failure. */
  status: 'running' | 'completed' | 'failed' | 'stopped';
  /** Model the subagent ran on, when the provider records it. */
  model?: string;
  /**
   * How many activities the agent actually recorded. It exceeds
   * `subagentTools.length` when a long run was truncated for transport, which
   * lets the UI say so instead of silently showing a partial timeline.
   */
  activityCount?: number;
  /** What the agent has spent so far, when the provider records usage (today: Claude). */
  usage?: SubagentUsage;
  /**
   * The latest `SendMessage` call that resumed this agent after it had stopped, when one did
   * (today: Claude). Its tool-use id tells the live projection which resume the status already
   * accounts for; a newer one in the stream is still running.
   */
  resume?: { toolUseId: string; at?: string };
};

/**
 * A subagent's token reading, in the two figures that describe a run.
 *
 * `contextTokens` is the agent's context window as of its LATEST request — input, cache
 * creation, cache read and reply of that one request, summed. It is the number Claude Code
 * itself calls the agent's tokens (`totalTokens` on the `Agent` tool's result; equal on every
 * real result measured 2026-09-10), so the two never disagree. It is not a running total
 * across requests: that sum re-bills the same cached prompt every turn and reads ten times
 * the window for a long run.
 *
 * `outputTokens` is everything the agent wrote, summed over its requests — the work it has
 * actually done, which the context figure alone hides behind a large read-in prompt.
 * `requests` counts the API messages behind both figures.
 */
export type SubagentUsage = {
  contextTokens: number;
  outputTokens: number;
  requests: number;
};

/**
 * Output gateway shared by WebSocket and SSE provider runs.
 *
 * Runtime adapters only depend on this structural surface, which keeps them
 * independent from the transport that ultimately delivers normalized events.
 */
export type ProviderRuntimeWriter = {
  send(data: unknown): void;
  setSessionId?(sessionId: string): void;
  userId?: string | number | null;
  isWebSocketWriter?: boolean;
  isSSEStreamWriter?: boolean;
};

export type ProviderPermissionDecision = {
  allow: boolean;
  updatedInput?: unknown;
  message?: string;
  rememberEntry?: unknown;
};

/**
 * A pending approval as the STORE that holds it says it is now — what the phone's tap registry needs
 * to answer a button whose push a process now gone sent (`ProviderRuntimePermissionGateway.recall`):
 * the session the prompt belongs to — `null` when this app knows of none, as for a plan raised with
 * no chat — the tool it stands for and the input its options are read from.
 * Consumed by the dispatcher lane (which produces it), the provider runtime service (which asks every
 * gateway for it) and the ntfy act route (which registers it before spending the tap's token).
 */
export type ProviderRuntimeRecalledPrompt = { sessionId: string | null; toolName: string; input: unknown };

export type ProviderRuntimePermissionGateway = {
  /**
   * Settles the approval a decision belongs to, answering whether this gateway HELD it.
   *
   * `approvalKey` is the name the door that heard the answer gave the approval: an ask's own
   * `promptKey` when the answer came from a phone — a push outlives the process that sent it, so a
   * tap names the ask itself and not a handle some process minted — or whatever a runtime registers
   * its own approvals under for the chat that shows them. The gateways are asked in turn and the
   * FIRST to claim the key settles it (`providerRuntimeService.resolveToolApproval` stops there), so
   * a key a gateway does not hold is answered `false` in silence, and the service speaks once for a
   * key nobody claimed.
   *
   * A gateway whose asks live in a STORE claims every key of its own and settles it from the store
   * (the dispatcher's plan prompts): the process that hears an answer is not always the one that
   * raised the ask, so "this process has not registered it" is not "unknown".
   */
  resolve(approvalKey: string, decision: ProviderPermissionDecision): boolean;
  /**
   * OPTIONAL — only a gateway whose asks live in a store has one. Answers what the prompt named by
   * `approvalKey` is, read from that store now, or `null` when no open ask carries the name. Asked by
   * the phone's act route when a tap names a prompt this process never registered buttons for (it did
   * not send the push, and has not yet raised the prompt); it never throws.
   */
  recall?(approvalKey: string): Promise<ProviderRuntimeRecalledPrompt | null>;
  /**
   * OPTIONAL — ABSENT on a gateway whose asks are pending in NO CHAT: the dispatcher's, whose asks are
   * answered on the plan's card in the Roadmap tab's In flight face and in the Runs widget and on the phone, and are
   * listed for no chat at all. What that gateway's approvals in this session are right now, for the
   * chat that shows them.
   */
  listPending?(sessionId: string): unknown[];
  /**
   * OPTIONAL — the same absence as `listPending`. Every session with an approval waiting right now,
   * whether or not it still has a run.
   *
   * Beside `listPending` rather than derived from it, because the gateway that holds the approvals
   * is the only party that can enumerate them: a prompt outlives the run that raised it (a
   * backgrounded agent's continuation turn, a re-adopted host), so a caller holding a list of runs
   * cannot ask this question session by session. Read by `sessionsService
   * .listAwaitingInputSessionIds` for the sidebar's yellow dot.
   */
  listPendingSessions?(): string[];
};

// ---------------------------
//----------------- CUSTOM COMPACTION: the runtime's seams to a compaction it never imports ------------
// The Claude runtime learns everything about custom compaction through its context
// (`ProviderRuntimeContext.compaction`), the same seam it already uses for every other lookup the
// app answers for it. It imports nothing from the compaction module; that module registers the
// hooks (`providerRuntimeService.useChatCompaction`) and reads a process's activity back
// (`providerRuntimeService.activity`).

/**
 * What one chat's CLI process is doing right now, as the runtime sees it. `live` is whether a
 * process for the chat exists at all; `busy` is whether it must not be replaced yet — a turn
 * pending or in flight, or background work (tasks, watchers, deferred calls) still outstanding —
 * and `why` names which, in a sentence a status line can quote after "waits until"
 * ("a turn is in flight", "a turn is about to start" — a finished background task's follow-up,
 * "2 background tasks are running", "1 background call has not reported"). `why` is null whenever
 * `busy` is false. A chat with no process is
 * `{ live: false, busy: false, why: null }`: nothing to wait for.
 * Produced by the Claude runtime (`claude-compaction-seams.ts`) and the runtime service's
 * not-live default; consumed by the compaction module's guard and its triggers.
 */
export type ChatProcessActivity = { live: boolean; busy: boolean; why: string | null };

/**
 * What the runtime reports to the compaction when a process's `result` lands, after the turn's own
 * `complete` has gone out (so a hook can never delay or break the reply). `contextTokens` is the
 * context of the turn's last MAIN-THREAD request — input plus both caches plus output — and `null`
 * when the turn made none; `contextWindow` is the window of the model that request ran on, read off
 * the result's `modelUsage`, `null` when no entry names that model. `sendOptions` are the turn's own
 * send options without anything one turn carries (`attachments`, `images`, `files`, `transcriptAppend`,
 * `resumeFromScratch`, `resumeAnchorId`, `compactionSeed`, `compactionTrigger`, and `keepalive`, a
 * re-adopted run's descriptor), so a compaction started from a report sends its seed append at the
 * chat's own model, effort, permission mode and tools. A re-adopted run carries none of those until a
 * message joins it, so they are read from the launch profile the host recorded; a host with no record
 * leaves the options bare. `answered` is whether a client turn was waiting on this result (false for a background
 * follow-up turn); `aborted` whether the turn was a Stop's; `seed` whether it was a compaction's
 * own seed append. `activity` is the process's activity at that moment.
 * Produced by the Claude runtime's loop; consumed by the compaction module's triggers. A report the
 * runtime hands over for a turn it did not see end (`ChatCompactionHooks.turnRestored`) is read off the
 * host's journal by the same extractor: `answered`, `aborted` and `seed` are false there, and
 * `activity` is the adopted process's as it stands.
 */
export type ChatTurnReport = {
  appSessionId: string;
  userId: string | number | null;
  contextTokens: number | null;
  contextWindow: number | null;
  sendOptions: AnyRecord;
  answered: boolean;
  aborted: boolean;
  seed: boolean;
  activity: ChatProcessActivity;
};

/**
 * The four questions a runtime asks of a custom compaction, answered by whoever registered them
 * (`providerRuntimeService.useChatCompaction`; the default answers `takesOver` false and does
 * nothing for the other three). `takesOver` is asked each time a message resolves launch options — twice for a message that replaces the process, once to plan the respawn and once to launch:
 * `appSessionId` is null for a run with no chat behind it (the git and agent one-shots); a chat is
 * taken over wherever its CLI runs, on this machine or on a co-located Cerberus node. `turnEnded`, `turnRestored` and
 * `activityChanged` are fire-and-forget notifications; the runtime wraps every call, so a hook that
 * throws is logged and the turn goes on. `turnRestored` is `turnEnded` for a turn the server did not
 * see end: a server that adopts a live host whose last turn was complete reads that turn's end off the
 * host's journal and hands it over, with the moment (`endedAt`, epoch ms) it ended and how many times
 * the idle check has already started a compaction for it (`idleTries`, from the host's meta, 0 for
 * none), so the idle deadline the restart dropped can be armed again within its bound. A host on a node is
 * reported too: its warden lists the turn its journal records.
 * Consumed by the Claude runtime through `ProviderRuntimeContext.compaction`.
 */
export type ChatCompactionHooks = {
  takesOver(input: { appSessionId: string | null }): Promise<boolean>;
  turnEnded(report: ChatTurnReport): void;
  turnRestored(report: ChatTurnReport, endedAt: number, idleTries: number): void;
  activityChanged(appSessionId: string, activity: ChatProcessActivity): void;
};

/**
 * The run registry's one hook for a turn the CLI begins on its own: a finished background task waking it, or a steer that
 * missed its turn running as the next. `openUnaskedTurn` opens that turn's run, as `dispatchRun` opens a message's, and
 * answers the run's writer, which the runtime writes the turn to and ends with its `complete`; null when the session
 * already has a running run (a message raced the wake-up), which stays the chat's one run. Registered at boot by
 * `server/index.ts` (`providerRuntimeService.useChatTurns`); the default opens nothing.
 * Consumed by the Claude runtime through `ProviderRuntimeContext.turns`.
 */
export type ChatTurnHooks = {
  openUnaskedTurn(input: { appSessionId: string; provider: LLMProvider; userId: string | number | null }): ProviderRuntimeWriter | null;
};

/**
 * The idle compaction check a chat's session host remembers for the chat's last turn end: `at` is when the
 * check last STARTED a compaction (epoch ms) and `tries` how many starts that turn end has had, a failed or
 * refused one counting as the limit. The compaction module writes it through the host's own `note` (the
 * runtime's `markIdleCheck`) and a restart reads it back out of the host's meta, so a turn end's idle check
 * is bounded across restarts instead of repeating at every boot. The host's meta is the one record of it. It describes only
 * the turn end it followed: a record older than the host's last `result` belongs to an earlier turn end and counts for nothing.
 * Produced by the compaction module through the Claude runtime; carried by the host meta, `LiveHost`,
 * `KeepaliveReattach` and `TurnBits`, and read by the compaction module's restore (`planIdleRestore`).
 */
export type IdleCheck = { at: number; tries: number };

// ---------------------------
//----------------- PROVIDER RUNTIME CONTEXT ------------
/**
 * Provider-scoped application capabilities supplied to a runtime for one run.
 *
 * Keeping these lookups outside concrete SDK/CLI adapters prevents the
 * adapters from importing services that resolve back through providerRegistry.
 */
export type ProviderRuntimeContext = {
  resolveProviderSessionId(sessionId: string | null | undefined): string | null;
  resolveResumeModel(
    sessionId: string | undefined,
    requestedModel?: string | null,
  ): Promise<string | undefined>;
  getProviderModels(): Promise<ProviderModelsDefinition>;
  normalizeMessage(raw: unknown, sessionId: string | null): NormalizedMessage[];
  isProviderInstalled(): Promise<boolean>;
  /** Custom compaction's three hooks; always present, and inert until something registers them. */
  compaction: ChatCompactionHooks;
  /** Tool sets' one hook; always present, and inert until the toolsets module registers it. */
  toolsets: ChatToolsetHooks;
  /** Code Mode's two hooks (`launchFor`, `serversChanged`); always present, and inert until the code-mode module registers them. */
  codeMode: ChatCodeModeHooks;
  /** Lean context's two hooks (`launchFor`, `ready`); always present, and inert until the lean-context module registers them. */
  lean: ChatLeanHooks;
  /** The run registry's hook for a turn the CLI begins on its own; always present, and opens nothing until `server/index.ts` registers it. */
  turns: ChatTurnHooks;
};

export type ProviderRunFunction = (
  command: string,
  options: AnyRecord,
  writer: ProviderRuntimeWriter,
) => Promise<unknown>;

/**
 * Shared options used to fetch historical provider messages.
 *
 * Consumers should pass provider-specific lookup hints (`projectPath`) only
 * when the selected provider requires them.
 *
 * `providerSessionId` is the provider-native session id from the sessions
 * index (transcript file name / provider database key). Provider adapters
 * must use it — never the app-facing session id they were called with — when
 * matching transcript rows on disk, because app-created sessions use an
 * app-allocated id that the provider has never seen.
 */
export type FetchHistoryOptions = {
  projectPath?: string;
  limit?: number | null;
  offset?: number;
  providerSessionId?: string;
};

/**
 * Standardized response payload returned from provider history readers.
 *
 * Use this as the contract for APIs that return paginated conversation history.
 */
export type FetchHistoryResult = {
  messages: NormalizedMessage[];
  total: number;
  hasMore: boolean;
  offset: number;
  limit: number | null;
  tokenUsage?: unknown;
  /**
   * The conversation's running and recently finished agents, from the WHOLE history whatever
   * page was asked for — compact container rows for the pinned strip
   * (`collectSessionAgents`). Only on a latest page (offset 0).
   */
  agents?: NormalizedMessage[];
  /**
   * The launcher souls this conversation STARTED, from the WHOLE history whatever page was asked
   * for (`collectSessionSoulLaunches`), as launch ids the pinned strip joins against the
   * dispatch-souls lane. Only on a latest page (offset 0). An empty list is a real answer — this
   * history started no soul — and never a missing one.
   */
  soulLaunches?: string[];
};

// ---------------------------
//----------------- PROVIDER SKILL TYPES ------------
/**
 * Scope where a provider skill definition was discovered.
 *
 * Provider skill adapters should use this to describe the origin of each
 * skill markdown file without leaking provider-specific folder names into route
 * contracts. `repo` is used for Codex repository lookup locations, while
 * `project` is used for providers that treat workspace-local skills as project
 * scoped.
 */
export type ProviderSkillScope = 'user' | 'project' | 'plugin' | 'repo' | 'admin' | 'system';

/**
 * Shared input accepted by provider skill listing operations.
 *
 * Routes pass `workspacePath` when a caller wants project/repository skills for
 * a specific folder. Providers should fall back to the backend process cwd when
 * this option is omitted.
 */
export type ProviderSkillListOptions = {
  workspacePath?: string;
};

/**
 * One supporting file bundled with an uploaded provider skill.
 *
 * `relativePath` is resolved below the installed skill directory and must never
 * be absolute or contain traversal segments. Text files may use `utf8`; binary
 * scripts and assets should use `base64` so JSON transport does not corrupt
 * their bytes.
 */
export type ProviderSkillCreateFile = {
  relativePath: string;
  content: string;
  encoding: 'utf8' | 'base64';
};

/**
 * One skill markdown payload submitted for provider-managed installation.
 *
 * `content` is the raw markdown body that will be written to `SKILL.md`.
 * `directoryName` lets callers control the target folder name explicitly when
 * they want stable filesystem paths that differ from the markdown front matter
 * `name` field. `fileName` is optional upload metadata used only as a final
 * fallback when no directory name or front matter name is present. `files`
 * carries scripts, references, and other files from a complete skill folder.
 */
export type ProviderSkillCreateEntry = {
  content: string;
  directoryName?: string;
  fileName?: string;
  files?: ProviderSkillCreateFile[];
};

/**
 * Shared input accepted by provider skill creation operations.
 *
 * The service layer batches multiple skill definitions in one request. Each
 * entry can contain only markdown or a complete skill folder.
 */
export type ProviderSkillCreateInput = {
  entries: ProviderSkillCreateEntry[];
};

export type ProviderSkillRemoveInput = {
  directoryName: string;
};

/**
 * Normalized skill record returned by provider skill adapters.
 *
 * The `command` value is the exact invocation text the selected provider expects
 * for this skill. Claude plugin skills use a namespaced command such as
 * `/plugin-name:skill-name`, while Codex skills use the `$skill-name` form.
 * `sourcePath` points to the skill markdown file that produced the record so
 * callers can distinguish duplicate skill names across scopes.
 */
export type ProviderSkill = {
  provider: LLMProvider;
  name: string;
  description: string;
  command: string;
  scope: ProviderSkillScope;
  sourcePath: string;
  pluginName?: string;
  pluginId?: string;
};

/**
 * Internal source descriptor consumed by shared provider skill discovery logic.
 *
 * Concrete provider adapters build these records from their native lookup rules.
 * The shared skills provider then scans `rootDir` for child skill markdown files
 * and uses `commandForSkill` or `commandPrefix` to produce the provider-specific
 * invocation command. Set `recursive` only when a provider stores skills under
 * arbitrary nested folders below the source root.
 */
export type ProviderSkillSource = {
  scope: ProviderSkillScope;
  rootDir: string;
  recursive?: boolean;
  commandPrefix?: '/' | '$';
  commandForSkill?: (skillName: string) => string;
  pluginName?: string;
  pluginId?: string;
};

// ---------------------------
//----------------- SHARED ERROR TYPES ------------
/**
 * Optional metadata used when constructing application-level errors.
 *
 * `statusCode` should reflect the HTTP response status, while `code` identifies
 * the stable machine-readable error category.
 */
export type AppErrorOptions = {
  code?: string;
  statusCode?: number;
  details?: unknown;
};

// ---------------------------
//----------------- MCP TYPES ------------
/**
 * Scope where an MCP server definition is stored and resolved.
 *
 * `user` is global for a user account, `local` is provider-local, and `project`
 * is tied to a specific project path.
 */
export type McpScope = 'user' | 'local' | 'project';

/**
 * Transport protocol used by an MCP server definition.
 */
export type McpTransport = 'stdio' | 'http' | 'sse';

/**
 * Normalized MCP server model exposed to frontend and route handlers.
 *
 * Provider adapters should map provider-native config to this structure before
 * returning results.
 */
export type ProviderMcpServer = {
  provider: LLMProvider;
  name: string;
  scope: McpScope;
  transport: McpTransport;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  cwd?: string;
  url?: string;
  headers?: Record<string, string>;
  envVars?: string[];
  bearerTokenEnvVar?: string;
  envHttpHeaders?: Record<string, string>;
};

/**
 * Payload for create/update MCP server operations.
 *
 * Routes and services should accept this type, validate it, and then persist it
 * through provider-specific MCP repositories.
 */
export type UpsertProviderMcpServerInput = {
  name: string;
  scope?: McpScope;
  transport: McpTransport;
  workspacePath?: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  cwd?: string;
  url?: string;
  headers?: Record<string, string>;
  envVars?: string[];
  bearerTokenEnvVar?: string;
  envHttpHeaders?: Record<string, string>;
};

// ---------------------------
//----------------- PROVIDER AUTH TYPES ------------
/**
 * Authentication status result returned by provider health checks.
 *
 * This shape is consumed by settings/status endpoints to report installation and
 * credential state for each provider.
 */
export type ProviderAuthStatus = {
  installed: boolean;
  provider: LLMProvider;
  authenticated: boolean;
  email: string | null;
  method: string | null;
  error?: string;
};

// ---------------------------
//----------------- SHARED DATABASE CREDENTIAL TYPES ------------
/**
 * Safe credential view returned by credential listing APIs.
 *
 * This intentionally excludes the raw credential secret while still exposing
 * metadata needed for UI rendering and management operations.
 */
export type CredentialPublicRow = {
  id: number;
  credential_name: string;
  credential_type: string;
  description: string | null;
  created_at: string;
  is_active: number;
};

/**
 * Result returned after creating a credential record.
 *
 * Use this return shape when callers need the created id and display metadata,
 * but must never receive the stored secret value.
 */
export type CreateCredentialResult = {
  id: number | bigint;
  credentialName: string;
  credentialType: string;
};

// ---------------------------
//----------------- PROJECT PERSISTENCE TYPES ------------
/**
 * Canonical project row shape returned by the projects repository.
 *
 * Use this type whenever backend services need to pass around one database
 * project record without leaking raw SQL row typing across modules.
 */
export type ProjectRepositoryRow = {
  project_id: string;
  project_path: string;
  custom_project_name: string | null;
  isStarred: number;
  isArchived: number;
};

/**
 * Result category returned by `projectsDb.createProjectPath`.
 *
 * `created` means a fresh row was inserted, `reactivated_archived` means an
 * existing archived path was accepted and updated, and `active_conflict` means
 * an already-active path blocked project creation.
 */
export type CreateProjectPathOutcome =
  | 'created'
  | 'reactivated_archived'
  | 'active_conflict';

/**
 * Structured result returned by project-path upsert operations.
 *
 * Services should use this result to decide whether a request succeeded,
 * should return a conflict, or needs follow-up retrieval of row metadata.
 */
export type CreateProjectPathResult = {
  outcome: CreateProjectPathOutcome;
  project: ProjectRepositoryRow | null;
};

/**
 * Validation result for user-supplied workspace/project paths.
 *
 * `resolvedPath` is present only when validation succeeds. `error` is present
 * only when validation fails and is suitable for user-facing diagnostics.
 */
export type WorkspacePathValidationResult = {
  valid: boolean;
  resolvedPath?: string;
  error?: string;
};

// ---------------------------
//----------------- GIT WORKTREE MANAGEMENT ------------
/**
 * Captured output of one completed `git` invocation.
 *
 * Returned by `GitCommandRunner` implementations so worktree services can read
 * both streams without caring about process plumbing.
 */
export type GitCommandResult = {
  stdout: string;
  stderr: string;
};

/**
 * Executes `git <args>` inside `cwd` and resolves with the captured output.
 *
 * All worktree services receive their git access through this contract so
 * tests can inject a fake runner instead of spawning real processes. The
 * promise must reject (with `stderr` attached when available) on a non-zero
 * exit code.
 */
export type GitCommandRunner = (args: string[], cwd: string) => Promise<GitCommandResult>;

/**
 * One entry parsed from `git worktree list --porcelain`.
 *
 * This is the raw repository-level view (path/HEAD/branch/flags) before any
 * enrichment with project links or ahead/behind counts. `branch` is null for
 * detached-HEAD worktrees.
 */
export type WorktreePorcelainEntry = {
  path: string;
  headSha: string | null;
  branch: string | null;
  isDetached: boolean;
  isLocked: boolean;
  isPrunable: boolean;
};

/**
 * Fully enriched worktree row served to the UI.
 *
 * Extends the porcelain entry with everything the Worktrees panel renders:
 * dirty-file count, ahead/behind relative to the base branch (the branch
 * checked out in the main worktree), last-commit metadata, and the CloudCLI
 * project row linked to the worktree directory (if one was registered).
 */
export type WorktreeDescriptor = {
  path: string;
  branch: string | null;
  headSha: string | null;
  isMain: boolean;
  isCurrent: boolean;
  isLocked: boolean;
  isDetached: boolean;
  /** True when git flags the worktree prunable or its folder is gone; status and log are skipped for it. */
  isPrunable: boolean;
  changedFileCount: number;
  ahead: number;
  behind: number;
  lastCommitSubject: string | null;
  lastCommitDate: string | null;
  linkedProjectId: string | null;
  linkedProjectArchived: boolean;
};

/**
 * Response payload of `GET /api/worktrees`.
 *
 * `baseBranch` is the branch checked out in the main worktree — the merge
 * target offered by the UI. `worktrees` always lists the main worktree first.
 */
export type WorktreeListResult = {
  repositoryRoot: string;
  baseBranch: string | null;
  worktrees: WorktreeDescriptor[];
};

// ---------------------------
//----------------- WORKTREE SERVICE INPUTS AND RESULTS ------------
/**
 * Input accepted by the worktree-listing workflow.
 *
 * `projectPath` may point at the main checkout or any linked worktree. The
 * service uses Git to resolve the complete repository-level worktree list.
 */
export type ListWorktreesInput = {
  projectPath: string;
};

/**
 * Input accepted when creating a linked Git worktree.
 *
 * `branch` is checked out when it already exists, otherwise it is created from
 * `baseBranch`. When `baseBranch` is omitted, the main worktree branch is used.
 */
export type CreateWorktreeInput = {
  projectPath: string;
  branch: string;
  baseBranch?: string | null;
};

/**
 * Result of successfully creating a linked Git worktree.
 *
 * `createdBranch` distinguishes a new branch from an existing branch checkout,
 * allowing API clients to accurately describe what Git changed.
 */
export type CreateWorktreeResult = {
  worktreePath: string;
  branch: string;
  createdBranch: boolean;
};

/**
 * Result of atomically creating and registering a worktree for project use.
 *
 * The Worktrees application service compensates the Git creation if project
 * registration fails, so routes only receive this shape after both steps pass.
 */
export type CreateAndOpenWorktreeResult = CreateWorktreeResult & {
  project: WorktreeProjectView;
};

/**
 * Input accepted when registering an existing worktree as a CloudCLI project.
 *
 * The service verifies that `worktreePath` belongs to the repository containing
 * `projectPath` before it creates or restores any project record.
 */
export type OpenWorktreeInput = {
  projectPath: string;
  worktreePath: string;
};

/**
 * Project view returned after a worktree is opened in CloudCLI.
 *
 * This deliberately mirrors the project-selection payload used by the Projects
 * module so the frontend can switch to the worktree without another lookup.
 */
export type WorktreeProjectView = {
  projectId: string;
  path: string;
  fullPath: string;
  displayName: string;
  isStarred: boolean;
  sessions: [];
  sessionMeta: { hasMore: false; total: 0 };
};

/**
 * Input accepted when removing a linked Git worktree.
 *
 * `force` permits removal with local changes. `deleteBranch` requests
 * best-effort branch cleanup after the worktree directory is removed.
 */
export type RemoveWorktreeInput = {
  projectPath: string;
  worktreePath: string;
  force?: boolean;
  deleteBranch?: boolean;
};

/**
 * Result of removing a linked Git worktree.
 *
 * `archivalError` reports best-effort project archival failure after Git has
 * already removed the worktree, allowing callers to represent partial success.
 */
export type RemoveWorktreeResult = {
  removedPath: string;
  branch: string | null;
  branchDeleted: boolean;
  archivedProjectId: string | null;
  archivalError: string | null;
};

/**
 * Input accepted when merging a linked worktree into the main worktree branch.
 *
 * The service verifies both worktrees are clean, supports squash and regular
 * merges, and may remove the source worktree after a successful merge.
 */
export type MergeWorktreeInput = {
  projectPath: string;
  worktreePath: string;
  squash?: boolean;
  message?: string | null;
  removeAfterMerge?: boolean;
};

/**
 * Result of a completed worktree merge.
 *
 * `removedWorktree` is populated only when post-merge removal succeeds.
 * `cleanupError` reports failed optional removal without misrepresenting the
 * already-completed merge as a failure.
 */
export type MergeWorktreeResult = {
  mergedBranch: string;
  targetBranch: string;
  squash: boolean;
  removedWorktree: RemoveWorktreeResult | null;
  cleanupError: string | null;
};

// ---------------------------
//----------------- WORKTREE MODULE DEPENDENCY CONTRACTS ------------
/**
 * Filesystem capability required by the Worktrees module.
 *
 * Production wiring checks the real filesystem; unit tests provide a small
 * deterministic fake so worktree creation never touches developer directories.
 */
export type WorktreeFileSystem = {
  pathExists(candidatePath: string): Promise<boolean>;
};

/**
 * Project-management boundary consumed by Worktrees workflows.
 *
 * The Worktrees module uses this contract instead of importing Database or
 * Projects internals. Production adapters delegate through those modules'
 * `index.ts` barrels, while unit tests supply in-memory functions.
 */
export type WorktreeProjectGateway = {
  getProjectPathById(projectId: string): string | null;
  getProjectByPath(projectPath: string): ProjectRepositoryRow | null;
  createProject(input: {
    projectPath: string;
    customName: string;
  }): Promise<{
    outcome: 'created' | 'reactivated_archived';
    project: { projectId: string };
  }>;
  restoreProject(projectId: string): void | Promise<void>;
  archiveProject(projectId: string): void | Promise<void>;
};

/**
 * Complete application-service surface used by the Worktrees HTTP router.
 *
 * Routes parse transport values and call these functions; they do not import
 * repositories, filesystem adapters, Git runners, or individual service files.
 */
export type WorktreeServices = {
  resolveProjectPath(projectId: string): string;
  list(input: ListWorktreesInput): Promise<WorktreeListResult>;
  create(input: CreateWorktreeInput): Promise<CreateWorktreeResult>;
  createAndOpen(input: CreateWorktreeInput): Promise<CreateAndOpenWorktreeResult>;
  open(input: OpenWorktreeInput): Promise<WorktreeProjectView>;
  merge(input: MergeWorktreeInput): Promise<MergeWorktreeResult>;
  remove(input: RemoveWorktreeInput): Promise<RemoveWorktreeResult>;
};

// ---------------------------
//----------------- FILE TREE MODULE CONTRACTS ------------
/**
 * One filesystem item returned by the File Tree API.
 *
 * The service populates metadata without following symlinks and recursively
 * attaches `children` only while the requested depth permits traversal. The
 * frontend uses the absolute `path` as the stable identifier for editor and
 * file-operation requests.
 */
export type FileTreeNode = {
  name: string;
  path: string;
  type: 'file' | 'directory';
  size: number;
  modified: string | null;
  permissions: string;
  permissionsRwx: string;
  isSymlink?: boolean;
  children?: FileTreeNode[];
};

/**
 * One row of a directory listing as the file manager renders it.
 *
 * NOT `FileTreeDirectoryEntry` below — that is the `Dirent` adapter used while
 * walking the filesystem. This is the API shape the browser receives.
 *
 * `kind` is the entry's OWN kind, read without following symlinks: a link to a
 * directory reports `file`, so nothing outside the project can present itself
 * here as a folder to descend into.
 *
 * `bytes` and `mtime` are `null` — never `0`, never an invented timestamp —
 * when the per-entry `lstat` fails (a permission wall, or a name that vanished
 * between the directory read and the stat). The client renders that as "—".
 */
export type DirectoryEntry = {
  name: string;
  kind: 'file' | 'dir';
  bytes: number | null;
  mtime: string | null;
};

/**
 * One directory the file manager is showing, and everything in it.
 *
 * `path` is the RESOLVED ABSOLUTE directory, matching every other File Tree
 * response (`FileTreeNode.path`, the read/save/upload results); the client
 * relativizes it against the project path it already holds. Entries arrive
 * sorted directories-first and then by name, so the browser never re-sorts.
 */
export type DirectoryListing = {
  path: string;
  entries: DirectoryEntry[];
};

/**
 * What the preview pane can show for one file.
 *
 * The three arms are a closed set and the client switches on `kind`:
 * - `text`  — `lines.length` lines, already split, beginning at `startLine` and
 *   NOT necessarily at the top of the file. `totalLines` is `null` when the READ
 *   did not walk the whole file — not merely when the file is large, because a
 *   window near the end of a big one walks to EOF anyway and its count is real —
 *   so a client can never render an invented line count, and can trust the one it
 *   is given to decide whether a line exists at all; `truncated` says truthfully
 *   whether the file holds more than the window returned — lines skipped BEFORE
 *   it count, so a window opened mid-file is truncated even when it runs to the
 *   last line.
 * - `image` — no pixels are read here. The browser loads the file through the
 *   existing content stream and measures it with `naturalWidth`/`naturalHeight`.
 * - `none`  — a binary this app will not guess at. Download is the only action.
 *
 * `bytes`/`mtime` are `null` only when the file's `stat` gave nothing.
 */
export type FilePreview =
  | {
      kind: 'text';
      lines: string[];
      /**
       * The line number `lines[0]` carries — 1 for a window opened at the top. When `lines`
       * is empty this is still the window that was ASKED for, and the file ends before it.
       */
      startLine: number;
      totalLines: number | null;
      truncated: boolean;
      bytes: number | null;
      mtime: string | null;
      language: string | null;
    }
  | { kind: 'image'; mime: string; bytes: number | null; mtime: string | null }
  | { kind: 'none'; bytes: number | null; mtime: string | null };

//----------------- FILE EDITING ------------
/** One window of a text file read for editing: whole lines, never clipped. */
export type FileEditWindow = {
  path: string;              // project-relative, as asked
  rev: string;               // opaque revision token (I3) of the file the lines were read from
  startLine: number;         // 1-based number of lines[0]; echoes the clamped `start`
  lines: string[];           // each line without its terminator and without one trailing '\r'
  eof: boolean;              // true when this read reached the file's last line
  totalLines: number | null; // the file's line count when known (eof reached, or known to the line index for this rev), else null
  eol: '\n' | '\r\n';        // the file's FIRST line terminator; '\n' when the file has none
};

/** One contiguous line-range replacement against revision `baseRev`. */
export type FileLinePatch = {
  path: string;
  baseRev: string;
  startLine: number;   // 1-based first ORIGINAL line replaced; totalLines + 1 appends
  deleteCount: number; // original lines removed from startLine, >= 0
  lines: string[];     // replacement lines; none contains '\n' or '\r'
};

/** What a successful patch left on disk. */
export type FilePatchResult = { path: string; rev: string; totalLines: number };

/**
 * Raw lines the line index read: bytes of each line without its '\n' (a trailing '\r' is kept; the
 * service strips it). Server-only, because the index, the patch and the edit service all speak it.
 */
export type FileLineRead = {
  lines: Buffer[];
  startLine: number;
  eof: boolean;
  totalLines: number | null;
  tooLongLine: number | null; // the first line in the window over maxLineBytes; reading stopped there
  eol: '\n' | '\r\n' | null;  // the file's first terminator when the index knows it for this rev, else the first this read crossed; null when the file has none
};

/** The whole-file facts a patch needs, from one full scan per revision. */
export type FileLineShape = { size: number; totalLines: number; endsWithNewline: boolean; eol: '\n' | '\r\n' };

/**
 * THE line model of the edit path (`file-line-index.ts`).
 *
 * One model, shared by every reader and writer of a file's lines, so a line the editor sees is the
 * line the preview shows and the line a patch replaces. It works in BYTES: `0x0A` is the only
 * separator it knows, and it never decodes text or holds a line it was not asked for.
 */
export type FileLineIndex = {
  readWindow(realPath: string, rev: string, start: number, maxLines: number, maxBytes: number, maxLineBytes: number): Promise<FileLineRead>;
  lineOffset(realPath: string, rev: string, line: number): Promise<number | null>; // byte offset where `line` starts; totalLines + 1 → size; beyond → null
  fileShape(realPath: string, rev: string): Promise<FileLineShape>;
};

/** The edit service `file-tree.module.ts` builds and `file-tree-edit.routes.ts` calls. */
export type FileTreeEditService = {
  readEditWindow(projectId: string, filePath: string, start: number, lines: number): Promise<FileEditWindow>;
  patchTextFile(projectId: string, patch: FileLinePatch): Promise<FilePatchResult>;
};

/**
 * One file as it was actually stored by an upload.
 *
 * `name` and `path` are the SAVED name and location, which is not always what
 * the browser sent: an upload never overwrites, so a taken name becomes
 * `report (1).pdf` and `renamedFrom` carries the original. `renamedFrom` is
 * absent — not empty, not equal to `name` — when nothing was renamed, so its
 * presence alone is the client's signal to say so.
 */
export type UploadedFileRecord = {
  name: string;
  path: string;
  size: number;
  mimeType: string;
  renamedFrom?: string;
};

/**
 * Minimal directory-entry shape required during File Tree traversal.
 *
 * Production adapts Node `Dirent` objects to this structural contract. Tests
 * provide small handwritten entries and therefore never read real directories.
 */
export type FileTreeDirectoryEntry = {
  name: string;
  isDirectory(): boolean;
};

/**
 * Minimal file-stat shape used for tree metadata and delete decisions.
 *
 * The numeric mode is converted to octal and rwx strings for the UI. `lstat`
 * supplies symlink state while `stat` is used when deciding file versus folder
 * deletion behavior.
 */
export type FileTreeStats = {
  size: number;
  mtime: Date;
  mode: number;
  isDirectory(): boolean;
  isSymbolicLink(): boolean;
  // Optional so that a stat shape written before this member still satisfies the contract.
  // Production always supplies it (these are Node `fs.Stats`), so a caller ruling out a
  // FIFO, socket, or device node tests for a definite `false` and treats a missing
  // implementation as "not known" rather than as "not a regular file".
  isFile?(): boolean;
};

/**
 * Complete filesystem capability injected into File Tree services.
 *
 * The production composition root delegates these operations to Node's fs
 * APIs. Unit tests provide deterministic path-keyed fakes so service tests
 * cannot inspect, write, rename, or delete developer files.
 */
export type FileTreeFileSystem = {
  access(candidatePath: string): Promise<void>;
  stat(candidatePath: string): Promise<FileTreeStats>;
  lstat(candidatePath: string): Promise<FileTreeStats>;
  // Streamed rather than returned as an array so a directory with millions of
  // children is abandoned at the entry limit instead of being materialized.
  openDirectory(directoryPath: string): AsyncIterable<FileTreeDirectoryEntry>;
  realpath(candidatePath: string): Promise<string>;
  readTextFile(filePath: string): Promise<string>;
  writeTextFile(filePath: string, content: string): Promise<void>;
  makeDirectory(directoryPath: string, recursive: boolean): Promise<void>;
  rename(oldPath: string, newPath: string): Promise<void>;
  removeDirectory(directoryPath: string): Promise<void>;
  unlink(filePath: string): Promise<void>;
  // `exclusive` maps to `COPYFILE_EXCL`: the copy fails with `EEXIST` instead of
  // overwriting. Uploads pass it, which is the only thing that makes the "pick a
  // free name" check hold when two of them race for the same free name.
  copyFile(sourcePath: string, destinationPath: string, exclusive?: boolean): Promise<void>;
  /** `end` is inclusive, as in `fs.createReadStream`: `{ end: size - 1 }` reads exactly `size` bytes. */
  createReadStream(filePath: string, range?: { start?: number; end?: number }): Readable;
  /** `stat` with bigint fields, so the revision token carries nanosecond mtime. */
  statExact(candidatePath: string): Promise<BigIntStats>;
  /** Creates the file with flag 'wx' and `mode`; fails with EEXIST instead of opening an existing one. */
  openExclusive(filePath: string, mode: number): Promise<FileHandle>;
};

/**
 * Project lookup boundary consumed by File Tree workflows.
 *
 * File Tree services resolve DB-assigned project ids through this contract and
 * never import the Database module or its repositories directly.
 */
export type FileTreeProjectGateway = {
  getProjectPathById(projectId: string): string | null | Promise<string | null>;
};

/**
 * Workspace validation boundary used by filesystem browsing and folder creation.
 *
 * The injected validator enforces the configured workspace root and resolves
 * symlinks before the File Tree service exposes or mutates paths.
 */
export type FileTreeWorkspaceGateway = {
  rootPath: string;
  validatePath(candidatePath: string): Promise<WorkspacePathValidationResult>;
};

/**
 * Uploaded-file record passed from the Multer transport adapter into the File
 * Tree service.
 *
 * Transport-specific field names are normalized so upload workflows do not
 * depend on Express or Multer types.
 */
export type FileTreeUploadedFile = {
  originalName: string;
  temporaryPath: string;
  size: number;
  mimeType: string;
};

/**
 * Logger boundary for expected File Tree diagnostics.
 *
 * Production delegates to the server console. Unit tests use no-op or captured
 * loggers and never patch the global console singleton.
 */
export type FileTreeLogger = {
  error(message: string, error?: unknown): void;
};

/**
 * Required production dependencies for the File Tree application service.
 *
 * Filesystem, project lookup, workspace policy, MIME detection, concurrency,
 * and logging are all explicit so service construction has no hidden process,
 * repository, or machine-wide defaults.
 */
export type FileTreeServiceDependencies = {
  fileSystem: FileTreeFileSystem;
  projects: FileTreeProjectGateway;
  workspace: FileTreeWorkspaceGateway;
  resolveMimeType(filePath: string): string;
  fileSystemConcurrency: number;
  logger: FileTreeLogger;
};

/**
 * Complete File Tree application-service surface consumed by HTTP routes.
 *
 * Routes parse transport inputs and call these methods; they never resolve
 * project repositories, validate filesystem ownership, or perform filesystem
 * mutations themselves.
 */
export type FileTreeServices = {
  browseWorkspace(inputPath: string | null): Promise<{
    path: string;
    /** The resolved workspace root: the top folder a browse may show, so a client offers no way up from it. */
    root: string;
    suggestions: Array<{ path: string; name: string; type: 'directory' }>;
  }>;
  createWorkspaceFolder(folderPath: string): Promise<{ success: true; path: string }>;
  readTextFile(projectId: string, filePath: string): Promise<{ content: string; path: string }>;
  openFile(projectId: string, filePath: string): Promise<{ contentType: string; size: number; stream: Readable }>;
  listProjectFiles(
    projectId: string,
    options?: { respectGitignore: boolean },
  ): Promise<FileTreeNode[]>;
  createEntry(input: {
    projectId: string;
    parentPath: string;
    type: 'file' | 'directory';
    name: string;
  }): Promise<{ success: true; path: string; name: string; type: 'file' | 'directory'; message: string }>;
  renameEntry(input: { projectId: string; oldPath: string; newName: string }): Promise<{
    success: true;
    oldPath: string;
    newPath: string;
    newName: string;
    message: string;
  }>;
  deleteEntry(input: { projectId: string; targetPath: string }): Promise<{
    success: true;
    path: string;
    type: 'file' | 'directory';
    message: string;
  }>;
  storeUploadedFiles(input: {
    projectId: string;
    targetPath: string;
    relativePaths: string[];
    requestedFileCount: number;
    files: FileTreeUploadedFile[];
  }): Promise<{
    success: true;
    files: UploadedFileRecord[];
    uploadedCount: number;
    requestedFileCount: number;
    targetPath: string;
    message: string;
  }>;
};

/**
 * Required production dependencies for the File Tree listing service.
 *
 * The project-root resolver is supplied by the composition root rather than the
 * project gateway itself, so this service never decides what an unknown project
 * id means; it receives a root or the resolver's own error.
 */
export type FileTreeListingServiceDependencies = {
  resolveProjectRoot(projectId: string): Promise<string>;
  resolveMimeType(filePath: string): string;
  fileSystem: FileTreeFileSystem;
};

/**
 * Directory-listing and file-preview surface consumed by the File Tree routes.
 *
 * Separate from `FileTreeServices` because these two read-only workflows share
 * no state with browsing, editing, or uploads — the routes call whichever
 * service owns the request.
 *
 * `maxLines` and `startLine` are already clamped by the route; the service treats them as
 * trusted positive counts. `startLine` opens the text window somewhere other than line 1, so
 * a file reference carrying `:line` can be shown at that line.
 */
export type FileTreeListingServices = {
  listDirectory(projectId: string, directoryPath: string): Promise<DirectoryListing>;
  previewFile(projectId: string, filePath: string, maxLines: number, startLine?: number): Promise<FilePreview>;
};

// ---------------------------
//----------------- VOICE MODULE CONTRACTS ------------
/**
 * Per-request voice settings parsed from authenticated HTTP headers.
 *
 * The Voice routes create this value from the optional `x-voice-*` headers and
 * pass it to the Voice service's speech call (read-aloud on the `openai` provider). Empty values
 * mean "use the server-configured default"; the backend base URL is intentionally absent because
 * clients must never control the server's outbound destination. Transcription takes nothing from
 * a request's headers: its endpoint and key are the account's own (`VoiceTranscribeInput`).
 */
export type VoiceRequestOverrides = {
  apiKey?: string;
  ttsModel?: string;
  ttsVoice?: string;
  ttsFormat?: string;
};

/**
 * Uploaded audio accepted by the Voice transcription service.
 *
 * Routes translate Multer's transport-specific file object into this minimal
 * shape so the service does not depend on Express or Multer types.
 */
export type VoiceAudioUpload = {
  bytes: Buffer;
  mimeType: string;
  fileName: string;
};

/**
 * Successful speech payload returned by the Voice service.
 *
 * The route copies `contentType` to the client response and pipes `body`. The OpenAI-compatible
 * proxy's body is its own stream, never buffered in application memory; the Gemini read-aloud holds
 * its one clip whole (`audio/wav`, whose header names its length) and hands it over as a one-piece stream.
 */
export type VoiceSpeechPayload = {
  contentType: string;
  body: ReadableStream<Uint8Array> | null;
};

/**
 * Explicit service result used by Voice routes instead of transport-aware
 * exceptions.
 *
 * Services return `ok: false` with the exact client status/message for expected
 * backend, validation, and timeout failures. Routes only translate the result
 * into HTTP output, while unexpected programming errors still reject normally.
 */
export type VoiceServiceResult<TValue> =
  | { ok: true; value: TValue }
  | { ok: false; status: number; error: string };

/**
 * One clip sent to an OpenAI-compatible transcription endpoint: the account's home server.
 *
 * Unlike speech, the endpoint is not the server's environment default: `baseUrl` and `apiKey` are the
 * account's own, read by the caller (`speech-transcriber.ts`) and handed in per call. `waitMs` is the whole
 * time the endpoint has, connect to last byte, before the call counts as unanswered. `clean` and `vocabularyLine`
 * are what the home server is asked beside the clip: whether to clean the transcript up, and the house words its
 * cleanup should spell right.
 */
export type VoiceTranscribeInput = {
  audio: VoiceAudioUpload;
  /** The endpoint's base URL as the account saved it (`https://host:8095/v1`); the call goes to `<baseUrl>/audio/transcriptions`. */
  baseUrl: string;
  /** The account's key for it, sent as a bearer token and nowhere else. */
  apiKey: string;
  waitMs: number;
  /** The account's Clean transcripts switch: `true` sends `clean=1` (the box removes um/uh, repeats and false starts and fixes punctuation), `false` sends `clean=0` (the box answers its raw words). */
  clean: boolean;
  /** The account's vocabulary as the one line the box takes in `prompt` ("Word1, Word2, Word3."); empty when the account has none, and then no `prompt` is sent. */
  vocabularyLine: string;
};

/**
 * How a transcription call failed: `unreachable` (the request could not be made or the connection failed),
 * `timed_out` (no complete answer within `waitMs`), `rejected` (HTTP 401 or 403: the key was refused) and `failed`
 * (any other status, or a 200 that holds no transcript). The caller words the notice and the log line from it.
 */
export type VoiceTranscribeFailureKind = 'unreachable' | 'timed_out' | 'rejected' | 'failed';

/**
 * What the home server says of its own cleanup of a transcript (the `tidy` field of its answer), read once where the answer
 * enters. `tidied: true` is "tidied": the box cleaned the text it answers. `tidied: false` is "raw (...)", or an answer that
 * does not say: the text is the box's raw words, and `reason` is the box's own reason as one short line with no key in it
 * (`clean=0` when it was told not to clean, `tidy failed: TimeoutError` when its cleanup broke, `tidy rejected: 341 words
 * heard, 120 returned` when its own guard refused the rewrite). The box also says "raw (clean=0)" for a clip with no speech,
 * so a reason is only a failure of the box's cleanup when the text has words in it. Shared by `voice.service.ts` (reads it)
 * and `speech-transcriber.ts` (decides from it whether the house still has to clean the text).
 */
export type HomeServerTidy =
  | { tidied: true }
  | { tidied: false; reason: string };

/**
 * What one transcription call came to, as a value: the words heard (an empty string is a clip with no speech in it) and
 * the box's word on its cleanup of them, or the failure kind with a fragment fit to follow "Home server:" in a sentence.
 * `detail` never holds the key, and is one line.
 */
export type VoiceTranscribeResult =
  | { ok: true; text: string; tidy: HomeServerTidy }
  | { ok: false; kind: VoiceTranscribeFailureKind; detail: string };

/**
 * Complete application-service surface for the OpenAI-compatible voice client.
 *
 * The composition root (`voice.module.ts`) supplies a concrete implementation with
 * environment configuration and an injected outbound HTTP adapter. `transcribe` is consumed by the one
 * try-then-backup transcriber (`speech-transcriber.ts`: the account's home server); `synthesizeSpeech` and
 * `getHealth` by the voice provider (`voice-provider.ts`, the `openai` branch of read-aloud and the proxy half
 * of its `/health` answer) and the HTTP router (`/tts`).
 */
export type VoiceService = {
  getHealth(): { configured: boolean };
  transcribe(input: VoiceTranscribeInput): Promise<VoiceTranscribeResult>;
  synthesizeSpeech(input: {
    text: string;
    overrides: VoiceRequestOverrides;
  }): Promise<VoiceServiceResult<VoiceSpeechPayload>>;
};

/**
 * Which backend speaks the chat's read-aloud for an account.
 *
 * `gemini` (the default) is the Gemini speech door. `openai` is the OpenAI-compatible proxy
 * (`voice.service.ts`), which an account that stored it keeps. The choice governs read-aloud alone: it no
 * longer chooses who transcribes (the home server first, Gemini the backup, for the chat mic and Kaylee's
 * press alike), and the companion speaks through Gemini whatever this says. Read by `voice-settings.ts`
 * (which validates it), `voice-provider.ts` (which routes read-aloud on it) and the settings routes (which answer it).
 */
export type VoiceProvider = 'openai' | 'gemini';

/**
 * One account's voice settings, the `voice` key of its `user_preferences`.
 *
 * `provider` defaults to `gemini`: it chooses who speaks the chat's read-aloud and nothing else. Every
 * transcription goes to the account's home server first (`homeServer.address`, null until the account saves one;
 * its key is a credential, never part of this document) with Gemini as the backup. `gemini.transcriptionModel`
 * (default `gemini-3.8-flash`, the house's transcriber role) is the BACKUP's model. A stored field that fails
 * its limit reads as its default. `gemini.speechModel` (default `gemini-3.8-flash-tts`) and `gemini.transcriptionModel`
 * are each 1-80 characters of `[A-Za-z0-9._-]`; `gemini.voice` (default `Kore`) is 1-40 characters of
 * `[A-Za-z0-9_-]`. `gemini.soundTags` is the ONE allow-list of the sounds Kaylee may make: 1-30
 * tags, each 1-24 characters of lower-case letters with single spaces between words. The
 * register she is taught and the filter that strips her sentences both read it, so she is never
 * taught a sound the filter deletes; it defaults to the voice module's `DEFAULT_SOUND_TAGS` and
 * a save of `soundTags: null` restores that default. `cleanTranscripts` (default `true`, a boolean
 * either way) says whether a transcript has its disfluencies removed (um, uh, repeated words) before
 * anyone reads it, whichever transcriber heard the clip: it governs the chat mic and Kaylee's press
 * alike. It is what the home server is asked (`clean=1`, `clean=0`), and when `false` the Gemini
 * instruction asks for a verbatim transcript. The value is read
 * fresh on every call and never cached, so a saved change is heard by the next press. Shared by
 * `voice-settings.ts` (reads and saves it), `speech-transcriber.ts` (the home server's address, the clean it is asked for, and the cleanup of its text when the box's own did not run),
 * `gemini-transcribe.ts` (the backup's model and the cleanup), `gemini-speech.ts`
 * (the speech model and the voice), `voice-provider.ts` (the provider), the settings routes (answer it) and, through
 * the voice barrel's `readVoiceSettings`, the companion (reads the sound tags and says the transcription and cleanup
 * settings in `read_settings`).
 */
export type VoiceSettings = {
  provider: VoiceProvider;
  cleanTranscripts: boolean;
  homeServer: { address: string | null };
  gemini: { transcriptionModel: string; speechModel: string; voice: string; soundTags: string[] };
};

/**
 * One house word in an account's vocabulary: how it is SPELLED, how it SOUNDS, and the spellings a transcriber is known to
 * give it instead. The account's `vocabulary` (`GET`/`PUT /api/voice/vocabulary`) is a list of these, and it serves three
 * jobs from one list: the transcribers are told the spellings up front (the home server as one line in its `prompt`, Gemini,
 * the backup, in its instruction), the shared cleanup step replaces each `misheard` form with `spelling` (whole words, case-insensitive, `spelling` written exactly),
 * and Kaylee's speech is sent `pronunciation` in place of `spelling`. `pronunciation` equal to `spelling` (letters only,
 * case-blind) means "say it as written". Stored normalised: every text trimmed with inner spaces collapsed, `misheard`
 * deduplicated case-insensitively and without a form equal to `spelling`, no form listed under two entries.
 * Shared by `vocabulary.ts` (store), `vocabulary-hints.ts` (what the transcribers are told), `vocabulary-check.ts` (validates it), `vocabulary-match.ts` (the
 * replacements), `voice-settings.ts` (keeps it in the account's `voice` document) and `transcript-cleanup.ts`.
 */
export type VocabularyEntry = {
  spelling: string;
  pronunciation: string;
  misheard: string[];
};

/**
 * Where an account's Gemini key comes from, and the only part of it a page may see.
 *
 * `stored` is the account's own active `gemini_api_key` credential; `house` is the
 * server's key (`GEMINI_API_KEY`, else the `GEMINI_API_KEY=` line of `GEMINI_ENV_FILE`);
 * `none` means neither exists. `last4` is the last four characters of a STORED key and
 * `null` in every other case, so the house's key never leaves the server even in part. The
 * key itself is never returned. Shared by `gemini-key.ts` (computes it) and the settings
 * routes (answer it).
 */
export type GeminiKeyStatus = { source: 'stored' | 'house' | 'none'; last4: string | null };

/**
 * Whether the account has a home server key, and the only part of it a page may see. `stored` is the account's own
 * active `home_server_key` credential and `last4` its last four characters; `none` means the home server has no
 * key and is therefore off. There is no house key: the home server is the account's own box. The key itself is
 * never returned. Shared by `home-server-key.ts` (computes it), the settings routes (answer it) and, through the
 * voice barrel, the companion's `read_settings`, which reads `source` alone.
 */
export type HomeServerKeyStatus = { source: 'stored' | 'none'; last4: string | null };

/**
 * What one Gemini transcription came to, as a value rather than a throw. Gemini is the BACKUP transcriber: this is the
 * answer of its door (`transcribeWithGemini`), which the one try-then-backup transcriber calls when the home server could
 * not hear a clip, or when the account has no home server.
 *
 * `ok: true` carries the trimmed words heard; an empty string is a success (nothing was
 * said). `ok: false` names why and carries a ready sentence for the person: `off` (the account switched backup transcription off in API → Gemini; no request was made), `no_key` (no key
 * in reach; no request was made), `refused` (Google refused the key) and `failed` (anything
 * else: another status, a network error or timeout, an answer without text). Every sentence
 * has passed the key-shape redaction. Shared by `gemini-transcribe.ts` (builds it) and
 * `speech-transcriber.ts` (reads it, and builds the failure variant of `HeardAnswer` from it).
 */
export type TranscribeAnswer =
  | { ok: true; text: string }
  | { ok: false; reason: 'off' | 'no_key' | 'refused' | 'failed'; sentence: string };

/**
 * What hearing one clip came to, from whichever transcriber heard it: the home server first, Gemini the backup.
 *
 * `ok: true` carries the cleaned words (an empty string is a clip with no speech) and `standIn`: the one short line
 * for the person when Gemini transcribed BECAUSE the home server could not (`Home server didn't answer; Gemini
 * transcribed this`), else null: the home server answered, or the account has no home server and nothing is down.
 * `ok: false` is the failure variant of `TranscribeAnswer`, carrying the BACKUP's `reason` (the last transcriber tried,
 * so `no_key` and `refused` still point at Settings) and a sentence that, once the home server was tried, names both
 * transcribers and holds no key. Shared by `speech-transcriber.ts` (builds it), `voice-provider.ts` (maps it to the chat
 * mic's HTTP answer) and the companion's press door, which reads it through the voice barrel's `transcribeSpeech`.
 */
export type HeardAnswer =
  | { ok: true; text: string; standIn: string | null }
  | Extract<TranscribeAnswer, { ok: false }>;

/**
 * One piece of a spoken sentence: little-endian Int16 mono PCM at 24 kHz, always a whole number of
 * samples (an odd byte left over at the end of a piece is carried into the next, so a player may
 * read each piece as samples without re-aligning). Yielded by `SpeechAnswer.chunks`; the companion's
 * speech route writes each piece to the page as it arrives.
 */
export type SpeechChunk = Uint8Array;

/**
 * What one Gemini speech synthesis came to, as a value rather than a throw.
 *
 * `ok: true` carries `chunks`, the sentence's PCM streamed as Google generates it; the first piece
 * has already arrived when the answer is given, so every failure that comes before any audio is an
 * `ok: false` answer. A failure after audio began makes the iterator throw an Error whose message
 * is a ready sentence, and an abort on the call's signal simply ends it. `ok: false` names why and
 * carries a ready sentence for the person: `off` (the account switched the feature off in API → Gemini; no request was
 * made), `no_key` (no key in reach; no request was made),
 * `refused` (Google refused the key) and `failed` (anything else). Every sentence has passed the
 * key-shape redaction. Shared by `gemini-speech.ts` (builds it) and the companion's speech route,
 * which reads it through the voice barrel's `SpeechAnswer`.
 */
export type SpeechAnswer =
  | { ok: true; chunks: AsyncIterable<SpeechChunk> }
  | { ok: false; reason: 'off' | 'no_key' | 'refused' | 'failed'; sentence: string };

// ---------------------------
//----------------- CLI MODULE CONTRACTS ------------
/**
 * Output boundary used by the CLI and Sandbox services.
 *
 * Production wiring delegates to the real console. Unit tests collect these
 * calls in arrays, which keeps command assertions deterministic and avoids
 * monkey-patching the global console singleton.
 */
export type CliOutput = {
  log(message?: string): void;
  error(message?: string): void;
};

/**
 * Minimal synchronous filesystem surface shared by CLI status reporting and
 * sandbox workspace validation.
 *
 * The production composition root adapts Node's filesystem module. Tests supply
 * path-keyed fakes, so service tests never inspect or modify the real machine.
 */
export type CliFileSystem = {
  pathExists(filePath: string): boolean;
  getFileStats(filePath: string): { size: number; modifiedAt: Date };
};

/**
 * Mutable environment view owned by the CLI application.
 *
 * CLI options update this object before the server starts. Production passes
 * `process.env`; tests pass a plain record to verify option precedence without
 * changing process-wide environment state.
 */
export type CliEnvironment = Record<string, string | undefined>;

/**
 * Package metadata displayed by CLI help, status, version, and update commands.
 *
 * The composition root reads this once from the application package file and
 * injects only the fields the service needs.
 */
export type CliPackageMetadata = {
  version: string;
  homepage?: string;
  bugsUrl?: string;
};

/**
 * Executable CLI application returned by the CLI composition root.
 *
 * The thin executable entrypoint passes `process.argv` arguments to `run` and
 * copies the returned code to `process.exitCode`. Tests invoke the same method
 * directly with isolated dependencies.
 */
export type CliApplication = {
  run(argumentsList: string[]): Promise<number>;
};

/**
 * Sandbox command service consumed by the top-level CLI command dispatcher.
 *
 * Keeping this behind one required dependency lets CLI tests use a tiny fake,
 * while focused Sandbox tests exercise subprocess and filesystem behavior with
 * their own handwritten adapters.
 */
export type SandboxCommandService = {
  execute(argumentsList: string[]): Promise<number>;
};

// ---------------------------
//----------------- CLAUDE ACCOUNT CONTRACTS ------------
// The account lane's own wire shapes, produced by `server/modules/accounts/` and mirrored
// field-for-field in `src/shared/types.ts`. The envelope survives because the client is built on it:
// a read never fails, and a picture nobody can compute is a calm 200 `{reachable:false, reason}`,
// never a 5xx. Units differ and are not interchangeable — every `claude-account` stamp and
// `checkedAt`/`staleSince` are epoch SECONDS, `resetsAt` an ISO-8601 string.

/**
 * One account in the door's picture, relayed unchanged from `claude-account status --json`.
 * `slug` is the account's name in every sentence a person reads; `email` is its sign-in email off its
 * saved slot, the name its row and the rail's account button SHOW (null when the slot names none, and the
 * slug shows instead); `digest` stays in data. Times are
 * epoch SECONDS. `reading.week` is a fraction 0..1 — window POINTS once multiplied by 100, never
 * dollars (INV-4299) — or null for a week the pacer could not measure, which draws as unknown and
 * never as zero; `reading.at` is when that reading was filed. `reading.fable` is the same fraction for Fable's own weekly limit, absent or null when no Fable run has been read; `reading.fable_resets` is its reset, epoch seconds. `token` is the stored sign-in token's
 * state; `wall.kind: "refused"` is a token Claude would not accept. `why` is the door's own
 * sentence and is rendered as it arrives.
 */
export type ClaudeAccountRow = {
  slug: string;
  email: string | null;
  digest: string;
  token: 'none' | 'saved' | 'checking';
  expires_at: number | null;
  chosen: boolean;
  live: boolean;
  in_use: boolean;
  wall: { kind: 'usage' | 'credit' | 'spend' | 'rate' | 'refused'; until: number | null } | null;
  reading: { week: number | null; week_resets: number | null; at: number; source: string; fable?: number | null; fable_resets?: number | null } | null;
  pace: { week: { projected: number; ceiling: number } | null } | null;
  room: boolean;
  why: string;
};

/**
 * One switch, as `switches.jsonl` records it and the door relays it: `from`/`to` are digests,
 * `from_slug`/`to_slug` the accounts' names, `at` epoch SECONDS, `by` who made it, and `why` the
 * rule's own sentence — the one a person reads.
 */
export type ClaudeAccountSwitch = {
  at: number;
  from: string;
  from_slug: string;
  to: string;
  to_slug: string;
  by: 'operator' | 'auto';
  why: string;
};

/**
 * One launch credential, as `claude-account credential --fd N` answers it over the pipe the caller
 * opened: the account in use and the sign-in token to ride. `token` is `null` when the account holds
 * none, and every field is `null` when the door could not answer — a launch then rides the live login
 * exactly as before the account store existed. The token's only consumer is the environment a Claude
 * CLI is started with (`claude-launch-account.ts`); it is never relayed, logged or put in a wire shape.
 */
export type ClaudeAccountCredential = {
  account: string | null;
  slug: string | null;
  token: string | null;
};

/**
 * The account panel's whole picture, relayed unchanged by `GET /api/accounts` from
 * `claude-account status --json`: one row per account in slug order, the live identities the store
 * does not hold yet (`candidates`), whether automatic switching is on (`auto`), the chosen record
 * and whether it waits for room (`held`), and the last switch or `null`. No token and no token
 * digest is ever in it — a row carries only the token's STATE.
 */
export type ClaudeAccountsPicture = {
  accounts: ClaudeAccountRow[];
  candidates: { slug: string; digest: string; email: string | null }[];
  auto: boolean;
  held: boolean;
  chosen: { slug: string; digest: string; at: number; by: 'operator' | 'auto'; why: string } | null;
  last_switch: ClaudeAccountSwitch | null;
};
/**
 * The accounts lane's answer, as `GET /api/accounts` sends it: the door's picture under the lane's
 * own `reachable: true`, or the calm reason it could not be read. Both are a 200 — the tag says
 * whether there is a picture, never whether the request worked. The client's panel branches on it.
 */
export type ClaudeAccounts =
  | ({ reachable: true } & ClaudeAccountsPicture)
  | { reachable: false; reason: string };
/** One usage window. A `null` `percent` is "no reading": draw an empty track, never 0 %. `rolled:true` is the server's mark that the reading predates a reset that has passed: the percent is the closed window's, and the client draws the window that began at the reset instead (`src/modules/accounts/utils/usageWindows.ts`, `windowPastReset`); nothing is filed from it (`server/modules/accounts/usage-windows.ts`, `markRolled`).
 *  `severity` is present ONLY when the vendor flagged the window non-benign; it may ESCALATE a meter's tone, never soften it — a flagged window can read a comfortable 12 % and still mean an account lock (`usage-windows.ts`, `parseWindows`). */
export type ClaudeUsageWindow = { key: string; label: string; percent: number | null; resetsAt: string | null; rolled?: boolean; severity?: string };
/** The pacer's projection for the account in use, in PERCENT as the usage route converts it (`usage.pace`): the week's used and projected figures and the ceiling the pacer holds new starts under. `null` on any figure the pacer could not give. `words` is the dispatcher's own one sentence for the This week meter's caption. The key is ABSENT on a reading with no pace (an older server, or a pacer that could not read the window), and an absent pace draws the meters exactly as they were drawn before it existed. */
export type ClaudeUsagePace = {
  used7: number | null;
  projected7: number | null;
  ceiling7: number | null;
  words: string;
};
/** Usage as the meter last measured it. `checkedAt` (epoch SECONDS) and `staleSince` are its own stamps, converted to seconds for the client and nowhere else.
 *  `reason` carries TWO vocabularies: with `reachable:false` it is the route's own `unreachable`; with `reachable:true` it is the meter's — `''` healthy, `pending` (a poll in flight: reading, NOT broken), `shape`, `credentials` (the login file cannot be read), `expired` (the pass expired and could not be renewed, or the CLI cleared the login), `auth`, `network`, `throttled`, `upstream`. `windows:[]` with `pending` means "not yet"; `windows:[]` with `degraded:true` means "no numbers under this account". `staleSince` is non-null only while degraded, and says how old the figures on screen are.
 *  `account` is the digest of the login these figures were read from (`liveAccountDigest()`), so the panel can tell whether they belong to the account in use; `''` is "could not be told". An expired token is renewed before anything is sent (`renewSavedLogin`); one that could not be renewed is degraded `expired`, with no fetch at all. */
export type ClaudeUsage =
  | { reachable: true; windows: ClaudeUsageWindow[]; account?: string; degraded: boolean; reason: string; staleSince: number | null; checkedAt: number; /** The pacer's projection, in percent, when the route attached one; absent draws no tick, no mark and no caption. */ pace?: ClaudeUsagePace }
  | { reachable: false; reason: string };

// ---------------------------
//----------------- MEMORY INTAKE CONTRACTS ------------
// The native memory lane's own wire shapes, produced by `server/modules/memory-intake/` and mirrored
// field-for-field in `src/shared/types.ts`. Same envelope, same calm 200: the queue answers what it
// can compute, and a candidate that is not there is an answer rather than an error.
/** One row of the memory-intake list. LEAN: no `body`, no `rationale` — enough to decide, not to read (`server/modules/memory-intake/memory.service.ts`); the body arrives from the by-id read for the ONE card the operator expands.
 *  `refusal` is the cap guard's own plain-English text, recorded on the row when an approve was refused — it stays on a PENDING card and is cleared on the next approve, so a non-null `refusal` means "still waiting, and here is what to trim", never "gone". One LEAN shape serves BOTH list reads, so `status` is the row's own word for which one it came back under (`pending` in the review queue, `approved` on the filed list); `assertedPath` is the file an approved card landed in, `null` while the card is still pending. `sessionId` is the APP session id of the chat that proposed the memory — the staging's unverified provenance column, resolved through `sessionsDb.resolveAppSessionId`, display only, and `null` when the staging never supplied one. */
export type MemoryCandidateLean = { id: string; name: string; target: string; project: string | null; status: string; source: string | null; assertedPath: string | null; refusal: string | null; createdAt: string | null; reviewedAt: string | null; withdrawnBy: string | null; sessionId: string | null };
/** One candidate read whole. `body` is the memory's proposed text and is REQUIRED — a full read without one is not a reading, so it fails the read rather than arriving empty. `indexLine` and `rationale` are `null` when the staging never supplied them. Operator-authored free text throughout: it reaches the DOM as a text node, never as markup. */
export type MemoryCandidateFull = MemoryCandidateLean & { body: string; indexLine: string | null; rationale: string | null };
/** One memory list — the review queue, or the filed memories when the read asked for them — or the calm reason it is unknown; a read never fails. `reason` is the lane's own word (`unreachable`) and never exception text. `candidates` is whole or absent: one row missing `id`, `name` or `target` fails the WHOLE read as `bad-response`, because a silently shortened queue reads as "nothing to review". The list is capped at 100 rows. */
export type MemoryPending =
  | { reachable: true; candidates: MemoryCandidateLean[] }
  | { reachable: false; reason: string };
/** One candidate read by id, or the calm reason it is unknown. `candidate: null` means ONE thing: no row carries that id. A card ALREADY REVIEWED still reads whole, `status` reading `approved`, `rejected` or `withdrawn` — the by-id read has no status filter, so a reviewed card is a candidate the queue no longer lists, never a null. The null is an ANSWER, not an error: the route stays 200 and the client draws "no longer there". `reason` is again only the lane's own word. */
export type MemoryCandidateRead =
  | { reachable: true; candidate: MemoryCandidateFull | null }
  | { reachable: false; reason: string };

// ---------------------------
//----------------- NOTES ------------
// The notes lane's own wire shapes, produced by `server/modules/notes/` and mirrored field-for-field in
// `src/shared/types.ts` § NOTES. The frame that says a list has moved is `NotesChangedEvent` above,
// beside the board's own frame, because it is built by the same kind of broadcaster.
/** One note as the wire carries it: a card a person wrote. `createdAt` orders the list and never moves; `updatedAt` is the last save. Both are ISO-8601 UTC with milliseconds. The account it belongs to never leaves the server. */
export type Note = { id: string; title: string; description: string; createdAt: string; updatedAt: string };
/** What the two writes take: the whole of both fields, never a patch. */
export type NoteInput = { title: string; description: string };
/** The order a save carries: `writer` names one open tab, `seq` counts that tab's sends from 1, so a save with a lower `seq` than one already applied from the same writer is an older text arriving late. Orders of two writers are never compared. */
export type SaveOrder = { writer: string; seq: number };

//----------------- SESSION PANEL ------------
// The session panel's wire shapes, produced by `server/modules/session-panel/` and mirrored field-for-field in
// `src/shared/types.ts` § SESSION PANEL. A change to either shape belongs in both files at once.
/** The four kinds of thing a chat can put on its panel: a `diagram` (mermaid source), a `picture` (an http(s) address, or an image file on this box), a `page` (an http(s) address drawn in a frame) and a `widget` (an HTML body run in the sandboxed widget frame, a page the chat wrote itself). */
export type SessionPanelKind = 'diagram' | 'picture' | 'page' | 'widget';
/** One version of what a chat's panel shows, without its body: its never-reused `id` (what the transcript's mark points at), the `version` number a reader sees (from 1 for each chat, starting again after a clear), its `kind`, its `title` and when it was shown. The list a panel reads is these, oldest first; the newest is what the panel shows. */
export type SessionPanelVersionHead = { id: number; version: number; kind: SessionPanelKind; title: string; createdAt: string };
/** One version whole: its head and its `body` (mermaid source, an address, a path of a picture on this box, or an HTML body, by `kind`). `pictureIsFile` is true for a picture kept as a file on this box, which a reader's browser gets from the panel's own door and never by its path. */
export type SessionPanelVersion = SessionPanelVersionHead & { body: string; pictureIsFile: boolean };
/** What `panel show` and `panel update` carry before the service judges them: `kind` and `title` may be left out of an update, which keeps the ones showing. */
export type SessionPanelInput = { kind: SessionPanelKind | null; title: string | null; body: string };

//----------------- FOLLOWUPS ------------
// The followups lane's wire shapes, produced by `server/modules/followups/` and mirrored field-for-field in
// `src/shared/types.ts` § FOLLOWUPS. The frame that says a chat's items have moved is `FollowupsChangedEvent` above.
// `FollowupCompletionPlan` is the one shape here that never leaves the server, so it has no client mirror.
/** One item a chat keeps open for the person: a `next` step (a question put, an offer waiting, a step put off) or a known `gap` (something untested, unhandled or risky that was left). `state` is `open` until it is settled; `closedBy` says who settled it — the chat's own command (`chat`), the person ticking it in the widget (`user`), or the house itself (`completion`: it closed the item when the feature, task or epic it named finished, which `closedFor` names — `<feature>`, `<feature>/<task key>` or `epic:<epic>`) — and is `null` while open. `closedFor` is `null` unless `closedBy` is `completion`. All stamps are ISO-8601 UTC with milliseconds; `doneAt` is `null` while open (on a `completion` it is the stamp of the finish). The chat and the account it belongs to never ride the item: the reader asked for them by chat. */
export type Followup = {
  id: number;
  kind: 'next' | 'gap';
  text: string;
  state: 'open' | 'done';
  createdAt: string;
  updatedAt: string;
  doneAt: string | null;
  closedBy: 'chat' | 'user' | 'completion' | null;
  closedFor: string | null;
};
/** What the chat's `add` takes for each line it files: the kind and the line, before the service judges the line. */
export type FollowupInput = { kind: 'next' | 'gap'; text: string };
/** The part of a dispatcher plan the followups lane reads to close the items that named it: the plan's `name`, its `completed_at` stamp (`null` while it is still walking), and each phase's `key`, `status` and `done_at` stamp. Server-only, and deliberately narrower than `DispatcherPlan` so the lane does not depend on the dispatcher's whole picture; a `DispatcherPlan[]` is assignable to `FollowupCompletionPlan[]`. The stamps are the dispatcher's own (ISO-8601 UTC, seconds); the rule compares them by `Date.parse`. */
export type FollowupCompletionPlan = { name: string; completed_at: string | null; phases: Array<{ key: string; status: string; done_at: string | null }> };
/** The part of a dispatcher arc (an epic) the followups lane reads to close the items that named it: the arc's `name`, its `status`, its `completed_at` stamp and the names of its `plans`. Server-only like `FollowupCompletionPlan`, and narrower than `DispatcherArc`; a `DispatcherArc[]` is assignable to `FollowupCompletionArc[]`. An epic counts as finished when `status` is `complete`, and it finished at the LATEST stamp among its own `completed_at` and its plans' (found by name in the `FollowupCompletionPlan[]` beside it): its own stamp is written once and never moved, so it predates the finish of an epic that was judged after it, and of one that completed, took on new plans and completed again (it reads `live` meanwhile, keeping the old stamp), and an epic the roadmap made carries no stamp at all. The stamps are the dispatcher's own (ISO-8601 UTC, seconds); the rule compares them by `Date.parse`. */
export type FollowupCompletionArc = { name: string; status: string; completed_at: string | null; plans: string[] };

// ---------------------------
//----------------- CLI VERSION CONTRACTS ------------
// Two facts of the same shape, deliberately kept apart: `installed` is what the binary a run WOULD spawn answers
// to `--version` right now; a run's `cliVersion` is what THAT run's own process announced at init.
// Only the second is the truth about a turn already in flight — which is why nothing here copies one into the other.
/** One live run and the CLI version its own process reported. `startedAt` is epoch MILLISECONDS (`Date.now()` at the moment the run was admitted) — read as seconds it renders in 1970. `cliVersion` is `null` while the run's init message has not arrived yet — "not heard yet", never a guess and never the installed version stood in for it. */
export type CliVersionRun = { sessionId: string; startedAt: number; cliVersion: string | null };
/** What `GET /api/cli-version` answers. `installed` is `null` when no version could be read, with `reason` saying so in plain words — never `0.0.0`, which would compare equal to nothing and stale to everything. `binaryPath` is the binary actually probed, resolved the same way the SDK spawn resolves it; `null` when the file is only chosen once a run starts (a bare or relative `CLAUDE_CLI_PATH`), which is a "we don't know", not a fault. */
export type CliVersionReport = { installed: string | null; reason: string | null; binaryPath: string | null; running: CliVersionRun[] };

// ---------------------------
//----------------- DEEPSEEK CONTRACTS ------------
// The DeepSeek account this host spends on — the one Heph and Athena's builds ride. Read straight
// from the vendor with the key this host holds.
// Unknown is never zero and never an error wall: a key that is absent, refused, slow or answered
// with the wrong shape all arrive as `{reachable:false, reason}`, and the route stays 200.
/** One balance reading, or the calm reason there is none.
 *  `total` is the vendor's OWN decimal string (`"99.63"`), carried through unconverted: money is never put through a
 *  float on this side, and the client decides how to draw it. `available` is the vendor's `is_available` — whether the
 *  account can still serve requests; it is a FACT about a reading that came back, never a reason to refuse one.
 *  `checkedAt` is epoch MILLISECONDS (`Date.now()`) — NOT seconds like `ClaudeUsage.checkedAt`, since this stamp is
 *  ours rather than a vendor's.
 *  `reason` is one of five words: `unconfigured` (no key in the process env or in `.env`), `auth` (the vendor refused
 *  the key), `timeout`, `unreachable`, `bad-response` (a non-2xx status other than a refusal, a body that is not JSON,
 *  or a body this side cannot read — including an empty `balance_infos`, which names no amount and so is not a
 *  reading). Never the vendor's own error text: its 401 body echoes part of the key back. */
export type DeepseekBalance =
  | { reachable: true; available: boolean; currency: string; total: string; checkedAt: number }
  | { reachable: false; reason: string };

// The bug hunters' contracts (proposed features, the dashboard's hunts part) live in a sibling, as kanban-types.ts does: this file is past its size cap.
export type { BugProposal, BugProposalFinding, BugProposalRecord, BugProposalStopgap, HuntHunter, HuntNight, HuntProjectStanding, HuntSittingRow, HuntSkippedUnit, HuntStatus } from './hunt-types.js';

// ---------------------------
//----------------- AGENT LAUNCH RELAY: the launch table, through its CLI ------------
// The launch table (`~/.claude/charters/launch.toml`) says which model and effort every soul, the card sorter and the tweak
// builder launch at. Its one reader and writer is the hooks' `launch_table` package, and this server only runs
// that package's CLI (`~/.claude/scripts/launch-table`): it never opens the file. So the census
// Settings → Agents → Edit Agent Chains draws is carried WHOLE as the CLI printed it, and its shape is written down once, in Python
// (`hooks/launch_table/census.py`) and mirrored for the client in `src/shared/types.ts`. The
// vocabulary (which models, which efforts) is Python's too: this side checks no word.
/**
 * What one call to the launch table's CLI came to: the object it printed, or why there is none.
 *
 *  - `refused`      the CLI answered no, in one sentence (exit 2 with `{"error"}`). `message` IS that sentence,
 *                   carried untouched, and it is the operator's own mistake, never a server fault.
 *  - `unreachable`  the CLI never answered: it could not be started, timed out, crashed or exited any other way.
 *  - `unreadable`   the CLI exited 0 and what it printed was not the one JSON object its contract promises.
 *
 * Nothing that produces one of these throws: a caller branches on `ok`. Read by the relay's service and
 * routes (the status each reason earns).
 */
export type AgentLaunchResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: 'refused' | 'unreachable' | 'unreadable'; message: string };

/**
 * One row's edit, as `PUT /api/agent-launch/rows/:name` carries it and `launch-table set` takes it. A field
 * left out is left alone; a `null` clears that pin (the CLI's `default`), so the row falls back to the table's
 * defaults. The words themselves are not checked on this side. Read by the relay's routes (the body's shape)
 * and its service (the argv).
 * `soul` is a hunt row's alone (`hunt.<kind>`): the soul that wears that bug hunt, passed to `launch-table set` as `--soul`; it cannot be cleared, so it is never `null`.
 */
export type AgentLaunchRowChange = { model?: string | null; effort?: string | null; soul?: string };

/**
 * An edit of the table's defaults, as `PUT /api/agent-launch/defaults` carries it and `launch-table defaults`
 * takes it. `model` is the default model; `effort` maps a model to its default effort word, or to `null` for
 * "no `--effort` flag on that model"; `deepseek_effort` is the one house-wide DeepSeek effort; `dactyl_model` and
 * `dactyl_effort` are the two words every dactyl launches at (the table's `[dactyl]`), and `summarizer_model` and
 * `summarizer_effort` are the two that write a chat's compaction while Custom compaction is on (the table's
 * `[summarizer]`), and `summarizer_lines_effort` the effort that summarizer's tool-call lines are written at; none of the five can be cleared.
 * A field left out is left alone. Read by the relay's routes (the body's shape) and its service (the argv).
 */
export type AgentLaunchDefaultsChange = {
  model?: string;
  effort?: Record<string, string | null>;
  deepseek_effort?: string;
  dactyl_model?: string;
  dactyl_effort?: string;
  summarizer_model?: string;
  summarizer_effort?: string;
  summarizer_lines_effort?: string;
};

// ---------------------------
//----------------- SUBAGENT TRANSCRIPTS ------------
// ONE subagent's own transcript, as the widget's transcript read answers it. Read from the file on
// demand and never off the history path, whose subagent activities are head-capped at 200
// (`MAX_TRANSMITTED_SUBAGENT_ACTIVITIES`) and belong to the rows they hang from — this read
// tail-slices instead.
/** What one subagent transcript read answers. `found` is `false` when the session, provider, file or launch cannot be resolved — then `activity` is empty, `total` is 0, `inFlight` is `false` and `finishedAt` is `null`, and "not found" is never an HTTP error but this shape with a 200. `activity` is the LAST `SUBAGENT_TRANSCRIPT_LIMIT` (1000) entries, each truncated for transport, and `total` is the untruncated entry count. */
export type SubagentTranscriptResult = { found: boolean; activity: SubagentActivity[]; total: number; inFlight: boolean; finishedAt: string | null };

// ---------------------------
//----------------- CRON REGISTRY: the tracked record of every scheduled job ------------
//
// FOUR consumers, which is why this contract lives here rather than beside any one of them:
// the schedules module's read service (the registry screen), its sync service (the reconcile
// that writes), the module's CLI door (add/remove/list/sync), and — mirrored field-for-field —
// `src/shared/types.ts` for the Schedules tab.
/** Which of the two things a tracked row is: `cron` is a line the box's crontab runs, `scheduled-prompt` is a message the app will send at a time the operator chose. The kind decides which half of `CronJobState` the row may carry — the two never trade values. */
export type CronJobKind = 'cron' | 'scheduled-prompt';
/** Whose job it is — always `user`: the registry tracks the operator's own crontab and scheduled prompts, and the OS's system cron is not read (operator ruling 2026-09-21: nothing the packages ship belongs on the screen). It stays a field because every stored row and every id carries it. */
export type CronJobOrigin = 'user';
/** Every state a tracked job can be in. The four cron values and the three scheduled-prompt values share one union because a row of either kind is read through the same shape — but a row is only ever one kind's set, never a mix. */
export type CronJobState =
  | 'ok' | 'failed' | 'missing' | 'unknown'   // a cron row is only ever one of these four
  | 'pending' | 'sent' | 'cancelled';         // a scheduled-prompt row adds these three
/** How far a tracked row has moved from what the box actually holds: `none` when the sync's read agrees with the record, `adopted` when the row was just discovered, `missing` when the line is gone from the box, `changed` when the schedule or the command moved underneath it. Only the CLI door clears drift. */
export type CronJobDrift = 'none' | 'adopted' | 'missing' | 'changed';
/** One tracked job, exactly as the registry holds it: one crontab line or one scheduled prompt, with everything the screen shows and the sync writes. Every field is declared here — a later phase writes what this shape carries and invents nothing. */
export type CronJob = {
  id: string;                 // stable: `${kind}:${origin}:${sha1(command).slice(0,12)}`
  kind: CronJobKind;
  name: string;               // the operator's plain name; derived from the command on adoption
  purpose: string | null;     // why it exists — null until someone says
  tags: string[];             // short lowercase words for what it is for at a glance ('cleanup'); [] when none
  owner: string;              // 'lyphe' for a crontab line; the asking user's id for a prompt
  origin: CronJobOrigin;      // always 'user' — see CronJobOrigin
  expression: string;         // the raw cron expression, verbatim
  scheduleText: string;       // plain words, e.g. 'every hour at :47'
  command: string;            // the command line as the box holds it
  logPath: string | null;     // absolute path from a `>>` redirection, else null
  state: CronJobState;
  drift: CronJobDrift;
  driftDetail: string | null; // what differs, in one clause; null when drift is 'none'
  lastRunAt: string | null;   // ISO-8601 with offset, written by the sync
  lastResult: string | null;  // 'invoked' when only the journal saw it; null when nothing did
  nextRunAt: string | null;   // a scheduled-prompt row's own `scheduled_for`; null for a cron row
  note: string | null;        // anything the record must carry that no other field holds
  source: string;             // 'crontab -l' | '/etc/cron.d/<f>' | '/etc/crontab' | 'scheduled_messages'
  trackedAt: string;          // ISO-8601 — when this row entered the registry
  updatedAt: string;          // ISO-8601 — when the sync last touched it
};
/** What one sync run did, told as counts rather than as a diff: what the box showed, what the registry gained, what it had to mark gone, and how long the read took. `ok: false` still carries a report — a sync that failed still ran, and the error text is the reason, never an exception thrown at the caller. */
export type CronSyncReport = {
  ranAt: string;
  ok: boolean;
  error: string | null;
  seen: number;      // cron lines read off the box this run
  adopted: number;   // rows the registry gained
  missing: number;   // rows now marked missing
  changed: number;   // rows whose schedule or command moved
  ms: number;
};

// THE STATE MAPPING, named here so no phase has to invent it. A `cron` row's state is
// 'ok' when the sync saw its line on the box, 'missing' when it did not, 'failed' when a
// reader could not answer for it, 'unknown' before any sync. A `scheduled-prompt` row
// carries `ScheduledMessageStatus` (`server/modules/database/index.ts:62`) ONE-TO-ONE —
// 'pending' -> 'pending', 'sent' -> 'sent', 'failed' -> 'failed', 'cancelled' -> 'cancelled'.
// Nothing is collapsed: 'pending' is the operator's own question and must survive the trip.

/** The whole registry as one read: every tracked job, and the last sync that touched them — the answer `GET /api/schedules` gives. `lastSync: null` means no sync has ever been recorded, which is not the same as a sync that found nothing. */
export type CronRegistrySnapshot = {
  readAt: string;
  jobs: CronJob[];
  lastSync: CronSyncReport | null;
};

// ---------------------------
//----------------- CUSTOM COMPACTION RECORD: the facts of a compacted transcript ------------
// A compaction leaves the chat's old transcript behind as a `superseded_provider_sessions` row with
// `reason = 'compaction'`, so the two delete paths, `resolveAppSessionId` and the indexer's refusal
// cover it with no new reader. These two types are that row's contents: `sessionCompactionsDb`
// (`repositories/session-compactions.db.ts`) writes the facts and answers the record.

/** What a custom compaction knew about itself at the moment the chat swapped onto its new session; `sessionCompactionsDb.swapToCompactedSession` writes it and every field lands in its own column. `trigger` is what started it: the operator pressing Compact (`manual`), a turn's end past the window fraction (`auto`), or the chat sitting idle (`idle`). `summarizerModel` is the word the summarizer was launched with and `summarizerServed` the model that actually answered (`null` when no reply named one) — the two are kept apart because a launch word can be an alias. `summarizerEffort` is the effort it ran at. `preTokens` is the chat's context before the compaction, `null` when no turn had reported it. `summarizerTokensIn` and `summarizerTokensOut` are summed over every summarizer call, failed ones included, and `chunks` is the number of calls the transcript was parted into (1 when it fit one). The five `callLines*` are the call-lines pass's (`--call-lines`): the tool calls it saw, the lines it kept, the calls carried into the seed's calls block, that block's tokens and the pass's milliseconds; all five `null` when no pass ran or its facts could not be read. Tokens only, never dollars — the house is on a subscription. */
export type CompactionFacts = {
  trigger: 'manual' | 'auto' | 'idle';
  summarizerModel: string;
  summarizerServed: string | null;
  summarizerEffort: string;
  preTokens: number | null;
  summarizerTokensIn: number;
  summarizerTokensOut: number;
  chunks: number;
  callLinesCalls: number | null;
  callLinesWritten: number | null;
  callLinesCarried: number | null;
  callLinesCarriedTokens: number | null;
  callLinesMs: number | null;
};

/** One compaction as `sessionCompactionsDb.listCompactions` and `listAllCompactions` answer it: the facts, plus where the chat came from. `oldProviderSessionId` and `oldJsonlPath` name the transcript the chat left (still on disk, still searchable); `sessionId` is the app session that left it; `createdAt` is the swap's time as ISO-8601 UTC. `postTokens` is the chat's context after the seed append, and `null` until the append's context count has reported (`setCompactionPostTokens` fills it in) — a record read between the swap and that report is not malformed, it is early. */
export type CompactionRecord = CompactionFacts & {
  oldProviderSessionId: string;
  oldJsonlPath: string;
  sessionId: string;
  createdAt: string;
  postTokens: number | null;
};

/** What `sessionCompactionsDb.latestCompaction` answers for a chat: the four things the compaction module needs from the chat's NEWEST `compaction` row, and nothing else (`CompactionRecord` is the full row). `oldProviderSessionId` names the transcript that compaction left behind. `compactedAtMs` is when the swap was recorded (epoch ms, to the second): a chat compacted after a turn ended is no longer the size that turn left. `postTokens` is the chat's context after its seed append, `null` until the append's count has reported — the growth guard holds nothing against a chat with no `postTokens`. `seed` is the seed's blocks as the summarizer returned them, parsed back from the JSON array the swap stored; it is `null` for a compaction recorded before the column existed, and when the stored text is not a non-empty array of non-empty strings — a start-over then carries no seed and the chat reads as it did before the record. Consumers: the compaction module's auto-trigger (`postTokens`, and `compactedAtMs` for a restored idle deadline) and its decorator (`seed`). */
export type LatestCompaction = {
  oldProviderSessionId: string;
  compactedAtMs: number;
  postTokens: number | null;
  seed: string[] | null;
};

/** The `compaction` row a chat's history and live stream draw where a custom compaction swapped the chat onto a new session. `NormalizedMessage.compaction` carries it on a row of `kind: 'compaction'` (`id: 'compaction-<old provider session id>'`), built from a `CompactionRecord` by the Claude history reader and, live, by the compaction run itself. `trigger` is what started the compaction (`manual`: the operator pressed Compact; `auto`: a turn ended past the window fraction; `idle`: the chat sat idle). `summarizerModel` is the word the summarizer launched with and `summarizerServed` the model that answered, `null` when no reply named one. `preTokens` is the chat's context before and `postTokens` its context after the seed append — `null` until known, so a marker read early is not malformed. `summarizerTokensIn`, `summarizerTokensOut` and `chunks` say what the summarizer read, wrote and in how many calls (tokens only, never dollars — the house is on a subscription). `at` is the swap's time as an ISO-8601 string. The five `callLines*` are `CompactionFacts`' own, `null` for a compaction with no call-lines pass. The client mirrors this type in `src/shared/types.ts`; keep the two identical. */
export type ChatCompactionMarker = {
  trigger: 'manual' | 'auto' | 'idle';
  summarizerModel: string;
  summarizerServed: string | null;
  summarizerEffort: string;
  preTokens: number | null;
  postTokens: number | null;
  summarizerTokensIn: number;
  summarizerTokensOut: number;
  chunks: number;
  callLinesCalls: number | null;
  callLinesWritten: number | null;
  callLinesCarried: number | null;
  callLinesCarriedTokens: number | null;
  callLinesMs: number | null;
  at: string;
};

// ---------------------------
//----------------- CUSTOM COMPACTION SWITCH: the summarizer's status ------------

/**
 * What `~/.claude/scripts/summarize --status` prints as its one JSON line: the summarizer's words
 * (`launch.toml`'s `[summarizer]`, which CloudCLI never parses) and whether the installed Claude Code
 * can serve them now. `ready: false` carries its sentence in `why`; `ready: true` carries `''`.
 * `cli` names the binary that answer was derived from, so a holder can ask again exactly when the
 * binary changes: `settings`' `summarizerStatus()` produces it and `modules/compaction` caches a READY
 * one by `cli.path`, `size` and `mtime_ns` (a not-ready one is asked again at the next launch, because
 * the operator's words change without the binary). `mtime_ns` is past 2^53, so a comparison against a `stat` goes
 * through `Number(stat.mtimeNs)` on a bigint stat — both sides then round the same way.
 */
export type SummarizerStatus = {
  model: string;
  effort: string;
  ready: boolean;
  why: string;
  cli: { path: string; size: number; mtime_ns: number; version: string };
  /** `[summarizer]`'s `lines_effort`, the effort the call lines are written at; absent from a verb that predates them. */
  lines_effort?: string;
};

// ---------------------------
//----------------- CLAUDE COMMAND CATALOG: the command list the engine advertises ------------

/**
 * One command of the Claude Code engine's own list, as `supportedCommands()` reports it and the
 * command catalog keeps it. `name` has no leading slash; `description` and `argumentHint` are `''`
 * when the engine gives none (never undefined), and `aliases` is `[]` when it names none. Only
 * `claude-command-catalog.ts` builds one, from a record read off the CLI or off its own cache file.
 */
export type ClaudeEngineCommand = {
  name: string;
  description: string;
  argumentHint: string;
  aliases: string[];
};

/**
 * The installed Claude CLI's command list plus the engine's own word on which of them are bound to a
 * local terminal. `terminalCommands` holds command names (no slash) taken from the `init` frame's
 * `terminal_slash_commands` of a chat that ran on this CLI version: it is EMPTY until such a chat has
 * run, and a command is never badged on a guess. Served by `readClaudeCommandCatalog`.
 */
export type ClaudeCommandCatalog = {
  commands: ClaudeEngineCommand[];
  terminalCommands: ReadonlySet<string>;
};

// ---------------------------
//----------------- CLAUDE API KEYS: the door's picture of who pays for a plan run ------------

/** One payer's wall, as `claude-api status --json` draws it: `kind` is the wall's class — `usage` and `credit` wait for a timed lift, `spend`, `rate` and `refused` stop launches until the wall clears — `until` is the epoch second it lifts, or `null` when no timed lift is promised, and `detail` is the door's own sentence, drawn as data. */
export type ClaudeApiWall = { kind: 'usage' | 'credit' | 'spend' | 'rate' | 'refused'; until: number | null; detail: string };

/** One of the two key slots as the door's picture carries it — by slot and label, never by id or digest, and never with any part of the key: `set` false means the slot holds nothing; `credit_usd`, `renews_day`, `saved_at`, `cycle_ends_at`, `spent_usd` and `left_usd` are the slot's month, the last two priced at read; `window.open` says the key is spending its credit down now and `window.opens_at` the epoch it opens at (`null` when it cannot open); `wall` is what the payer stands on, or `null`. */
export type ClaudeApiKeyPicture = {
  slot: number;
  set: boolean;
  label: string;
  credit_usd: number | null;
  renews_day: number | null;
  saved_at: string | null;
  cycle_ends_at: number | null;
  spent_usd: number;
  left_usd: number | null;
  window: { open: boolean; opens_at: number | null };
  wall: ClaudeApiWall | null;
};

/** The door's whole picture (`~/.claude/scripts/claude-api status --json`), relayed by Settings' API: who plan runs ride now and why (`rides.slot` 0 is the subscription, 1 or 2 a key, `null` every payer walled), the subscription's own wall, both key slots in slot order, the house's pace in USD per hour (the spend-down window's own reading), the models a key-paid launch ran that no price row covers, and when the door read it. It holds no key and no digest. */
export type ClaudeApiPicture = {
  rides: { slot: 0 | 1 | 2 | null; why: string };
  subscription: { wall: ClaudeApiWall | null };
  keys: ClaudeApiKeyPicture[];
  pace_usd_per_hour: number;
  unpriced: string[];
  checked_at: number;
};

/** The door's answer when its picture cannot be read: the card draws "unknown" in words, never "not set", and offers the retry. */
export type ClaudeApiUnreadable = { unreadable: true };

// ---------------------------

//----------------- CHAT NAMES: what the naming pass reads of a chat ------------

/**
 * One exchange of a chat as the naming pass reads it from the transcript: `ask` a message the person wrote himself, `reply` an
 * answer the model gave after it, each trimmed and cut to 2,000 characters, both non-empty. The pass reads two of them: the
 * chat's first exchange (the first message he wrote and the first answer after it; `readFirstExchange`) and its latest (the last
 * message he wrote that has an answer after it, and the last answer after that message; `readFirstAndLatestExchange`). A chat with
 * no such pair yet has none (the readers answer `null`). Read-only prose handed to a model as data, never as instructions.
 * Consumed by the chat-names module: `exchanges.ts` builds it, `haiku-name.ts` asks Haiku about it.
 */
export type ChatExchange = {
  ask: string;
  reply: string;
};

/**
 * Haiku's answer about a chat's current label in the every-turn naming pass: `keep` when the chat's subject has not moved
 * (Haiku answered KEEP), `rename` with a cleaned, checked name of two to four words a person could say aloud. A reply that is
 * neither is no verdict at all (`askHaikuToKeepOrRename` answers `null`). `rename` may still equal the current name; the namer
 * treats that as a keep. Consumed by the chat-names module: `haiku-name.ts` builds it, `chat-namer.service.ts` acts on it.
 */
export type ChatLabelVerdict = { verdict: 'keep' } | { verdict: 'rename'; name: string };

// ---------------------------

//----------------- CHAT DRAFT QUEUE: the message waiting behind a running turn ------------

/**
 * A chat message queued to be sent when its session is next idle, in the shape the composer submits it and
 * `session_drafts.queued_message` stores it. `content` is the message text, `attachments` the JSON-safe descriptors
 * `POST /api/assets/files` returned, `options` the composer's send options (model, effort, permission mode, ...)
 * captured when it was queued, and `id` the composer-minted id of the newest message in it. A session holds at
 * most one: a message queued while another waits is merged into it by the drafts repository, never replacing it. Consumed by
 * the user module (accepts it), the database module's drafts repository (stores and merges it) and the
 * scheduled-messages dispatcher (sends it, read through `readQueuedChatMessage`).
 */
export type QueuedChatMessage = {
  id?: string;
  content: string;
  options?: Record<string, unknown>;
  attachments: unknown[];
};

/**
 * What `sessionDraftsDb.appendQueuedMessage` did with a message the composer asked to queue: `queued` stored it
 * (`queuedMessage` is what the scope now holds, `appended` whether it was merged into a waiting message rather than
 * stored alone), `not-combinable` refused it because it or the waiting message is a slash command, and `too-long`
 * refused it because the merged text would pass the ceiling the caller named. A refusal stores nothing. Consumed by
 * the database module's drafts repository (builds it) and the user module's service (turns a refusal into its
 * 409 / 413 answer).
 */
export type QueuedAppendResult =
  | { outcome: 'queued'; queuedMessage: QueuedChatMessage; appended: boolean }
  | { outcome: 'not-combinable' }
  | { outcome: 'too-long' };

// ---------------------------

//----------------- NOTIFICATION EVENTS ------------

/**
 * One house notification, the shape `createNotificationEvent` builds and the orchestrator is handed: what happened
 * (`code`, ranked by `kind` and `severity`), to whom it belongs (`provider`, `sessionId`), the facts its wording is
 * made from (`meta`) and the key that collapses a repeat (`dedupeKey`, `null` for the composite default of
 * provider, kind, code and session). `provider` is a runtime's name or `'system'` for the house's own (the dispatcher,
 * the stall watchdog); `kind` is one of `action_required`, `stop`, `error`, `limit`, `background`, `record` or `info` (the
 * push preference it falls under — except `record`, which is kept and never pushed: the orchestrator hands it to its
 * listeners and returns before every push gate, and the dispatcher's endings are its one producer); `severity` is `info`,
 * `warning` or `error`. `sessionId` is the app session id
 * once the orchestrator has normalized it, `null` for an event that belongs to no chat. `createdAt` is ISO-8601 UTC.
 *
 * The orchestrator is JavaScript and builds this by hand; the type states the contract it keeps. A reader of an event
 * (a listener) takes it as read-only. Consumed by the notifications module (`notification-listeners.service.ts`, whose
 * listeners are handed one) and by the companion module's alert feed, which maps `code` to what it tells her.
 */
export type NotificationEvent = {
  provider: string;
  sessionId: string | null;
  kind: string;
  code: string;
  meta: Record<string, unknown>;
  severity: string;
  requiresUserAction: boolean;
  dedupeKey: string | null;
  createdAt: string;
};
