import type { EditorState } from '@codemirror/state';
import type { TFunction } from 'i18next';
import type { ComponentType, HTMLAttributes, ReactNode } from 'react';
import type { NavigateFunction } from 'react-router-dom';

import type { DayOneFloor, Face, LayoutReadResult, LayoutStatus, QueueItem, ReadResult, Region } from '@/shared/affected-areas-types';
import type { AppEntry } from '@/shared/app-types';
import type { CerberusStatus } from '@/shared/cerberus-types';
import type { CompanionLogEntry, CompanionMouthPiece, CompanionSessionRef } from '@/shared/companion-types';
import type { KanbanChangelogEntry, KanbanPriority, KanbanStats } from '@/shared/kanban-types';
import type { RoadmapEpic, RoadmapFeature, RoadmapMilestone } from '@/shared/roadmap-types';
import type { StationAskKind, StationNeed } from '@/shared/station-types';

//----------------- LLM PROVIDER MODEL CATALOG ------------

/** Identifies which coding-agent CLI backs a session, project selection or model list. */
export type LLMProvider = 'claude' | 'cursor' | 'codex' | 'opencode';

/** One selectable model in a provider's model menu, including its optional reasoning-effort choices. */
export type ProviderModelOption = {
  value: string;
  label: string;
  description?: string;
  recordId?: number;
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
 * The full model catalog for one provider: every option plus the value used when the user has not chosen one.
 * `LABELS_BY_MODEL_ID` comes only from a provider that reports its own catalog (Claude): the name the picker gives
 * each concrete model id the catalog lists, so a stored turn's id is captioned with its generation. It is the
 * catalog's name, with the version the entry's description states where the name carries none.
 */
export type ProviderModelsDefinition = {
  OPTIONS: ProviderModelOption[];
  DEFAULT: string;
  LABELS_BY_MODEL_ID?: Record<string, string>;
};

/** User-supplied fields for creating or editing a custom provider model entry. */
export type CustomProviderModelInput = {
  model: string;
  id: string;
};

/** Mutation callbacks a model menu calls to persist custom provider models. */
export type ProviderModelActions = {
  create(provider: LLMProvider, input: CustomProviderModelInput): Promise<void>;
  update(
    provider: LLMProvider,
    existing: ProviderModelOption,
    input: CustomProviderModelInput,
  ): Promise<void>;
  remove(provider: LLMProvider, existing: ProviderModelOption): Promise<void>;
};

// ---------------------------

//----------------- PROJECTS AND SESSIONS ------------

/** Identifies the workspace pane the user is looking at; plugin panes are namespaced by plugin id. */
export type AppTab = 'chat' | 'files' | 'shell' | 'git' | 'tasks' | 'browser' | 'inbox' | 'runner' | 'api' | 'cerberus' | 'analytics' | 'kanban' | 'suite' | 'universe' | 'schedules' | 'rules' | 'rnd' | 'notes' | `plugin:${string}`;

/** A message queued to be sent to a session at a future time. */
export type ScheduledMessage = {
  id: string;
  sessionId: string;
  content: string;
  options: Record<string, unknown>;
  /** ISO instant, so the schedule does not move when the user changes time zone. */
  scheduledFor: string;
  status: 'pending' | 'sent' | 'failed' | 'cancelled';
  /** Why it did not go, when `status` is `failed`. */
  failureReason: string | null;
  createdAt: string;
};

/** A single conversation inside a project, as returned by the sessions API and rendered in the sidebar and chat. */
export type ProjectSession = {
  id: string;
  title?: string;
  summary?: string;
  name?: string;
  createdAt?: string;
  created_at?: string;
  updated_at?: string;
  lastActivity?: string;
  messageCount?: number;
  provider?: LLMProvider;
  __provider?: LLMProvider;
  // Tags the session with the owning project's DB `projectId` so UI handlers
  // (session switching, sidebar focus, etc.) can match against selectedProject.
  __projectId?: string;
  [key: string]: unknown;
};

/** Pagination metadata returned alongside a project's session page. */
type ProjectSessionMeta = {
  total?: number;
  hasMore?: boolean;
  [key: string]: unknown;
};

/** Task Master provisioning state for a project, used to decide whether the tasks tab is available. */
type ProjectTaskmasterInfo = {
  hasTaskmaster?: boolean;
  status?: string;
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
};

// After the projectName → projectId migration the backend no longer returns a
// folder-derived `name` string. Projects are now addressed everywhere by the
// DB-assigned `projectId` (primary key in the `projects` table), and the UI
// uses the same identifier for routing, state keys and API calls.
/** A workspace project as the UI knows it: identity, path, star state and its loaded sessions. */
export type Project = {
  projectId: string;
  displayName: string;
  fullPath: string;
  path?: string;
  isStarred?: boolean;
  /** The server found the project's folder gone from this machine (missing, or not a folder): a chat cannot start there. Never set for a project assigned to a node. */
  isFolderMissing?: boolean;
  sessions?: ProjectSession[];
  sessionMeta?: ProjectSessionMeta;
  taskmaster?: ProjectTaskmasterInfo;
  [key: string]: unknown;
};

/**
 * One repository the git tab's strip carries: the registered project behind it, narrowed to the
 * three fields the tab reads. Built by the project-workspace state provider and memoised on those
 * fields, so a project-list refresh that changes none of them re-renders nothing in the tab.
 */
export type GitRepository = Pick<Project, 'projectId' | 'fullPath' | 'displayName'>;

/**
 * A project a chat can be pointed at, as the new-chat screen's project picker lists it: its id, its
 * name, and its `fullPath` — the absolute path of the repository, which is how an application
 * registered against a project (`AppEntry.project`) is matched to it. `nameHint` is what sets it
 * apart from a project of the same name (`projectNameHints`), null when its name is its own;
 * `isFolderMissing` marks one a chat cannot start in, which the new-chat picker leaves out.
 */
export type ProjectChoice = Pick<Project, 'projectId' | 'displayName' | 'fullPath' | 'isFolderMissing'> & {
  nameHint: string | null;
};

/** Progress payload streamed while the backend enumerates projects, used to drive the sidebar loading bar. */
export type LoadingProgress = {
  kind?: 'loading_progress';
  phase?: string;
  current: number;
  total: number;
  currentProject?: string;
  [key: string]: unknown;
};

// ---------------------------

//----------------- RELEASES ------------

/** The latest GitHub release for the app, rendered by the update prompt and the About tab. */
export type ReleaseInfo = {
  title: string;
  body: string;
  htmlUrl: string;
  publishedAt: string;
};

/** GET /api/app-release's body, also carried by the app_release_state frame: GitHub's tag verbatim (`v1.2.3`) and the release; both null when none is published. Read by useVersionCheck. */
export type AppReleaseReading = { tag: string | null; release: ReleaseInfo | null };

/** How this CloudCLI install was obtained; decides whether the UI offers a self-update action. */
export type InstallMode = 'git' | 'npm';

// ---------------------------

//----------------- SESSION PROCESSING STATE ------------

/** What a session that is currently producing a response is doing, as shown by the activity indicator. */
export type SessionActivity = {
  /** Provider-supplied status line; null renders the default activity label. */
  statusText: string | null;
  canInterrupt: boolean;
  /**
   * When this request was first marked as processing (client clock). Drives
   * the elapsed-time display and the stale `chat_subscribed` idle-ack guard.
   */
  startedAt: number;
};

/** Every session currently producing a response, keyed by session id. Read it to tell whether a session is busy. */
export type SessionActivityMap = ReadonlyMap<string, SessionActivity>;

/** Marks a session as producing a response; call it as soon as a send is dispatched so the UI reacts immediately. */
export type MarkSessionProcessing = (
  sessionId?: string | null,
  activity?: { statusText?: string | null; canInterrupt?: boolean },
) => void;

/** Marks a session as finished; `ifStartedBefore` lets a late acknowledgement clear only a stale run. */
export type MarkSessionIdle = (
  sessionId?: string | null,
  opts?: { ifStartedBefore?: number },
) => void;

/** Replaces the whole processing map with the server's view, used by the periodic running-sessions poll. */
export type SyncProcessingSessions = (
  sessions: readonly SessionActivitySnapshot[],
  /** A session the server does not list but that must stay marked — its send is still on the way. */
  isStillSending?: (sessionId: string) => boolean,
) => void;

/** Reports whether one session is currently producing a response. */
export type IsSessionProcessing = (sessionId?: string | null) => boolean;

/** One running session as reported by the server, before it is folded into the client-side activity map. */
export type SessionActivitySnapshot = {
  sessionId: string;
  statusText?: string | null;
  canInterrupt?: boolean;
  startedAt?: number;
};

/**
 * One in-flight run as reported by `GET /api/providers/sessions/running`,
 * carrying the project it belongs to.
 *
 * The project identity travels with the run so the sidebar's Running list can
 * be built from the server's run registry rather than from the sessions a
 * client happens to have paged in.
 */
export type RunningSessionListItem = {
  sessionId: string;
  provider: LLMProvider;
  startedAt?: number;
  projectId: string | null;
  projectPath: string | null;
  projectDisplayName: string;
  sessionTitle: string;
  lastActivity: string | null;
  /** A question or permission prompt in this run is waiting on the user. */
  awaitingInput: boolean;
  /** The model the chat runs with as the app recorded it for the session; null while none is recorded (or from an older server). */
  model: string | null;
};

// ---------------------------

//----------------- REALTIME TRANSPORT ------------

/**
 * One frame received from the chat websocket. The server guarantees every
 * frame carries a `kind` (provider message kinds plus gateway kinds such as
 * `chat_subscribed`, `session_upserted`, `loading_progress`,
 * `scheduled_messages_changed`, `protocol_error`). The synthetic
 * `websocket_reconnected` kind is injected client-side when the socket
 * re-opens after a drop.
 */
export type ServerEvent = {
  kind?: string;
  type?: string;
  sessionId?: string;
  seq?: number;
  [key: string]: unknown;
};

/**
 * The hint kinds: frames of `{ kind, at }` only, naming nothing, so a hook that hears one reads its
 * own route again (through `useServerFrame`). None carries `seq` or `sessionId`.
 */
export type ServerHintKind =
  /** The memory-intake queue changed: read the candidates again. */
  | 'memory_changed'
  /** The Claude accounts store changed: read the accounts again. */
  | 'accounts_changed'
  /** A queued draft moved: hydrate the composer's draft card again. */
  | 'drafts_changed'
  /** The CPU line was written through Settings: read GET /api/settings/cpu-limit again. */
  | 'cpu_limit_changed'
  /** The Claude update job or check was written: read the update state again. */
  | 'claude_updates_changed'
  /** The installed CLI version, or the runs on an older one, moved: read the version report again. */
  | 'cli_version_changed'
  /** The heal ledger committed: read the heal summary again. */
  | 'heal_changed'
  /** The Jev ledger was appended to: read the Jev summary again. */
  | 'jev_changed'
  /** A DeepSeek-counted transcript was written: read the DeepSeek usage again. */
  | 'deepseek_usage_changed'
  /** A rule left a shelf or was retired from the doc store: read the Rules screen's lists again. */
  | 'rules_changed'
  /** A case run or any store write moved the test suite's cases: read the Test Suite screen again. */
  | 'test_suite_changed'
  /** A watched subagent transcript moved; carries `key` and reaches only the sockets watching it. */
  | 'subagent_transcript_changed';

/**
 * The state kinds: `{ kind, at }` plus the whole body the named route answers, so a hook sets its
 * state from the frame instead of reading the route. None carries `seq` or `sessionId`.
 */
export type ServerStateKind =
  /** GET /api/providers/sessions/running's answer. */
  | 'running_sessions_state'
  /** The Claude usage window, under `usage`. */
  | 'accounts_usage_state'
  /** GET /api/deepseek/balance's answer for one server reading. */
  | 'deepseek_balance_state'
  /** GET /api/app-release's answer. */
  | 'app_release_state';

/** One hint frame as it arrives. `key` is present only on `subagent_transcript_changed`. */
export type ServerHintFrame = { kind: ServerHintKind; at: number; key?: string };


// ---------------------------

//----------------- VERVE DESIGN TOKENS ------------

/**
 * The closed set of Verve tone slots. A component sets `data-tone` to one of these and the
 * tone's fill, ink, dot and glyph arrive as inherited custom properties from the
 * `[data-tone]` rules in `src/shared/ui/verve/tokens.css` — a component never writes a tone
 * rule of its own, and the set never grows, because two spellings for one state is exactly
 * what the token swap exists to prevent. Note `warn` covers errors: red is reserved for
 * destructive or denied.
 */
export type Tone = 'neutral' | 'info' | 'positive' | 'warn' | 'danger';

/**
 * One entry of the kit's `Timeline` feed. `tone` colours the row's dot through the `[data-tone]` swap;
 * `source` is the pill that says where the event came from, `title` the line a dense row is cut to,
 * `summary` the second line a full row adds, and `when` the time AS TEXT — the caller formats it, the
 * feed never parses it. `meta` is what the row opens to; left out, the row opens to "No further
 * detail on file." because an open row is never empty. A caller turns its own record (an activity
 * row, a log line) into this shape, so the feed knows nothing of any domain.
 */
export type TimelineEvent = {
  tone: Tone;
  source: string;
  title: string;
  summary?: string;
  when: string;
  meta?: string;
};

/**
 * The closed set of Verve kind slots: what a card IS, as opposed to how it stands. A component sets
 * `data-kind` to one of these (the kit's `Badge` does, through its `kind` option) and the kind's soft
 * fill and ink arrive as inherited custom properties from the `[data-kind]` rules in
 * `src/shared/ui/verve/tokens.css`. A kind is identity and never borrows a `Tone`, so a plan being an
 * epic or a feature cannot read as a state; every kind is also drawn with a glyph and a word.
 */
export type Kind = 'epic' | 'feature';

// ---------------------------

//----------------- TOASTS ------------

/**
 * What a caller hands `useToast()` to raise one toast. A toast is ADVISORY — it says what
 * just happened and then leaves — so nothing may depend on the reader having seen it; the
 * durable record of an outcome belongs on the screen that owns the outcome.
 */
export type ToastRequest = {
  tone: Tone;
  title: string;
  message?: string;
};

/**
 * One toast as the provider holds it: the request plus the two things only the stack knows.
 * `id` is a monotonic counter (not an index — ids must stay unique after the oldest is
 * dropped), and `leaving` is true for the 550 ms the leave animation runs, which is why a
 * row is still in the list after its dismissal has begun.
 */
export type ToastRecord = ToastRequest & {
  id: number;
  leaving: boolean;
};

// ---------------------------

//----------------- SHARED UI PRIMITIVES ------------

/** Progress state of a single queue row, driving the indicator the Queue primitive renders. */
export type QueueItemStatus = 'completed' | 'in_progress' | 'pending';

/**
 * One answer a `ConfirmDialog` offers, drawn as a library `Button` in the order given.
 *
 * `variant` is the Button's own paint — `destructive` only for the answer that throws work away,
 * `outline` for the one that backs out. `busy` disables the button while the work it started is
 * in flight, so a second press cannot start it twice. `disabled` greys out an answer that no longer
 * means anything, such as a Cancel once the work it would have cancelled is already out.
 */
export type ConfirmDialogAction = {
  label: string;
  variant: 'default' | 'destructive' | 'outline' | 'ghost';
  onSelect: () => void;
  busy?: boolean;
  disabled?: boolean;
};

// ---------------------------

//----------------- VERVE MEDIA (PHOTOS, REGIONS, GALLERY) ------------

/**
 * One region the kit's `RegionImage` draws over a photo, already translated into looks: the caller
 * turns its own record (a read's region and the operator's mark on it) into this, so the piece knows
 * nothing of any domain. `polygon` is the outline as `[x, y]` points and `box` is `[x0, y0, x1, y1]`,
 * both in 0..1 of the image and drawn as stored — no pixel conversion exists anywhere to get wrong.
 * `ordinal` is the number on the badge and `label` the region's name; the two meet in the
 * `aria-label` "{ordinal}. {label}" and the label is never drawn on the photo, because the number on the
 * photo is how the reader finds the row in the list beside it. `tone` lands as `data-tone`, `edge`
 * and `wash` choose the outline's dash and how much of the tone floods the inside.
 */
export type RegionShape = {
  id: string;
  ordinal: number;
  polygon: number[][];
  box: number[];
  tone: Tone;
  edge: 'solid' | 'dashed';
  wash: 'full' | 'light' | 'none';
  label: string;
};

/**
 * Six square photos of a cube seen from its centre, for the kit's `SphereView`: `left`, `front`, `right` and `back`
 * upright; `top` as seen looking up, its upper edge toward `back`; `bottom` as seen looking down, its upper edge
 * toward `front`. Each is a URL the browser can load (an object URL included).
 */
export type CubeFaces = {
  left: string;
  front: string;
  right: string;
  back: string;
  top: string;
  bottom: string;
};

/**
 * One area the kit's `SphereView` draws on its sphere, already translated into looks, as `RegionShape` is for a flat
 * photo. `polygon` and `badgeAt` are `[yawDeg, pitchDeg]`: yaw grows turning right, pitch grows up, and (0, 0) is the
 * front face's centre. `ordinal` is the number on the badge, which sits at `badgeAt`; `tone`, `edge` and `wash` are the
 * outline's look, the same three words `RegionShape` carries.
 */
export type SphereShape = {
  id: string;
  ordinal: number;
  polygon: [number, number][];
  badgeAt: [number, number];
  tone: Tone;
  edge: 'solid' | 'dashed';
  wash: 'full' | 'light' | 'none';
};

/** Where a `SphereView` looks: the centre of its view (yaw and pitch, as `SphereShape` has them) and its field of view, in degrees. */
export type SphereLook = { yawDeg: number; pitchDeg: number; fovDeg: number };

/** What can go wrong inside a `SphereView`, said to its caller: the browser has no WebGL 2, or a face's photo would not load. */
export type SphereTrouble = 'no_webgl' | 'photo_failed';

/**
 * One tile of the kit's `Gallery`. `tag` is the word every tile carries (a room's name), `src` the photo
 * or `null` for the neutral tile Verve draws where a photo is missing, and `badge` an optional short mark
 * the caller wants beside it (a count, a state), shown as given.
 */
export type GalleryItem = {
  id: string;
  src: string | null;
  tag: string;
  badge?: string | null;
};

// ---------------------------

//----------------- VERVE DATA TABLE ------------

/**
 * One column of the kit's `DataTable`: the caller says what its head reads, how a row fills its cell, and —
 * only if the column should sort — what a row is sorted BY. `key` names the column to `onSort` and to the
 * `sort` the caller holds. `sortValue` is what makes a column sortable: the table orders its rows by it
 * (numbers numerically, text by locale, `null` always last) and draws the sort arrows on that head; a column
 * without one is plain. `align: 'end'` sets a number's column flush right, head and cells together.
 */
export type DataTableColumn<Row> = {
  key: string;
  label: string;
  align?: 'start' | 'end';
  sortValue?: (row: Row) => number | string | null;
  render: (row: Row) => ReactNode;
};

// ---------------------------

//----------------- AUTH ------------


// ---------------------------

//----------------- CHAT MESSAGES AND PERMISSIONS ------------

/** Permission preset a provider runs a turn under ('default', 'acceptEdits', 'auto', 'bypassPermissions' or 'plan'), chosen in the composer and sent with each message; the backend capability matrix decides which values a given provider accepts. */
export type PermissionMode = 'default' | 'acceptEdits' | 'auto' | 'bypassPermissions' | 'plan';

/** A non-image file attached to a chat message, described by its path in the server-managed attachment store plus display metadata so it can be listed and downloaded. */
export type ChatAttachment = {
  /** Absolute path inside the server-managed chat attachment store. */
  path?: string;
  name?: string;
  mimeType?: string;
  size?: number;
};

/** A chat attachment that is an image, extending ChatAttachment with the inline base64 data URL that Claude history uses when no stored path is available. */
export type ChatImage = {
  /** Inline data URL (Claude history stores image attachments as base64). */
  data?: string;
} & ChatAttachment;

/** One stored memory an assistant reply drew on, naming the file and line range read plus what was taken from it, shown as a footnote under the reply so a memory-derived claim stays traceable. */
export type MemoryCitation = {
  /** File and line range that was read, e.g. `MEMORY.md:137-142`. */
  source: string;
  /** What the reply took from that range, when the provider states it. */
  note?: string;
};

/** One entry in a subagent's recorded timeline, normalized by the backend from either provider's transcript; `kind` decides whether the tool fields or `content` carry the entry, so read only the set that matches. */
export type SubagentActivity = {
  kind: 'tool' | 'text' | 'thinking';
  timestamp?: string;
  toolId?: string;
  toolName?: string;
  toolInput?: unknown;
  toolResult?: ToolResult | null;
  content?: string;
};

/** Identity and lifecycle of one spawned subagent as the backend reports it; present on the tool call that spawned the agent and used to draw its container header. */
export type SubagentInfo = {
  id: string;
  name?: string;
  type?: string;
  description?: string;
  /** `stopped` is the reader's own Stop, an interrupt or a teardown — not a failure. */
  status: 'running' | 'completed' | 'failed' | 'stopped';
  model?: string;
  /** Total entries the agent recorded, which exceeds the received timeline when a long run was truncated for transport. */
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
 * A subagent's token reading. `contextTokens` is its context window as of its latest request
 * (input, cache creation, cache read and reply of that request, summed — the figure Claude Code
 * reports as the agent's `totalTokens`); `outputTokens` is everything it wrote across its
 * `requests`. Mirrors the server's `SubagentUsage` in server/shared/types.ts.
 */
export type SubagentUsage = {
  contextTokens: number;
  outputTokens: number;
  requests: number;
};

/** One rendered entry in a chat transcript — user turn, assistant turn, tool call and result, local command output, or subagent container — and the shape the chat message list and message components consume. */
export type ChatMessage = {
  type: string;
  content?: string;
  displayText?: string;
  timestamp: string | number | Date;
  images?: ChatImage[];
  files?: ChatAttachment[];
  /** The model id that produced this assistant turn, when the provider records one; the transcript resolves it to a catalog label so a raw id never reaches the screen. */
  model?: string;
  /** Set on a user turn that came to the chat through Kaylee; the user bubble draws a "Through Kaylee" mark beside its copy control. Carried from `NormalizedMessage.spokenVia`. */
  spokenVia?: 'kaylee';
  /**
   * The provider's identifier for the transcript row behind this message, when
   * the provider has stable per-row identity. Present on user turns from
   * Claude; it is the anchor "edit this message" and "fork from here" send back.
   */
  transcriptAnchorId?: string;
  /**
   * Set on the optimistic echo of a message being sent as a replacement for an
   * already-sent one, naming the anchor it replaces. Local to this client.
   */
  replacesAnchorId?: string;
  isThinking?: boolean;
  isStreaming?: boolean;
  isToolUse?: boolean;
  /** The result text a background task notification carried, shown as prose; not the model's own reply. */
  isTaskResult?: boolean;
  /** A tool result that arrived with no tool call to attach to, shown as prose; not the model's own reply. */
  isOrphanToolResult?: boolean;
  toolName?: string;
  toolInput?: unknown;
  toolResult?: ToolResult | null;
  toolId?: string;
  toolCallId?: string;
  commandName?: string;
  commandMessage?: string;
  commandArgs?: string;
  isLocalCommand?: boolean;
  isLocalCommandStdout?: boolean;
  isCompactSummary?: boolean;
  /** The divider a custom compaction leaves between the conversation it summarized and the summary that replaced it; always drawn, never hidden by "Show work". Its facts are `compaction`. */
  isCompactionMarker?: boolean;
  /** What that compaction did, on the row `isCompactionMarker` marks; absent on every other row. */
  compaction?: ChatCompactionMarker;
  isSubagentContainer?: boolean;
  /** The agent this row spawned, when it spawned one. Its presence is what makes a row a subagent container. */
  subagent?: SubagentInfo;
  /** What that agent did, in order. Empty while the agent is still starting up. */
  subagentActivity?: SubagentActivity[];
  /**
   * What that agent has spent, from the fresher of the server's reading and the live fold —
   * separate from `subagent` because a live spawn has no server metadata at all, and a
   * synthesized `subagent` would have to invent the status that field is read for.
   */
  subagentUsage?: SubagentUsage;
  /** The provider a subagent container ran on, so its pinned row can wear that provider's mark. */
  subagentProvider?: LLMProvider;
  /** The model a spawned agent ran on: its history record's, else the newest one its live turns named. */
  subagentModel?: string;
  /** Stored memory this reply drew on, shown as a footnote beneath it. */
  memoryCitations?: MemoryCitation[];
  /** Lifecycle the provider reported for this tool call, when it reports one; otherwise the status is inferred from whether a result has arrived. */
  toolStatus?: string;
  [key: string]: unknown;
};

/** The user's locally persisted Claude preferences (allowed and disallowed tool lists, permission skipping and project sort order) read from and written back to browser storage. */
export type ClaudeSettings = {
  allowedTools: string[];
  disallowedTools: string[];
  skipPermissions: boolean;
  projectSortOrder: string;
  lastUpdated?: string;
  [key: string]: unknown;
};

/** A proposed Claude tool-permission rule derived from a denied tool call, offered to the user so that tool can be added to the stored allow list in one click. */
export type ClaudePermissionSuggestion = {
  toolName: string;
  entry: string;
  isAllowed: boolean;
};

/** Outcome of writing a tool-permission rule into the stored Claude settings, reporting whether it succeeded, whether the rule was already allowed, and the resulting settings. */
export type PermissionGrantResult = {
  success: boolean;
  alreadyAllowed?: boolean;
  updatedSettings?: ClaudeSettings;
};

/** A tool-permission request awaiting the user's decision, identified by its requestId and carrying the tool name, input and context needed to render the prompt and reply to the backend. */
export type PendingPermissionRequest = {
  requestId: string;
  /**
   * The ask's own name, when the provider stamps one (`promptKey`, the key the phone's push dedupes
   * on). The request id is minted per ATTEMPT: a dev-server handover re-issues a parked prompt on a
   * fresh id, so a reader that must recognize a question it has already seen reads this, and falls
   * back to `requestId` for providers that carry none.
   */
  promptKey?: string;
  toolName: string;
  input?: unknown;
  context?: unknown;
  sessionId?: string | null;
  receivedAt?: Date;
};

/** One question asked by the AskUserQuestion tool, with its answer options and whether more than one option may be selected. */
export type Question = {
  question: string;
  header?: string;
  options: QuestionOption[];
  multiSelect?: boolean;
};

/** Options for a programmatic session navigation, currently only whether the route change should replace the current history entry instead of pushing a new one. */
export type SessionNavigationOptions = {
  replace?: boolean;
};

/** Context handed to the workspace when a chat run creates a session, naming the provider that created it, the owning project and the session summary, so the session can be selected and labelled. */
export type SessionEstablishedContext = {
  provider: LLMProvider;
  project: Project;
  summary?: string | null;
};

/** The result returned for a tool call, carrying its content, error flag, timestamp and any provider-specific extras that the tool renderers read. */
export type ToolResult = {
  content?: unknown;
  /** Pictures the tool returned (a Read of an image, an MCP screenshot), as inline data URLs; drawn under the call, apart from the text in `content`. */
  images?: ChatImage[];
  isError?: boolean;
  timestamp?: string | number | Date;
  toolUseResult?: unknown;
  [key: string]: unknown;
};

/** One selectable answer for a Question, with the label shown to the user and an optional explanatory description. */
type QuestionOption = {
  label: string;
  description?: string;
};

// ---------------------------

//----------------- CHAT SESSION STORE ------------

/**
 * The `compaction` row a chat's history and live stream draw where a custom compaction swapped the chat
 * onto a new session. `NormalizedMessage.compaction` carries it on a row of `kind: 'compaction'`
 * (`id: 'compaction-<old provider session id>'`), built from a `CompactionRecord` by the Claude history
 * reader and, live, by the compaction run itself; the chat turns it into a `ChatMessage` marked
 * `isCompactionMarker` that `CompactionMarker` draws. Tokens only, never dollars: the house is on a
 * subscription. A field that is `null` is not malformed, it is early: `postTokens` stays `null` until the
 * seed append's context count has reported. Mirrors the server's `ChatCompactionMarker` in
 * server/shared/types.ts field for field; keep the two identical.
 */
export type ChatCompactionMarker = {
  /** What started it: the operator's own `/compact` (pressed or typed), a turn's end past half the window, or the idle deadline. */
  trigger: 'manual' | 'auto' | 'idle';
  /** The `[summarizer]` model word the summarizer was launched with: `claude-haiku-5-5`, `haiku`, … */
  summarizerModel: string;
  /** The model id the CLI actually served for that word, or null when no reply named one. */
  summarizerServed: string | null;
  /** The `[summarizer]` effort word. */
  summarizerEffort: string;
  /** The chat's context before the compaction, or null when it was never measured. */
  preTokens: number | null;
  /** The new session's context after its first turn, or null until that turn reports. */
  postTokens: number | null;
  /** What the summarizer read, summed over every call it made. */
  summarizerTokensIn: number;
  /** What the summarizer wrote, summed over every call it made. */
  summarizerTokensOut: number;
  /** How many calls the transcript was summarized in: 1, or more when it passed one call's window. */
  chunks: number;
  /** The call-lines pass's facts, all five null when no pass ran: the tool calls it saw, the lines it kept, the calls carried into the new session, their tokens, the pass's milliseconds. */
  callLinesCalls: number | null;
  callLinesWritten: number | null;
  callLinesCarried: number | null;
  callLinesCarriedTokens: number | null;
  callLinesMs: number | null;
  /** ISO time of the swap. */
  at: string;
};

/** A provider-agnostic transcript event as normalized by the backend adapters, with all kind-specific fields kept flat; it is the shape the session store holds and that chat converts into ChatMessage for rendering, so treat it as the wire contract rather than a view model. */
export type NormalizedMessage = {
  id: string;
  /**
   * The provider's own id for the transcript row behind this message, when the
   * provider has stable per-row identity (today: Claude). Sent back as the
   * anchor for "edit this message" and "fork from here".
   */
  transcriptAnchorId?: string;
  /**
   * Set only on the client-side optimistic echo of an edited message, naming
   * the anchor that echo replaces. Never sent by the backend.
   *
   * The truncation that follows an edit clears every live row, because they
   * belonged to the turn being replaced. This tag is what tells the store the
   * replacement itself is not one of them.
   */
  replacesAnchorId?: string;
  /**
   * How many persisted rows survived the cut this echo was sent for, stamped
   * when the truncation is applied.
   *
   * The echo is retired once the provider persists it, and that is decided by
   * matching text and attachments inside a time window. That is enough until a
   * rewind re-stamps the surviving turns — a provider that has to branch
   * writes the copy with the timestamps of the copy — because an earlier turn
   * with the same words then sits inside the window and retires the message
   * the user just sent. The replacement can only be a row that was not there
   * when the cut was made, so this is where those rows begin.
   */
  replacesAfterRowCount?: number;
  sessionId: string;
  timestamp: string;
  provider: LLMProvider;
  kind: MessageKind;
  /**
   * Per-run monotonic sequence number assigned by the backend to live
   * websocket events. Used to compute `lastSeq` for `chat.subscribe` replay;
   * REST history messages do not carry it.
   */
  seq?: number;

  // kind-specific fields (flat for simplicity)
  role?: 'user' | 'assistant';
  content?: string;
  /**
   * The model id that produced this assistant turn, when the provider records one
   * per row (today: Claude). A conversation can change model mid-way, so this
   * belongs to the turn and not to the session. Mirrored, with this same comment,
   * on the server's own NormalizedMessage in server/shared/types.ts.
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
   * Mirrors optional transcript metadata from the server.
   *
   * These fields are currently used by Claude history normalization so local
   * slash commands, local stdout, and compact summaries do not disappear when
   * the session store hydrates from REST history.
   */
  displayText?: string;
  commandName?: string;
  commandMessage?: string;
  commandArgs?: string;
  isLocalCommand?: boolean;
  isLocalCommandStdout?: boolean;
  isCompactSummary?: boolean;
  images?: Array<{ path?: string; data?: string; name?: string }>;
  files?: Array<{ path?: string; name?: string; mimeType?: string; size?: number }>;
  toolName?: string;
  toolInput?: unknown;
  toolId?: string;
  toolResult?: { content: string; images?: ChatImage[]; isError: boolean; toolUseResult?: unknown; timestamp?: string } | null;
  isError?: boolean;
  text?: string;
  tokens?: number;
  canInterrupt?: boolean;
  tokenBudget?: unknown;
  requestId?: string;
  input?: unknown;
  context?: unknown;
  newSessionId?: string;
  status?: string;
  summary?: string;
  exitCode?: number;
  actualSessionId?: string;
  parentToolUseId?: string;
  /**
   * This assistant row's request, reduced to the two figures a subagent is read by. Rows cut
   * from one API message share a `usageMessageId`, and a streamed message arrives as several
   * rows whose `outputTokens` grows — keep the LAST value per id, never a sum of rows.
   */
  usage?: { contextTokens: number; outputTokens: number };
  usageMessageId?: string;
  /** Timeline of a spawned subagent's work, attached by the backend to the tool call that spawned it. */
  subagentTools?: SubagentActivity[];
  /** Identity and lifecycle of that subagent. */
  subagent?: SubagentInfo;
  /** Stored memory this reply drew on, when the provider reports it. */
  memoryCitations?: MemoryCitation[];
  /**
   * What a custom compaction did, on the one `compaction` row it leaves in a chat's history and live
   * stream. Present only when `kind` is `compaction`. Mirrors the server's own NormalizedMessage in
   * server/shared/types.ts.
   */
  compaction?: ChatCompactionMarker;
  isFinal?: boolean;
  // Cursor-specific ordering
  sequence?: number;
  rowid?: number;
};

/** Discriminator on NormalizedMessage naming which kind of transcript event it carries — plain text, tool use or result, thinking, stream delta or end, error, completion, status, permission request/resolution/cancellation, session creation, interactive prompt, task notification, or the compaction marker a custom compaction leaves. */
type MessageKind =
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

// ---------------------------

//----------------- CHAT COMPOSER ------------

/** Result payload of the chat `/model` slash command, describing the session's current provider and model plus the model catalog it may switch to, used to populate the command modal's model picker. */
export type ModelCommandData = {
  current?: {
    provider?: string;
    providerLabel?: string;
    model?: string;
  };
  available?: Partial<Record<LLMProvider, string[]>>;
  availableModels?: string[];
  availableOptions?: ProviderModelOption[];
  defaultModel?: string;
};

/** Result payload of the chat `/cost` slash command, carrying the session's token usage totals and input/output breakdown for the command modal's usage view. */
export type CostCommandData = {
  tokenUsage?: {
    used?: number;
    total?: number;
  };
  tokenBreakdown?: {
    input?: number;
    output?: number;
  };
  /** Everything generated across the whole conversation, read from the transcript. */
  sessionOutputTokens?: number;
  provider?: string;
  model?: string;
};

/** Result payload of the chat `/status` slash command, carrying server version, uptime, provider/model and process telemetry for the command modal's status view. */
export type StatusCommandData = {
  version?: string;
  packageName?: string;
  uptime?: string;
  model?: string;
  provider?: string;
  nodeVersion?: string;
  platform?: string;
  pid?: number;
  memoryUsage?: {
    rssMb?: number;
    heapUsedMb?: number;
    heapTotalMb?: number;
  };
};

/** Result payload of the chat `/help` slash command, carrying either pre-rendered help content or the list of available commands for the command modal's help view. */
export type HelpCommandData = {
  content?: string;
  format?: string;
  commands?: Array<{
    name: string;
    description?: string;
    namespace?: string;
  }>;
};

/** Wrapper pairing a CommandModalKind with its matching command result data; pass it as the single payload prop that tells the chat command modal which slash-command result to render, or null to close it. */
export type CommandModalPayload = {
  kind: CommandModalKind;
  data: HelpCommandData | ModelCommandData | CostCommandData | StatusCommandData;
};

/** A composer message queued while its session is still busy, holding the text, the in-memory and already-uploaded attachments and the send options snapshotted at queue time so it can be auto-sent unchanged once the session goes idle. */
export type QueuedDraft = {
  /**
   * Minted once when the message is queued. The server keeps it on the queued message — a message
   * merged into a waiting one carries its newest member's id. Queueing does not look at it: the
   * same id queued twice is two messages.
   */
  id?: string;
  content: string;
  /** Browser files retained while this composer stays mounted, for editing. */
  attachments: File[];
  /** JSON-safe descriptors uploaded when the message is queued. */
  uploadedAttachments?: unknown[];
  /**
   * Send options snapshotted at queue time. Persisted with the draft so the
   * app-level auto-send can dispatch the message with the right model and
   * permission settings while another session is being viewed.
   */
  options?: QueuedSendOptions;
};

/**
 * A message sent into a running turn (steering) that the agent has not read yet. The composer shows it as a card
 * until its echo reaches the transcript; `status` is `sending` until the server confirms it reached the turn, then
 * `accepted`. Local to the tab that sent it.
 */
export type PendingSteer = {
  /** The UUID the message was sent with; its transcript row and live echo carry it too. */
  messageId: string;
  /** The session whose turn it was sent into. */
  sessionKey: string;
  /** The chat scope its composer text and files lived in, so a refusal that has to put them back can find that scope. */
  submitScope: string | null;
  content: string;
  /** Browser files kept so the message can go back into the composer intact. */
  attachments: File[];
  /** Descriptors uploaded before it was sent, reused if it has to be queued instead. */
  uploadedAttachments: unknown[];
  status: 'sending' | 'accepted';
};

/**
 * What became of a steered message, as the realtime handler reports it to the composer: `accepted` (the server put it
 * into the turn), `refused` (the turn had already ended, so it should go out as the next turn) or `delivered` (the
 * agent read it; its echo is in the transcript). `delivered` is reported for every live user message, so the
 * composer matches it against its own ids. `failed` is a refusal for a reason of the message's own (an empty
 * message, a session the server does not hold, a throw): nothing was sent into any turn, so the text goes back to
 * the composer. `run_finished` is about the whole run, not one message: it ended on its own (not stopped, not
 * failed), so a message the server took and the agent has not echoed is the CLI's to run as its next turn, and its
 * card is retired; it names no message.
 */
export type SteerOutcome = 'accepted' | 'refused' | 'delivered' | 'failed' | 'run_finished';

/** Viewport-relative placement box (right/bottom offsets plus max height and width) computed for a composer popover so the model and permission menus stay inside the window. */
export type ComposerMenuAnchor = {
  right: number;
  /** Over its trigger: from the window's bottom to the menu's. Left off where it stands under the trigger (`top`). */
  bottom?: number;
  /** Under its trigger, where there is no room over it: from the window's top to the menu's. */
  top?: number;
  maxHeight: number;
  maxWidth: number;
};

/**
 * One selectable slash command as listed in the chat composer's command menu: a CloudCLI-native one
 * ('built-in'), a user-defined one ('custom'), a skill ('skill'), or one the Claude Code engine itself
 * advertises ('engine'). `type` is stamped by `useSlashCommands` from the list the entry came from;
 * skills and engine entries are handled by the engine (`isEngineHandledCommand`), never executed here.
 * `argumentHint` and `aliases` are the engine's own words and are present on 'engine' entries only.
 */
export type SlashCommand = {
  name: string;
  description?: string;
  argumentHint?: string;
  aliases?: string[];
  namespace?: string;
  path?: string;
  type?: 'built-in' | 'custom' | 'skill' | 'engine' | string;
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
};

/** Discriminator naming which slash-command result the chat command modal is showing: 'help', 'models', 'cost' or 'status'. */
type CommandModalKind = 'help' | 'models' | 'cost' | 'status';

// ---------------------------

//----------------- CHAT VOICE ------------

/** Lifecycle state of the composer's push-to-talk microphone: 'idle', 'recording' or 'transcribing'. */
export type VoiceInputState = 'idle' | 'recording' | 'transcribing';

/** Immutable snapshot of the app-level text-to-speech player for one utterance — its play state plus any error message — read by components so read-aloud state survives re-renders and chat switches. */
export type VoiceSnapshot = { state: VoicePlayState; error: string | null };

/** Playback state of a text-to-speech utterance: 'idle', 'loading' or 'playing'. */
export type VoicePlayState = 'idle' | 'loading' | 'playing';

// ---------------------------

//----------------- CHAT VOICE PROVIDER AND GEMINI VOICE SETTINGS ------------

/**
 * Which backend speaks the chat's read-aloud for the account: 'gemini' (the default: Gemini on the server's key, with no key or
 * header from the browser) or 'openai' (the OpenAI-compatible backend, which an account that stored it keeps). Client mirror of
 * the server's `VoiceProvider`. Read by the settings module's provider picker and voice-settings hook, and by the chat module's
 * provider hook and `synthesizeVoice`, which route the text on it. It governs read-aloud alone: every transcription goes to the
 * account's home server first, with Gemini as the backup, and Kaylee speaks through Gemini whatever it says.
 */
export type VoiceProvider = 'openai' | 'gemini';

/**
 * The account's voice settings as `GET /api/voice/settings` answers them: the read-aloud `provider`, `homeServer.address` (the
 * home server that transcribes first, null until one is saved; its key is not here, see `HomeServerKeyStatus`), the Gemini choices
 * (`gemini.transcriptionModel`, the BACKUP transcriber's model, and `gemini.speechModel`, 1-80 characters of letters, digits, `.`, `_`
 * and `-`; `gemini.voice`, 1-40 characters of letters, digits, `_` and `-`; `gemini.soundTags`, the one list of sounds Kaylee may make:
 * 1-30 tags, each 1-24 lower-case letters with single spaces between words), and `cleanTranscripts` (default true): whether a
 * transcript has its um, uh and repeated words removed before it is used, for the chat mic and Kaylee's press alike. Client mirror of
 * the server's `VoiceSettings`. Read and saved by the settings module's `useVoiceSettings`; a save sends a `VoiceSettingsPatch`.
 */
export type VoiceSettings = {
  provider: VoiceProvider;
  cleanTranscripts: boolean;
  homeServer: { address: string | null };
  gemini: { transcriptionModel: string; speechModel: string; voice: string; soundTags: string[] };
};

/**
 * What `PUT /api/voice/settings` takes: any subset of `VoiceSettings`, the nested `homeServer` and `gemini` objects included,
 * merged field by field. `homeServer.address: null` forgets the saved address (the home server is then off and Gemini
 * transcribes alone). `gemini.soundTags: null` drops the account's own list, so Google's set (the server's `DEFAULT_SOUND_TAGS`)
 * applies again. Sent by the settings module's `useVoiceSettings` through `api.voice.saveSettings`.
 */
export type VoiceSettingsPatch = {
  provider?: VoiceProvider;
  cleanTranscripts?: boolean;
  homeServer?: { address?: string | null };
  gemini?: Partial<Omit<VoiceSettings['gemini'], 'soundTags'>> & { soundTags?: string[] | null };
};

/**
 * One house word in the account's vocabulary, as `GET /api/voice/vocabulary` answers it: `spelling` is how the word is written,
 * `pronunciation` how Kaylee should say it (equal to `spelling`, letters only, case-blind, means "as written"), and `misheard`
 * the spellings a transcriber gives it by mistake, which the server replaces with `spelling` in every transcript. Client mirror
 * of the server's `VocabularyEntry`. Read and saved, as a whole list, by the settings module's `useVocabulary`.
 */
export type VocabularyEntry = {
  spelling: string;
  pronunciation: string;
  misheard: string[];
};

/**
 * One row of the vocabulary editor: an entry with a client-only `id` that names the row for as long as the page keeps it, whatever
 * its spelling becomes. React keys the row by `id`, so renaming a word keeps the row mounted and the caret in the field it is typed
 * in (a key made of the spelling would remount the row at the first save of a rename). Made by the settings module's `useVocabulary`
 * (at the first read, when a word is added, or when an answer's count differs from the list sent), kept through every other read and
 * save, and read by its `VocabularySection`; never sent to the server, which stores `entry` alone.
 */
export type VocabularyRow = { id: number; entry: VocabularyEntry };

/**
 * Which Gemini key the account's calls use, and the only part of it the page ever sees: 'stored' is his own (`last4` its
 * last four characters), 'house' is the server's (`last4` null: the house's key is never shown, even in part) and 'none'
 * means neither exists. Client mirror of the server's `GeminiKeyStatus`. Answered by every voice-settings call, held by
 * the settings module's `useVoiceSettings` and drawn by its `GeminiVoiceSection`'s `keyStatus` prop.
 */
export type GeminiKeyStatus = { source: 'stored' | 'house' | 'none'; last4: string | null };

/**
 * Whether the account has a home server key, and the only part of it the page ever sees: 'stored' is his own (`last4` its last
 * four characters) and 'none' means the home server has no key and is off. There is no house key. Client mirror of the server's
 * `HomeServerKeyStatus`. Answered by every voice-settings call, held by the settings module's `useVoiceSettings` and drawn by its
 * `HomeServerSection`'s `keyStatus` prop.
 */
export type HomeServerKeyStatus = { source: 'stored' | 'none'; last4: string | null };

// ---------------------------

//----------------- COMPANION TALK PRESS ------------

/**
 * Where the page's one talk press to Kaylee stands: 'idle' (the mic closed), 'listening' (the first press opened the mic
 * and it is recording) or 'transcribing' (the second press sent the clip and its words are not back yet). A press while a
 * clip is transcribing records again at once, so 'listening' can follow 'transcribing'. Drawn by the companion module's
 * talk button, and read by `useCompanionPresence`, which puts Listening and Transcribing ahead of her activity.
 */
export type TalkPressState = 'idle' | 'listening' | 'transcribing';

/**
 * The page's one talk press as her panel draws it: its `state`, `toggle` (one press: open the mic, or stop it and send the
 * clip) and `error`, the sentence for what failed on the page itself (the mic refused, the upload failed), null when
 * nothing did. A refused transcription is her harness's system line in the log, never this. Handed by the companion
 * module's CompanionPanel to its view, which hands the press to the composer; the status line reads `state` through
 * `CompanionPresence`, never from here.
 */
export type TalkPress = { state: TalkPressState; toggle: () => void; error: string | null };

// ---------------------------

//----------------- COMPANION VOICE ON THE PAGE ------------

/**
 * One sentence of Kaylee's by its place: the turn it belongs to and its index in that turn (0 first), as her log's entries
 * and the speech route name it. Used for the sentence this page's player is sounding (`CompanionVoice.speaking`), which
 * the companion module's CompanionLog marks.
 */
export type CompanionSentenceRef = { turnId: string; index: number };

/**
 * This page's voice as her panel draws it. `on` is the page's own switch, stored per device and on by default; `setOn`
 * turns it, and off, the page neither plays nor fetches her speech while her text still streams. `speaking` is the
 * sentence this page's player is sounding, held from its start until the next one starts and null only when the player
 * falls silent (never between two sentences); `cut` is true for the breath after a talk press stopped her mid-sentence.
 * Handed by the companion module's CompanionPanel to its view: the header draws the switch, the log marks the sentence.
 * `useCompanionPresence` reads `speaking` and `cut` as Speaking and Cut.
 */
export type CompanionVoice = { on: boolean; setOn: (on: boolean) => void; speaking: CompanionSentenceRef | null; cut: boolean };

/** What her ears are doing on this page, as her controls draw it. */
export type CompanionEarsState = 'off' | 'needs-touch' | 'elsewhere' | 'readying' | 'waiting' | 'hearing' | 'unavailable';

/** This page's ears: the per-device switch, their state, and the sentence for `unavailable` (null otherwise). Read by CompanionControls through the provider. */
export type CompanionEars = { on: boolean; setOn: (on: boolean) => void; state: CompanionEarsState; reason: string | null };

// ---------------------------

//----------------- HER FACE'S INPUTS ON THE PAGE ------------

/**
 * The sentence this page's player is sounding, as `progress()` says it: its place (`turnId`, `index`), `elapsed` seconds of its audio
 * that have sounded (gaps excluded: it holds at the last sample sounded while a stream that fell behind is awaited, and is the seconds
 * since the first sample whenever the audio never stalls), and its `duration` in seconds once its body has ended and every sample is
 * scheduled (else null, still arriving). The companion module's player gives it, and her face reads it to pick the vowel of her mouth.
 */
export type CompanionSoundProgress = { turnId: string; index: number; elapsed: number; duration: number | null };

/**
 * What her face reads of the page's voice: `level()` is the loudness of what sounds, 0..1, `progress()` the sentence sounding, and
 * `mouth(turnId, index)` the timed mouth shapes the page has heard for that sentence so far (pieces of its audio, each with its cues
 * in seconds of the sentence; `[]` for none yet). The face looks a shape up at `progress().elapsed` on each animation frame, so a piece
 * that lands mid-sentence takes over at the next one. All three are functions, never props that change, so a level sixty times a second
 * never redraws React. Null where a face hears no voice (Settings' preview). Handed by the companion module's CompanionFace to
 * CompanionAvatar, whose instrument reads `analyser()` for her voice and `progress()` for the word she is on (it draws no mouth).
 */
export type CompanionFaceVoice = {
  level: () => number;
  progress: () => CompanionSoundProgress | null;
  mouth: (turnId: string, index: number) => readonly CompanionMouthPiece[];
  /** The analyser her face's ear reads while she speaks (the player's own tap), or null before the page has a graph. */
  analyser: () => AnalyserNode | null;
};

/**
 * The sentences her face reads from her log: `playing` the one this page's player is sounding (its mood, text and sounds), `newest` the
 * newest of hers in the running turn, read only by a page that plays no voice, and `turnRunning` whether a turn is under way. Derived by
 * the companion module's `useFaceSentences`; handed to CompanionAvatar, which plates the word she is saying on the dial's ring.
 */
export type CompanionFaceSentences = { playing: CompanionLogEntry | null; newest: CompanionLogEntry | null; turnRunning: boolean };

/** Where the anchor she looks at lies from her disc's centre, in screen pixels (`dx` rightward, `dy` downward). Her face turns toward it. */
export type CompanionFaceLook = { dx: number; dy: number };

// ---------------------------

//----------------- HER FACE: THE ASTROLABE INSTRUMENT ------------

/**
 * The material a core is drawn in, and the mood it carries (the Astrolabe design system's personas): `mercury`, polished chrome
 * beside the warm amber accent (the default); `tube`, amber vacuum-tube glass, for slow and reflective sessions; `wire`, a cyan
 * wireframe, for fast debugging; `plasma`, a violet charge held in dark glass; `solder`, a green circuit board, worn by a model served from this box; `homemade`, torn kraft paper and masking tape round a
 * lamp that shows through pricked holes; `pixel`, an 8-bit sprite in three tones and an outline. EVERY CORE WEARS THE ONE ITS MODEL IS
 * SET TO (`CoreMaterials`, the reader's own choice): a chat's, a helper's, an agent's at work, and the companion's, by the model the
 * companion runs on. Named in this order wherever they are offered (`COMPANION_MATERIALS`).
 */
export type CompanionMaterial = 'mercury' | 'tube' | 'wire' | 'plasma' | 'homemade' | 'pixel' | 'solder';

/**
 * The families a model's core is set by: Fable, Opus, Sonnet and Haiku by the name a model carries, and `other` for every model of
 * another family (DeepSeek's among them) and one whose name is not known. Read off a model by the shared `modelFamilyOf`.
 */
export type CoreModel = 'fable' | 'opus' | 'sonnet' | 'haiku' | 'other';

/**
 * Which material each family's cores wear (the operator, 2026-12-16: they are all cores, and any model can be any of them). Stored per
 * user as the `coreMaterials` preference, read and changed through the shared `useCoreMaterials`; a family the store does not name
 * wears its default (`DEFAULT_CORE_MATERIALS`). Two families may wear the same one: the choice is the reader's.
 */
export type CoreMaterials = Record<CoreModel, CompanionMaterial>;

/**
 * One frame of what a voice is doing, as the companion module's ear (`astrolabeEar.ts`) hears it from an AnalyserNode: loudness (`rms`)
 * and three bands, each normalised 0..1 against the voice itself; `f0` in Hz (0 while unvoiced) with its `voicing` confidence; and
 * `onsets`, a running count of the hard consonants heard, with `onsetAmp` the strength of the latest. Her face's instrument reads one
 * per animation frame.
 */
export type AstrolabeVoiceFrame = { rms: number; low: number; mid: number; high: number; f0: number; voicing: number; onsets: number; onsetAmp: number };

/**
 * How much of the instrument her face draws, chosen by the companion module's CompanionAvatar from the square it fills: `disc` (the
 * button: the raymarched WebGL core inside the loop), `core` (the same with more room and its echoes) or `dial` (the station's portrait: the
 * core inside the armillary rings, the bezel and the reticle). `body` is never chosen by size: it is the raymarched core alone,
 * filling its square, for a core that wears rings of its own (a chat's).
 */
export type AstrolabeTier = 'disc' | 'core' | 'dial' | 'body';

/**
 * One measure a lone core wears as a ring in orbit round it: how full it is (0 to 1, or null while nobody has measured it: the ring
 * is then its track alone) and what it says in colour (`quiet` until it runs high, then `warn`, then `danger`).
 */
export type AstrolabeGauge = { value: number | null; tone: 'quiet' | 'warn' | 'danger' };

/**
 * What her face's instrument draws one frame from, as CompanionAvatar builds it from her presence: the instrument's own `state` (her
 * fourteen presence words fold into these six: the body has a form for each), what her voice is doing (`voice`, null while nothing sounds), where she looks
 * (`azimuth`, degrees counter-clockwise from the right; null lets the pointer drift), the reticle's words (`label`), the walk she is on
 * (`walk`), whether her process failed (`failed`, the loop in the warn colour) or sleeps (`asleep`, dimmed and slowed), the word she
 * is saying (`word`, plated on the middle ring) and the `material` she is drawn in.
 */
export type AstrolabeFrameInput = {
  state: 'idle' | 'thinking' | 'reading' | 'writing' | 'speaking' | 'listening';
  voice: AstrolabeVoiceFrame | null;
  azimuth: number | null;
  label: string | null;
  walk: { at: number; total: number } | null;
  failed: boolean;
  asleep: boolean;
  word: string | null;
  material: CompanionMaterial;
  /** How hard it is driven, 0 to 1 (a chat's effort): it stirs the surface and widens the glow. Absent is 0, at rest. */
  drive?: number;
  /** The measures a lone core wears as orbiting rings (the `body` tier), the inner first, at most two; absent or empty, it wears none. */
  gauges?: readonly AstrolabeGauge[];
};

/**
 * Her face's instrument, as the companion module's `astrolabeInstrument.ts` builds it for CompanionAvatar: `frame` once per animation
 * frame, `resize` when the square changes, and `destroy` on unmount, which releases its WebGL context.
 */
export type AstrolabeInstrument = {
  frame: (dt: number, input: AstrolabeFrameInput) => void;
  resize: (size: number) => void;
  destroy: () => void;
};

// ---------------------------

//----------------- ASTROLABE TRACK AND OPENING ------------

/** A point on the page, in client coordinates: where a slot of the kit's `Hoop` or a step of its `Track` stands, for an `Opening` to hang from. */
export type AstrolabePoint = { x: number; y: number };

/**
 * One step of the kit's `Track`, a thing's course: its key, its name, and where the course stands at it (`done` behind, `live` being
 * worked, `waiting` on you, `failed`, or `next` ahead).
 */
export type AstrolabeTrackStep = { id: string; label: string; state: 'done' | 'live' | 'next' | 'failed' | 'waiting' };

// ---------------------------

//----------------- COMPANION PRESENCE ON THE PAGE ------------

/**
 * What Kaylee is doing on this page right now, as the one word for her activity, her talk press, her player and her
 * process together: the button's face and label and the panel's status line both read it, so they never differ. Fourteen
 * words, in the order they win. The first four are the page's own: 'cut' (the 900 ms breath after a talk press stopped
 * her voice mid-sentence) > 'listening' > 'transcribing' (his talk press) > 'speaking' (this page's player is sounding a
 * sentence of hers). Then her picture and her process: 'loading' (this page has not read her picture yet) > 'failed' >
 * 'asleep' > 'waking' (her process is not awake); a button that said "ready" while she could not answer would be good
 * news she has not earned. Last is her activity's phase, named as it is: 'reading_code' > 'reading_session' > 'drafting'
 * > 'walking' > 'thinking' > 'idle'.
 * Produced only by the companion module's `presenceOf`, through `useCompanionPresence`.
 */
export type CompanionPresenceState =
  | 'idle'
  | 'listening'
  | 'transcribing'
  | 'thinking'
  | 'speaking'
  | 'reading_session'
  | 'reading_code'
  | 'drafting'
  | 'walking'
  | 'cut'
  | 'loading' // this page has not read her picture yet
  | 'failed' // her process failed: picture.process.state is 'failed'
  | 'asleep' // her process is closed; his next word wakes her
  | 'waking'; // her process is starting

/**
 * Kaylee's presence on this page: the `state`, which is the page's own talk press or player when one outranks the rest,
 * else 'loading' while her picture is unread, else her process when it is not awake, else her activity's phase, and what
 * it concerns, which is taken from her server-held activity. `session` is the chat a read, a draft or a walk is about,
 * `files` the file names a code read has open and `walk` the walkthrough's place (`at` of `total`, 1-based; `0` when it is
 * set up and not begun); each is null when her activity names none. They are carried whatever the `state`, so a
 * page-owned state such as 'listening' still knows where she was looking. One value per change of its parts, so a
 * consumer that memoizes on it redraws only when she does. Built by the companion module's `useCompanionPresence` and
 * read by its consumers: CompanionStatus (the panel header's line, which CompanionPanel hands it to, and the station head's),
 * CompanionFab (the button's label and size, and where it points: `useAvatarTarget`) and CompanionFace (her face, on the
 * button and on the station's head).
 */
export type CompanionPresence = {
  state: CompanionPresenceState;
  session: CompanionSessionRef | null;
  files: string[] | null;
  walk: { at: number; total: number } | null;
};

// ---------------------------

//----------------- COMPANION PANEL, FLOATING ------------

/**
 * Her panel's box where it floats (from lg, where a mouse or a pen drives the page), in CSS pixels from the workspace shell's top-left corner:
 * the panel is `absolute` in that shell. What he last dragged it to is kept per browser under `companion-panel`
 * (`companionPanelStorage.ts`) and drawn held inside the shell (`clampPanelRect`); the companion module's
 * `companionPanelGeometry.ts` moves and resizes it and `useCompanionPanelPlace` draws it.
 */
export type CompanionPanelRect = { left: number; top: number; width: number; height: number };

/**
 * The eight handles her floating panel is resized by: four edges, each moving the side it names, and four corners, each
 * moving its two sides. Read by `resizePanelRect` (which sides a drag moves), `useCompanionPanelPlace` (one resize per
 * handle) and `CompanionPanelGrips` (which grip stands where).
 */
export type CompanionPanelHandle = 'top' | 'right' | 'bottom' | 'left' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

/**
 * The sections of her panel's dock that fold to one line at his press: her notes (to their count line) and her draft (to its
 * head row). Each names its own per-browser record (`companion-notes-fold`, `companion-draft-fold`, in
 * `companionPanelStorage.ts`), read and written by the companion module's `usePanelFold`; the two folds are independent.
 */
export type CompanionFoldSection = 'notes' | 'draft';

/**
 * Her draft's fold as her panel draws it: whether he keeps it folded to its head row, his press on its chevron, and the
 * mark the folded line wears — `new` for a draft that arrived, or changed its target, while it was folded; `edited` for one
 * whose words alone changed; null for none (and always null while it is open). Made by the companion module's
 * `useDraftFold` and handed to `CompanionDraftCard` (absent in the station's dock, which never folds) and to the folded
 * line that stands while there is no draft (`CompanionDraftNoneLine`).
 */
export type CompanionDraftFold = { folded: boolean; onFoldChange: (folded: boolean) => void; mark: 'new' | 'edited' | null };

// ---------------------------

//----------------- CHAT STREAM FLUSH ------------

/** The one pending stream flush of a live chat: the timer's id, the window it was armed on (a timer id means something only to the window that issued it, so it must be cleared there), and the timer's own body, kept so a move of the chat between hosts can run it at once instead of losing it with a closing window. Held in a ref by the chat interface and read by the realtime handlers through `armStreamFlush`, `clearStreamFlush` and `flushStreamNow`. */
export type StreamFlushTimer = { id: number; armedOn: Window; flush: () => void };

// ---------------------------

//----------------- CHAT REPLY ANCHOR ------------

/** What identifies a message the operator sent, in whatever form the transcript holds it: the text, how many pictures and files it carried, and when it was sent. The local echo and the persisted row that replaces it share no id and no timestamp, so the pair is found again by these (`findSentUserTurn`). Built by the composer when it sends, held per session by `useReplyAnchor`, and carried to the transcript's reveal path as `landing`. */
export type SentUserTurn = { text: string; imageCount: number; fileCount: number; sentAtMs: number };

// ---------------------------

//----------------- CHAT STORAGE ------------

/**
 * Composer options captured when a message is queued, so the message can be
 * sent later with the exact settings (model, permission mode, tools) the
 * session's composer had at queue time — even from outside the composer,
 * e.g. the app-level auto-send that fires while another session is viewed.
 */
export type QueuedSendOptions = Record<string, unknown>;

// ---------------------------

//----------------- CHAT MESSAGE RENDERING ------------

/** Function that turns an old/new string pair into rendered diff lines; the chat session state supplies one memoized, caching instance so each file diff is computed only once. */
export type DiffCalculator = (oldStr: string, newStr: string) => DiffLine[];

/** A synthetic transcript entry standing for a run of consecutive calls to the same tool, produced by the message grouping pass and identified by its `_isGroup` flag so the message list can collapse the run into one expandable block. */
export type ToolGroupItem = {
  _isGroup: true;
  toolName: string;
  messages: ChatMessage[];
  timestamp: ChatMessage['timestamp'];
  /**
   * Summary line for the collapsed group, built while grouping so the tool-input
   * JSON parsing it needs never runs during render.
   */
  preview: string;
};

/** One line of a rendered file diff, marked 'added' or 'removed', with its text and line number. */
export type DiffLine = {
  type: 'added' | 'removed';
  content: string;
  lineNum: number;
};

/** How many lines one file edit added and removed, for the `+12 -3` badge on a diff's header. */
export type DiffStats = {
  added: number;
  removed: number;
};

// ---------------------------

//----------------- CHAT TOOL RENDERING ------------

/** One entry of an agent todo list as produced by the TodoWrite/TodoRead tools, rendered as a single status row in the tool todo-list view. */
export type TodoItem = {
  id?: string;
  content: string;
  status: string;
  priority?: string;
  activeForm?: string;
};

/** Display state of a tool call — 'running', 'completed', 'error' or 'denied' — used to choose the status badge and styling shown beside it in the transcript. */
export type ToolStatus = 'running' | 'completed' | 'error' | 'denied';

/** Props contract that every interactive permission panel implements, giving the panel the pending request and the callback it calls to allow or deny that request; use it when registering a panel in the permission panel registry. */
export type PermissionPanelProps = {
  request: PendingPermissionRequest;
  onDecision: (
    requestIds: string | string[],
    decision: { allow?: boolean; message?: string; updatedInput?: unknown },
  ) => void;
};

// ---------------------------

//----------------- MCP ELICITATION FORM ------------

/** One value an MCP elicitation form field can hold once parsed, as the protocol allows them: a string, a number, a boolean or a list of strings. This is what goes back to the server for that field. */
export type ElicitationFieldValue = string | number | boolean | string[];

/** The person's answers to an elicitation form as typed, one entry per field key and kept raw (a half-typed number is still text) until they are checked and parsed on Submit. A single choice is held as its position in the field's choices, '' meaning nothing chosen. */
export type ElicitationRawValues = Record<string, string | boolean | string[]>;

/** One option of a choice or multi-choice field: the `value` the server receives and the `label` the person reads. */
export type ElicitationChoice = {
  value: string;
  label: string;
};

/** One field of the schema an MCP server asked the person to fill, read into what the form needs to draw it and to check an answer; built by `readElicitationFields` from the request's `requestedSchema`. */
export type ElicitationField = {
  key: string;
  label: string;
  description?: string;
  required: boolean;
  kind: 'text' | 'number' | 'integer' | 'boolean' | 'choice' | 'multi';
  /** The HTML input type that suits the field's `format`; only a `text` field draws it. */
  inputType: 'text' | 'email' | 'url' | 'date' | 'datetime-local';
  format?: string;
  choices: ElicitationChoice[];
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  /** What the field starts as: text, a tick, or the ticked choices. */
  initial: string | boolean | string[];
};

/** An MCP elicitation request as the backend forwards it from the Agent SDK's `onElicitation`, carried as the `input` of a permission request named `McpElicitation`. */
export type ElicitationRequestInput = {
  serverName?: string;
  displayName?: string;
  title?: string;
  description?: string;
  message?: string;
  mode?: 'form' | 'url';
  url?: string;
  requestedSchema?: { properties?: Record<string, unknown>; required?: unknown };
};

/** Why a field's answer is refused, as a code plus the figure its sentence names. The form logic returns it and the panel words it, so the rules carry no translated text. */
export type ElicitationProblem =
  | { code: 'required' }
  | { code: 'notANumber' }
  | { code: 'notAnInteger' }
  | { code: 'tooSmall'; value: number }
  | { code: 'tooLarge'; value: number }
  | { code: 'tooShort'; count: number }
  | { code: 'tooLong'; count: number }
  | { code: 'tooFew'; count: number }
  | { code: 'tooMany'; count: number }
  /** The answer is not a valid value of the field's `format` (or a date-time that does not exist); the panel picks the sentence by format. */
  | { code: 'badFormat'; format: string | undefined };

// ---------------------------

//----------------- FILE TREE ------------

/** Progress, completion or failure state of one in-flight file-tree upload, produced by the upload hook and rendered by the file tree's progress banner. */
export type FileTreeUploadProgressState = {
  status: 'uploading' | 'complete' | 'error';
  progress: number;
  fileCount: number;
  uploadedCount?: number;
  fileName?: string;
  targetPath?: string;
  error?: string;
};

/** Which density the file tree renders its rows at (simple, compact or detailed), chosen in the file tree header and persisted in local storage. */
export type FileTreeViewMode = 'simple' | 'compact' | 'detailed';

/** One file or directory entry in a project's file listing, with directories carrying their loaded `children`; used across the file tree for rendering, searching and filtering. */
export type FileTreeNode = {
  name: string;
  type: FileTreeItemType;
  path: string;
  size?: number;
  modified?: string;
  permissionsRwx?: string;
  children?: FileTreeNode[];
  [key: string]: unknown;
};

/** Whether a file tree entry is a file or a directory; use it instead of repeating the string union wherever `FileTreeNode`-shaped data is handled. */
type FileTreeItemType = 'file' | 'directory';

// ---------------------------

//----------------- FILE MANAGER ------------
// The four bodies the files API answers with, mirroring `server/shared/types.ts`'s group of
// the same name field for field. Read the field-by-field rationale there; the rule that binds
// every one of them is that `null` means the app never learned the value — never `0`, never an
// invented timestamp, and never rendered as either. Last come the two shapes the client alone
// holds: a request to open a file in Files, and a root the Files view's strip carries.

/**
 * One row of a directory listing as the file manager renders it.
 *
 * `kind` is the entry's own kind, read without following symlinks, so a link to a directory
 * reports `file` and cannot present itself as a folder to descend into. `bytes` and `mtime`
 * are `null` when the server's per-entry `lstat` failed; both render as `—`.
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
 * `path` is the RESOLVED ABSOLUTE directory the server actually read — relativize it against
 * the project path before showing it to a person. Entries arrive directories-first then by
 * name, so nothing re-sorts them here.
 */
export type DirectoryListing = {
  path: string;
  entries: DirectoryEntry[];
};

/**
 * What the preview pane can show for one file — a closed set of three, switched on `kind`.
 *
 * `text` carries `lines.length` lines already split, beginning at `startLine`, with `totalLines`
 * `null` when the READ did not walk the whole file rather than whenever the file is big — a window
 * near the end of a large one reaches EOF anyway and answers with a real count, which is what lets
 * the file manager tell a line that is past the end from one that simply is not in this window;
 * `image` carries no pixels (the browser loads them through the content stream and measures them
 * itself); `none` is a binary this app will not guess at, and download is the only action offered.
 */
export type FilePreview =
  | {
      kind: 'text';
      lines: string[];
      /**
       * The line number `lines[0]` carries — 1 for a window opened at the top, and whatever a
       * file reference's `:line` asked for otherwise. The preview pane numbers its rows from
       * this, so it is never an offset the client has to remember alongside the text. When
       * `lines` is empty this is still the window that was asked for, and the file ends before it.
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

/**
 * A file somewhere in the app asked to open in Files, and the line it asked for when it named one.
 * The workspace raises a fresh wrapper per ask and retires it once the file manager reports it
 * handled; `nonce` carries "this is a new ask" below the wrapper, where its identity does not reach,
 * so asking for the same path at the same line twice re-scrolls rather than doing nothing.
 */
export type FileOpenRequest = { path: string; line?: number; nonce: number };

/**
 * One folder on the Files view's strip of roots: a registered project narrowed to the three fields
 * the view reads, and whether the operator pinned it. The git repositories come first with `pinned`
 * false, then each pinned folder with `pinned` true. A root is always a registered project, because
 * every file route takes a project's id. FilesView draws one chip per root, and offers Unpin only
 * while a pinned one is selected — the git roots come from the install, not from a press.
 */
export type FilesRoot = Pick<Project, 'projectId' | 'fullPath' | 'displayName'> & { pinned: boolean };

//----------------- FILE EDITING ------------

/** One window of a text file read for editing: whole lines, never clipped. */
export type FileEditWindow = {
  /** Project-relative path, echoed as asked. */
  path: string;
  /** Opaque revision token of the file the lines were read from. */
  rev: string;
  /** 1-based number of `lines[0]`; echoes the clamped `start`. */
  startLine: number;
  /** Each line without its terminator and without one trailing `\r`. */
  lines: string[];
  /** True when this read reached the file's last line. */
  eof: boolean;
  /** The file's line count when known, else null. */
  totalLines: number | null;
  /** The file's FIRST line terminator; `'\n'` when the file has none. */
  eol: '\n' | '\r\n';
};

/** One contiguous line-range replacement against revision `baseRev`. */
export type FileLinePatch = {
  /** Project-relative path of the file to patch. */
  path: string;
  /** Revision the replacement is written against; a moved file is refused. */
  baseRev: string;
  /** 1-based first ORIGINAL line replaced; `totalLines + 1` appends. */
  startLine: number;
  /** Original lines removed from `startLine`, `>= 0`. */
  deleteCount: number;
  /** Replacement lines; none contains `\n` or `\r`. */
  lines: string[];
};

/** What a successful patch left on disk. */
export type FilePatchResult = {
  /** Project-relative path that was written. */
  path: string;
  /** The file's revision after the write. */
  rev: string;
  /** The file's line count after the write. */
  totalLines: number;
};

/** Where the editor's document sits in the file at revision `rev` (held in CodeMirror state). */
export type EditWindowMeta = {
  /** Original line number of the document's first line. */
  lo: number;
  /** ORIGINAL lines (at rev) the document represents, edits inside the touched span included. */
  origCount: number;
  /** The document reaches the file's last line. */
  eof: boolean;
  /** The revision the document's original lines were read from. */
  rev: string;
  /** The file's line terminator, used when writing edits back. */
  eol: '\n' | '\r\n';
  /** The ORIGINAL file's line count at rev, when known. */
  totalLines: number | null;
};

/** What the file editor shows about itself; FileEditor renders it and the probes read it off data-* attributes. */
export type FileEditorStatus = {
  /** Where the editor is in its lifecycle. */
  phase: 'loading' | 'ready' | 'saving' | 'conflict' | 'error';
  /** True while the document holds edits the file does not. */
  dirty: boolean;
  /** Current-file numbering of the document's first line. */
  firstLine: number;
  /** Current-file numbering of the document's last line. */
  lastLine: number;
  /** Current-file total: original total plus the document's line delta, when known. */
  totalLines: number | null;
  /** The sentence the conflict/error banner shows. */
  message: string | null;
  /** The line where fetching stopped because it is too long, else null. */
  longLineStop: number | null;
};

/** The one edit session the app holds, as the file manager sees it. */
export type EditSessionStatus = {
  /** Project the session's file belongs to. */
  projectId: string;
  /** Project-relative path of the file being edited. */
  path: string;
  /** The file line the session was opened at. */
  anchorLine: number;
  /** True while the session holds unsaved edits. */
  dirty: boolean;
};

/** The stored session: status plus the live CodeMirror state, kept across unmounts. */
export type EditSessionRecord = EditSessionStatus & {
  /** The live editor state, or null before the view has been built. */
  state: EditorState | null;
  /** The host element's scroll offset at the last unmount. */
  scrollTop: number;
};

/** What the pure window policy reads (windowPolicy.ts) and the hook fills in from the view. */
export type WindowPolicyInput = {
  /** Original line number of the document's first line. */
  lo: number;
  /** ORIGINAL lines the document represents. */
  origCount: number;
  /** The document's current line count. */
  docLines: number;
  /** Whether the document reaches the file's last line. */
  eof: boolean;
  /** First document line in the viewport. */
  top: number;
  /** Last document line in the viewport. */
  bottom: number;
  /** Document lines a viewport holds (V). */
  viewportLines: number;
  /** Document line number where the touched span starts, or null when clean. */
  touchedFirst: number | null;
  /** Document line number where the touched span ends, or null when clean. */
  touchedLast: number | null;
  /** A request already in flight in that direction. */
  pending: { up: boolean; down: boolean };
};

/** One thing the hook must do to its window. */
export type WindowAction =
  | { kind: 'prepend'; start: number; lines: number }
  | { kind: 'append'; start: number; lines: number }
  | { kind: 'evictTop'; count: number }
  | { kind: 'evictBottom'; count: number };

/**
 * One file as an upload actually stored it.
 *
 * `name` is the SAVED name, which is not always the one the browser sent: an upload never
 * overwrites, so a taken name becomes `report (1).pdf` and `renamedFrom` carries the original.
 * `renamedFrom` is absent — not empty, not equal to `name` — when nothing was renamed, so its
 * presence alone is what tells the reader it happened.
 */
export type UploadedFileRecord = {
  name: string;
  path: string;
  size: number;
  mimeType: string;
  renamedFrom?: string;
};

// ---------------------------

//----------------- DOCUMENT PREVIEW ------------

/** A binary document the Files tab previews in place of its read-only arms. */
export type DocumentPreviewKind = 'pdf' | 'word' | 'sheet' | 'audio' | 'video';

/** A text file with a second, rendered view beside its lines. */
export type TextRenderingKind = 'markdown' | 'delimited';

/** What every kind view receives from DocumentPreview. */
export type DocumentViewProps = {
  /** The kind the registry matched, so one view can serve two (sheet + delimited, audio + video). */
  kind: DocumentPreviewKind | TextRenderingKind;
  /** The file's own name, for titles and alt text. */
  name: string;
  /** The file's bytes, already loaded by DocumentPreview. */
  blob: Blob;
};

/** Which of a rendered text file's two views is showing. */
export type PreviewView = 'rendered' | 'source';

/** The header's view toggle for a rendered text file. */
export type PreviewToggle = {
  /** The label of the rendered view: Markdown reads `Rendered`, CSV/TSV reads `Table`. */
  renderedLabel: 'Rendered' | 'Table';
  /** The label of the line view: Markdown reads `Source`, CSV/TSV reads `Text`. */
  sourceLabel: 'Source' | 'Text';
};

/** What the preview pane's body shows. */
export type PreviewBody =
  | { kind: 'editor' }
  | { kind: 'document'; document: DocumentPreviewKind | TextRenderingKind }
  | { kind: 'arms' };

/** choosePreviewBody's answer, read by both PreviewHeader and PreviewPane. */
export type PreviewChoice = {
  /** The body the pane renders. */
  body: PreviewBody;
  /** Whether the header offers the Edit button. */
  canEdit: boolean;
  /** The header's view toggle, or null when the file has one view. */
  toggle: PreviewToggle | null;
};

// ---------------------------

//----------------- GIT PANEL ------------

/** The old/new text of a single edit a caller may attach to an open request. Vestigial: nothing in `src/` supplies one, and nothing reads it. */
type FileDiffInfo = {
  old_string: string;
  new_string: string;
};

/** Callback for "open this path", crossed by the chat's file cards and links, the git panel's changed-file rows and the file tree: the workspace brings the Files tab forward and the file manager previews the file. `diffInfo` is dropped by the handler at the end — the preview is read-only, so do not wire a diff view to it expecting one. It is also NOT a spare slot: `ToolRenderer` passes a real diff object there, so a LINE NUMBER never rides this parameter. Opening at a line goes through `openFileAt` / `PaletteOps.openFileReference`, which carry it as their own second argument. */
export type FileOpenHandler = (filePath: string, diffInfo?: FileDiffInfo) => void;


/** Which of the git panel's two views is showing, driving both its tab strip and which list it renders. */
export type GitPanelView = 'changes' | 'history';

/** Single-letter git status of a changed file (M, A, D or U), used to pick its label, chip tone and change group. */
export type FileStatusCode = 'M' | 'A' | 'D' | 'U';

/** Payload of the git status endpoint: the current branch plus working-tree paths grouped by status, or the error and `notGitRepository` fields when the project has no usable repository. */
export type GitStatusResponse = {
  branch?: string;
  hasCommits?: boolean;
  modified?: string[];
  added?: string[];
  deleted?: string[];
  untracked?: string[];
  /**
   * Paths with index-side changes — mirrors the real git index. Wire shape only: these are a
   * subset flag over the four groups above, not extra paths, so the panel's changed-file list
   * would double-count them.
   */
  staged?: string[];
  error?: string;
  details?: string;
  /**
   * True when the project directory is not a git repository, which the panel states plainly.
   * It is not an invitation: initialising a repository is a write, and the panel only reads.
   */
  notGitRepository?: boolean;
};

/** Upstream state of the current branch (remote name, ahead/behind counts, up-to-date flag) that the git panel header reads to say how much of this branch the remote already has. */
export type GitRemoteStatus = {
  hasRemote?: boolean;
  hasUpstream?: boolean;
  branch?: string;
  remoteBranch?: string;
  remoteName?: string | null;
  ahead?: number;
  behind?: number;
  isUpToDate?: boolean;
  /**
   * ISO timestamp of the last push from THIS working copy, read off the upstream ref's own reflog
   * (a push records `update by push` there; a fetch records something else, and a push that moved
   * nothing records nothing at all). Null when that reflog holds no push entry — cloned here and
   * never pushed from here, or the entry expired — and absent on the responses for a branch with
   * no upstream, where no push was possible. Never a stand-in for a time the server did not find.
   */
  lastPushedAt?: string | null;
  message?: string;
  error?: string;
};

/**
 * Where the current branch stands against its upstream — ONE fact the git panel decides once
 * (`describeUpstreamPosition`, from the server's own `hasUpstream` / `hasCommits` flags, never
 * from the TYPE of `ahead`) and hands to its header and its Changes view together, so the two
 * cannot disagree. Three of the four kinds are unknowns, and none of them may render as a
 * branch with nothing left to push (design handoff §5: "we don't know" never looks like zero).
 */
export type UpstreamPosition =
  /** The remote-status read failed: nothing about the upstream is known, not even whether there is one. */
  | { kind: 'unread'; reason: string | null }
  /** Nothing has been committed, so nothing could have been pushed — a known zero, not an unknown. */
  | { kind: 'no-commits' }
  /** Commits exist but the branch tracks nothing, so how many are unpushed cannot be counted. */
  | { kind: 'no-upstream' }
  /** The branch tracks `remoteBranch` and is `ahead` commits past it. Only this kind can have a push time to show, so the header reads it from here rather than from a field that is null for three different reasons. */
  | { kind: 'tracked'; ahead: number; remoteBranch: string | null; lastPushedAt: string | null };

/** One commit in the history list, including the parent hashes and ref decorations the commit graph needs to lay out lanes. */
export type GitCommitSummary = {
  hash: string;
  author: string;
  email?: string;
  date: string;
  message: string;
  stats?: string;
  /** Parent commit hashes — drives the History view commit graph. */
  parents?: string[];
  /** Ref decorations, e.g. "HEAD -> main", "origin/main", "tag: v1.0". */
  refs?: string[];
};

/** Unified diff text keyed by commit hash, holding the diffs of commits the History view has opened. */
export type GitDiffMap = Record<string, string>;

/** The `error` and `details` fields any git API response may carry; intersect it with a route's own payload type instead of redeclaring them. */
export type GitApiErrorResponse = {
  error?: string;
  details?: string;
};

/** Pre-computed lane geometry for one row of the history commit graph, telling the graph strip which rails to draw above, through and below that commit's dot. */
export type CommitGraphRow = {
  /** Lane the commit dot sits in. */
  nodeLane: number;
  /** Total lanes visible in this row — determines the strip width. */
  laneCount: number;
  /** A line arrives at the node from the row above (some child expects this commit). */
  hasTopContinuation: boolean;
  /** The node's own lane continues below toward its first parent. */
  hasParentContinuation: boolean;
  /** Extra top lanes that merge into the node (multiple children / branch tips joining). */
  inbound: number[];
  /** Bottom lanes branching out of the node toward its extra parents (merge commits). */
  outbound: number[];
  /** Lanes whose lines pass straight through this row untouched. */
  passThrough: number[];
  /** Every lane still active below this row — rails continue through expanded content. */
  bottomLanes: number[];
};

// ---------------------------

//----------------- GIT DELEGATION ------------

/**
 * How far the delegated `/git` run has visibly got, read off the Bash commands the agent runs
 * — never off its prose. `starting` is the conversation opening, before any command has been
 * seen; the other four are named after the command that proved them, so the card can only
 * claim a step git itself was asked to take.
 */
export type GitDelegationStage = 'starting' | 'read' | 'group' | 'write' | 'push';

/**
 * What the git panel found to be TRUE once the run ended, computed from the panel's own git
 * reads rather than from anything the agent said. `not-pushed` is the one that carries a
 * `GitDelegationReason`; `agent-error` means the run itself broke, so git was never asked.
 */
export type GitDelegationOutcome =
  | 'pushed'
  | 'not-committed'
  | 'not-pushed'
  | 'agent-error'
  /**
   * The socket carrying the run went quiet or dropped, so the panel stopped following it. It
   * claims NOTHING about the push: the run may well have finished in its own conversation, and
   * that is where the reader is sent.
   */
  | 'connection-lost';

/**
 * Why a commit that exists was not pushed, matched against the last tool result the run
 * produced. `unknown` is the honest default — it says commits are waiting and sends the
 * reader to the conversation rather than guessing at a cause.
 */
export type GitDelegationReason =
  | 'rejected'
  | 'protected'
  | 'no-upstream'
  | 'conflict'
  | 'credentials'
  | 'unknown';

/**
 * The whole of what the git panel's "Push my changes" card shows, as one value with three
 * shapes so a finished run cannot be rendered without its receipt.
 *
 * Produced by `useGitDelegation` and consumed by `GitDelegationCard`. The finished shape is a
 * RECEIPT: every number in it was read once, when the run ended, and it does not move
 * afterwards — the live lists above the card are the live view, and the card says how long
 * ago it stopped being one.
 */
export type GitDelegationState =
  /**
   * Nothing is running HERE. `startError` is a press that never became a conversation, and
   * `blockedBySessionId` is the conversation that refused it — a checkpoint already running in
   * another project — so the card can offer a way into it rather than only naming it.
   */
  | { phase: 'idle'; startError: string | null; blockedBySessionId: string | null }
  | {
      phase: 'running';
      /** The repository the run was started from — the only panel that draws this run. */
      projectId: string;
      sessionId: string;
      startedAt: number;
      stage: GitDelegationStage;
    }
  | {
      phase: 'finished';
      projectId: string;
      sessionId: string;
      startedAt: number;
      finishedAt: number;
      outcome: GitDelegationOutcome;
      /** Only `not-pushed` has one; every other outcome leaves it null. */
      reason: GitDelegationReason | null;
      /** Commits this branch gained during the run, newest first, at most five — the receipt lines. */
      commits: GitCommitSummary[];
      /**
       * How many it gained in all, so a list cut at five can say that it was cut — or null when
       * this branch's commits could not be told from the window's, which is not a zero.
       */
      commitCount: number | null;
      /** Commits still waiting on the upstream when the run ended, or null when unknown. */
      ahead: number | null;
      /**
       * How many were already waiting when the button was pressed, or null when that could not
       * be read. It is what makes a receipt for a run that pushed work it did not write — a
       * clean tree that was simply behind — say what it pushed instead of nothing at all.
       */
      aheadWhenStarted: number | null;
    };

// ---------------------------

//----------------- MCP SERVERS ------------

/** The LLM provider whose MCP server configuration is being read or written; use it to key provider-specific MCP capabilities such as supported scopes and transports. */
export type McpProvider = LLMProvider;

/** Where an MCP server definition is stored - the user's global provider config, Claude's project-local config, or a project workspace config - and therefore which config file a read or write targets. */
export type McpScope = 'user' | 'local' | 'project';

/** How a client connects to an MCP server (a stdio subprocess, streamable HTTP, or SSE); use it to decide which connection fields of a server or form apply. */
export type McpTransport = 'stdio' | 'http' | 'sse';

/** A plain string-to-string map used for the MCP environment variables and HTTP headers that are edited as `KEY=value` lines and sent as objects. */
export type KeyValueMap = Record<string, string>;

// Internal MCP shape; `projectId` replaces the legacy `name` field from the
// projectName → projectId migration.
export type McpProject = {
  projectId: string;
  displayName?: string;
  fullPath?: string;
  path?: string;
};

/** One MCP server as it is currently configured for a provider, as returned by the MCP API and rendered in the settings server list. */
export type ProviderMcpServer = {
  provider: McpProvider;
  name: string;
  scope: McpScope;
  transport: McpTransport;
  command?: string;
  args?: string[];
  env?: KeyValueMap;
  cwd?: string;
  url?: string;
  headers?: KeyValueMap;
  envVars?: string[];
  bearerTokenEnvVar?: string;
  envHttpHeaders?: KeyValueMap;
  workspacePath?: string;
  projectName?: string;
  projectDisplayName?: string;
};

/** The complete editable state of the MCP server form, covering the structured connection fields and the raw JSON import text; convert it with createMcpPayloadFromForm before sending it to the API. */
export type McpFormState = {
  name: string;
  scope: McpScope;
  workspacePath: string;
  transport: McpTransport;
  command: string;
  args: string[];
  env: KeyValueMap;
  cwd: string;
  url: string;
  headers: KeyValueMap;
  envVars: string[];
  bearerTokenEnvVar: string;
  envHttpHeaders: KeyValueMap;
  importMode: McpImportMode;
  jsonInput: string;
};

/** The request body sent when creating or updating a provider's MCP server, built from McpFormState so only the fields valid for the chosen transport are included. */
export type UpsertProviderMcpServerPayload = {
  name: string;
  scope: McpScope;
  transport: McpTransport;
  workspacePath?: string;
  command?: string;
  args?: string[];
  env?: KeyValueMap;
  cwd?: string;
  url?: string;
  headers?: KeyValueMap;
  envVars?: string[];
  bearerTokenEnvVar?: string;
  envHttpHeaders?: KeyValueMap;
};

/** Whether the MCP server form is being filled in field by field or pasted in as raw JSON, which selects the form's input mode. */
type McpImportMode = 'form' | 'json';

// ---------------------------

//----------------- PLUGINS ------------

/** An installed CloudCLI plugin's manifest and runtime status (entry point, slot, permissions, enabled and server-running flags); always import this type explicitly from `@/shared/types`, because `Plugin` is also a DOM global and an unimported reference silently resolves to that instead. */
export type Plugin = {
  name: string;
  displayName: string;
  version: string;
  description: string;
  author: string;
  icon: string;
  type: 'react' | 'module';
  slot: 'tab';
  entry: string;
  server: string | null;
  permissions: string[];
  enabled: boolean;
  serverRunning: boolean;
  dirName: string;
  repoUrl: string | null;
};

// ---------------------------

//----------------- PRD EDITOR ------------

/** The PRD document the PRD editor should open, describing either an existing file to load (by path or inline content) or a blank draft to start from. */
export type PrdEditorFile = {
  name?: string;
  path?: string;
  // DB projectId used to resolve the project path when fetching file content.
  projectId?: string;
  content?: string;
  isExisting?: boolean;
};

/** A PRD already stored in a project's TaskMaster docs folder, used to detect filename collisions before saving and to load a previously written PRD. */
export type ExistingPrdFile = {
  name: string;
  content?: string;
  isExisting?: boolean;
  [key: string]: unknown;
};

// ---------------------------

//----------------- PROJECT CREATION WIZARD ------------

/** The one-based index of the step currently shown by the project-creation wizard: 1 configures the workspace, 2 reviews it before creation. */
export type WizardStep = 1 | 2;

/** How the project-creation wizard authenticates a GitHub clone: reuse a 'stored' credential, enter a 'new' token, or use 'none' and rely on public access or an SSH key. */
export type TokenMode = 'stored' | 'new' | 'none';

/** One filesystem directory returned by the browse-filesystem endpoint, used to populate workspace-path autocomplete and the folder browser. */
export type FolderSuggestion = {
  name: string;
  path: string;
  type?: string;
};

/** A stored GitHub token credential as returned by the credentials endpoint, listed so the user can pick which token authenticates a clone. */
export type GithubTokenCredential = {
  id: number;
  credential_name: string;
  is_active: boolean;
};

/** The full set of user-entered values carried across the project-creation wizard's steps, owned by ProjectCreationWizard and passed down to each step. */
export type WizardFormState = {
  workspacePath: string;
  githubUrl: string;
  tokenMode: TokenMode;
  selectedGithubToken: string;
  newGithubToken: string;
};

// ---------------------------

//----------------- PROJECT WORKSPACE ------------

/** The shared WebSocket connection and its send function, threaded through the workspace tree so descendants can exchange live session messages. */
export type RealtimeProps = {
  ws: WebSocket | null;
  sendMessage: (message: unknown) => void;
};

/** Everything the project workspace shell and its regions need from the route: the realtime connection plus the current viewport mode and the router's navigate function. */
export type ProjectWorkspaceShellProps = RealtimeProps & {
  isMobile: boolean;
  navigate: NavigateFunction;
};

/** Which run of the views list a view belongs to; `useWorkspaceViews` stamps it so the rail can draw a hairline between non-empty groups and the palette can keep the same order. */
export type WorkspaceViewGroup = 'chat' | 'tools' | 'plans' | 'house' | 'plugins' | 'foot';

/**
 * One entry of the views list that `useWorkspaceViews` resolves: the rail, the command palette and the phone
 * header all read it, so a view is reached by the same name everywhere. `label` is the rail name (the
 * button's accessible name and the palette's `Go to <label>` row). `icon` is null for a plugin view, which the
 * rail draws as a letter disc. `keywords` are the palette's search words. A count never rides here — badges
 * belong to the rail alone, so a reader of this list does not re-render when a count moves. `hiddenFromNav` is
 * the person's choice to keep the view's link off the rail and the phone drawer: the view stays in this list,
 * so the palette, the header's name for it and its pane all still know it; only the navigation skips it.
 */
export type WorkspaceView = {
  id: AppTab;
  label: string;
  group: WorkspaceViewGroup;
  icon: ComponentType<{ className?: string; strokeWidth?: string | number }> | null;
  keywords: string;
  hiddenFromNav: boolean;
};

/** One row of the command palette's Places group: `key` is its React key, `label` the name after "Go to", `keywords` the words the search also matches, `icon` the glyph drawn before it (none for a plugin's view), and `run` the act the row performs when chosen. ProjectCommandPalette builds the list (the navigation's places first, then the other views); CommandPalette only draws it. */
export type PaletteNavRow = {
  key: string;
  label: string;
  keywords: string;
  icon?: ComponentType<{ className?: string }>;
  run: () => void;
};

/**
 * A group of the command palette that is not a list the palette builds itself: a `heading` and its rows, each a full `label`
 * (drawn as given, with no "Go to"), the `keywords` the search also matches, the `icon` drawn before it and the act `run` when
 * chosen. The workspace hands the palette Kaylee's group this way, so the palette knows nothing of what she is or what opening her does.
 */
export type PaletteGroup = {
  heading: string;
  rows: Array<{
    key: string;
    label: string;
    keywords: string;
    icon: ComponentType<{ className?: string }>;
    run: () => void;
  }>;
};

// ---------------------------

//----------------- PROVIDER AUTHENTICATION ------------

/** Sign-in state of one LLM provider CLI - whether it is authenticated, the account email and method, plus in-flight loading and error state - polled by the provider-auth module and rendered by the settings and onboarding account views. */
export type ProviderAuthStatus = {
  authenticated: boolean;
  email: string | null;
  method: string | null;
  error: string | null;
  loading: boolean;
};

/** The authentication state of every CLI provider at once, keyed by LLMProvider, so onboarding and settings can render each provider's connected, loading and error state from one object returned by useProviderAuthStatus. */
export type ProviderAuthStatusMap = Record<LLMProvider, ProviderAuthStatus>;

// ---------------------------

//----------------- SETTINGS ------------

/** The per-provider agent context the agents settings tab builds once and hands to each of its sections. */
export type AgentContextByProvider = Record<AgentProvider, AgentContext>;

/** The per-provider data the agents settings tab hands to its sections: that provider's auth status and the callback that starts its login flow. */
export type AgentContext = {
  authStatus: ProviderAuthStatus;
  onLogin: () => void;
  /** Claude only: authorizes Claude Design — a second, separate claude.ai grant that changes no account credential — in the same embedded terminal. Absent for every other provider, and its absence is what keeps the row off their account pane. */
  onDesignLogin?: () => void;
};

/** Identifier of a top-level section in the settings dialog; use it whenever a tab is stored, compared or requested so deep links, the sidebar and the command palette all agree on the same set of names. */
export type SettingsMainTab = 'agents' | 'appearance' | 'git' | 'api' | 'voice' | 'tasks' | 'browser' | 'notifications' | 'plugins' | 'updates' | 'about';

/** The coding-agent CLI a settings screen is configuring, aliasing LLMProvider so agent-scoped settings read as being about an agent rather than a chat model. */
export type AgentProvider = LLMProvider;

/** One category of per-agent configuration in the agents settings tab (account, permissions, MCP servers or skills); use it to key which panel the tab renders. */
export type AgentCategory = 'account' | 'permissions' | 'mcp' | 'skills';

/** How much Codex may do without asking, from prompting on every edit to bypassing permission checks entirely; persisted as the Codex agent's permission setting. */
export type CodexPermissionMode = 'default' | 'acceptEdits' | 'bypassPermissions';

/** A project as the settings dialog needs it - a required identifier in `name` plus optional display name and paths - passed down to the MCP and skills panels so they can scope configuration to a project. */
export type AgentSettingsProject = {
  name: string;
  displayName?: string;
  fullPath?: string;
  path?: string;
  /** The project's folder is gone from this machine; Settings' default-project picker leaves it out. */
  isFolderMissing?: boolean;
};

/** Claude's persisted permission settings: the allowed and disallowed tool patterns and whether permission prompts are skipped; read and written as one unit by the settings controller. */
export type ClaudePermissionsState = {
  allowedTools: string[];
  disallowedTools: string[];
  skipPermissions: boolean;
  /** How edits happen. The ONE store the composer chip and this tab both read and write. */
  permissionMode?: PermissionMode;
};

/** The user's notification settings, grouped into delivery channels (in-app, web push, desktop, sound) and the events that trigger them; mirrors the payload of the notification preferences API. */
export type NotificationPreferencesState = {
  channels: {
    inApp: boolean;
    webPush: boolean;
    desktop: boolean;
    sound: boolean;
  };
  events: {
    actionRequired: boolean;
    stop: boolean;
    error: boolean;
    /** The usage-limit family: limit reached, reset, warning, overage, out of credits. */
    limits: boolean;
    /** Background work that finished after its turn ended: a wait or a subagent returning. Off by default. */
    background: boolean;
  };
};

/** The ntfy phone-push settings as a client is allowed to see them: the topic masked to its first and last two characters and the access token reduced to whether one is stored, never the credentials themselves; rendered by the notifications settings card. */
export type NtfySettingsView = {
  configured: boolean;
  enabled: boolean;
  serverUrl: string;
  topicMasked: string | null;
  hasToken: boolean;
  longRunMinutes: number;
  appUrl: string | null;
};

/** One ntfy settings save. Every field is optional and an absent one keeps what is stored — which is how a form that never shows the access token cannot erase it; `''` or `null` clears it deliberately. Sent by the notifications settings card. */
export type NtfySettingsInput = {
  serverUrl?: string;
  topic?: string;
  token?: string | null;
  longRunMinutes?: number;
  enabled?: boolean;
  appUrl?: string | null;
};

/** Cursor's persisted permission settings: the allowed and disallowed command patterns and whether permission prompts are skipped; read and written as one unit by the settings controller. */
export type CursorPermissionsState = {
  allowedCommands: string[];
  disallowedCommands: string[];
  skipPermissions: boolean;
  /** How edits happen. The ONE store the composer chip and this tab both read and write. */
  permissionMode?: PermissionMode;
};

// ---------------------------

//----------------- USER PREFERENCE STORE ------------

/**
 * One entry of an ENTRY-LISTED preference's list: a bare key (a card fold, `darc:restorly`), or a
 * record carrying its key as `name` and whatever else the list's entries hold (a hide's `at`, a card's
 * `rank`, a roadmap's seen stamp `{ name, at }`). The key is what a patch addresses it by; the other
 * fields are the list's own, which is why a literal entry may name them.
 */
export type PreferenceListEntry = string | { name: string; [field: string]: unknown };

/**
 * What ONE write changes in an entry-listed preference (`dispatcher`, `roadmapSeen`, `filesPins`): per list, per entry key, the
 * entry that key now holds, or `null` for gone. An entry the patch does not name stands untouched,
 * on this device and on the server alike. That is the whole point: a device's copy of the document is
 * only read at sign-in, so a write that sent the whole document erased every entry another device
 * had written since. Built by `hiddenPlans.ts` and `useCardFold.ts`, handed to
 * `writeUserPreferenceEntries` (`userSettings.ts`).
 */
export type PreferenceEntryPatch = Record<string, Record<string, PreferenceListEntry | null>>;

// ---------------------------

//----------------- SETTINGS CREDENTIALS ------------

/** One stored CloudCLI API key as the server returns it, in snake_case, including its masked key, creation and last-used timestamps and active flag; render it, do not rebuild it. */
export type ApiKeyItem = {
  id: string;
  key_name: string;
  api_key: string;
  created_at: string;
  last_used?: string | null;
  is_active: boolean;
};

/** A freshly issued API key in camelCase, the only time the full secret is available; show it once and then fall back to the stored ApiKeyItem. */
export type CreatedApiKey = {
  id: string;
  keyName: string;
  apiKey: string;
  createdAt?: string;
};

/** One stored GitHub credential as the server returns it, in snake_case, carrying its name, optional description, creation timestamp and active flag - never the token itself. */
export type GithubCredentialItem = {
  id: string;
  credential_name: string;
  description?: string | null;
  created_at: string;
  is_active: boolean;
};

// ---------------------------

//----------------- SHELL ------------

/** Handle returned when touch text-selection is installed on an xterm terminal; call updateHandles after the terminal reflows and dispose when tearing the terminal down. */
export type MobileTerminalSelectionManager = {
  dispose: () => void;
  updateHandles: () => void;
};

// ---------------------------

//----------------- SIDEBAR ------------

/** The complete project-list state and callback bundle the sidebar assembles once and threads down through its project list, project rows and session rows. */
export type SidebarProjectListProps = {
  projects: Project[];
  filteredProjects: Project[];
  selectedProject: Project | null;
  selectedSession: ProjectSession | null;
  isLoading: boolean;
  loadingProgress: LoadingProgress | null;
  /** Whether a project's session list is open in the tab on screen (the Running tab keeps its own collapses). */
  isProjectExpanded: (projectId: string) => boolean;
  activeRename: ActiveSidebarRename | null;
  initialSessionsLoaded: Set<string>;
  currentTime: Date;
  deletingProjects: Set<string>;
  tasksEnabled: boolean;
  mcpServerStatus: MCPServerStatus;
  getProjectSessions: (project: Project) => SessionWithProvider[];
  onLoadMoreSessions: (projectId: string) => void;
  loadingMoreProjects: Set<string>;
  activeSessions: ReadonlySet<string>;
  attentionSessionIds: ReadonlySet<string>;
  isProjectStarred: (projectId: string) => boolean;
  onRenameDraftChange: (draft: string) => void;
  onToggleProject: (projectId: string) => void;
  onProjectSelect: (project: Project) => void;
  onToggleStarProject: (projectId: string) => void;
  onStartEditingProject: (project: Project) => void;
  onCancelEditingProject: () => void;
  onSaveProjectName: (projectId: string, nextName: string) => void;
  onDeleteProject: (project: Project) => void;
  onSessionSelect: (session: SessionWithProvider, projectName: string) => void;
  onDeleteSession: (sessionId: string, sessionTitle: string) => void;
  /** Branches a session into an independent one. Rows hide it for providers that cannot. */
  onForkSession?: (session: SessionWithProvider) => void;
  onNewSession: (project: Project) => void;
  onStartEditingSession: (projectId: string, sessionId: string, initialName: string) => void;
  onCancelEditingSession: () => void;
  onSaveEditingSession: (projectName: string, sessionId: string, summary: string, provider: LLMProvider) => void;
  /** The project whose session list is in bulk-selection mode and the rows ticked in it, or null while no list is selecting. */
  sessionSelection: SidebarSessionSelection | null;
  /** Enters bulk-selection mode for one project, or replaces its ticked rows (used by "Select all" and "Clear"). */
  onSetSessionSelection: (selection: SidebarSessionSelection) => void;
  /** Ticks or unticks one row; takes the owning projectId so a memoized row can bind itself without a per-row closure. */
  onToggleSessionSelected: (projectId: string, sessionId: string) => void;
  /** Leaves bulk-selection mode, discarding the ticked rows. */
  onCancelSessionSelection: () => void;
  /** Opens the bulk close/delete confirmation for the ids the list resolved as still deletable. */
  onDeleteSelectedSessions: (sessionIds: string[]) => void;
  t: TFunction;
};

/** The ordering applied to the project list, either alphabetically by name or by most recent activity, persisted alongside the user's appearance settings. */
export type ProjectSortOrder = 'name' | 'date';

/** Which list the sidebar is currently showing: projects, conversation search results, running sessions or archived items. */
export type SidebarSearchMode = 'projects' | 'conversations' | 'running' | 'archived';

/** A Project narrowed to the archived state so archived entries can be listed and restored without being mistaken for active projects. */
export type ArchivedProjectListItem = Project & { isArchived: true };

/** A ProjectSession whose LLM provider has been resolved into the required __provider field, so list rendering never has to re-derive it. */
export type SessionWithProvider = ProjectSession & {
  __provider: LLMProvider;
};

/** One archived session as returned by the archive API, carrying its own project identity because the owning project may itself be archived. */
export type ArchivedSessionListItem = {
  sessionId: string;
  provider: LLMProvider;
  projectId: string | null;
  projectPath: string | null;
  projectDisplayName: string;
  sessionTitle: string;
  createdAt: string | null;
  updatedAt: string | null;
  lastActivity: string | null;
  isProjectArchived: boolean;
};

/**
 * The subset of archived-session fields needed to render a recent-conversations row and reopen the session it points at.
 * `icon` is the chat's chosen icon name, or null for the default; `unread` means its last run finished while it was not on screen and it has not been on screen since;
 * `pinned` means he pinned the chat: the list draws it first, marks it, and the sleep-time auto-close leaves it open.
 */
export type RecentConversationListItem = Pick<
  ArchivedSessionListItem,
  'sessionId' | 'provider' | 'projectId' | 'projectDisplayName' | 'sessionTitle' | 'lastActivity'
> & {
  icon: string | null;
  unread: boolean;
  pinned: boolean;
  /** The colour he marked the chat with from its menu, or null for no mark. Absent from a server older than the column. */
  highlight?: string | null;
};

/** The four marks a simple-list chat can draw, by name. */
export type SimpleChatMark = 'awaitingInput' | 'unread' | 'running' | 'subagents';

/**
 * How the sessions home lays its chats out: `board`, a column per folder side by side, each chat a tile with its title; `list`, the
 * compact view, the same folders one under another, each chat one line with no tile that says its state in words, its project and
 * when it last moved; `column`, the list as it stands in the narrow column beside an open chat (`ChatDesk`), each chat a small mark of
 * its state, its title whole, a short age, and under the title its state in words only while it works or waits, with its helpers'
 * dots. The home's is chosen by its head switch and kept on the device; read by the sidebar module's `SessionsBoard`, `BoardFolder`
 * and `BoardChatRow`.
 */
export type SessionsBoardView = 'board' | 'list' | 'column';

/** One top-level row of the simple list as the feed's `layout` spells it: a chat by its id, or a folder with its chats' ids in order. */
export type SimpleListLayoutItem =
  | { kind: 'chat'; sessionId: string }
  | { kind: 'folder'; folderId: string; name: string; collapsed: boolean; sessionIds: string[] };

/** A folder as the sidebar holds it: its chats whole and in order, folded or not. */
export type SimpleListFolder = { folderId: string; name: string; collapsed: boolean; chats: RecentConversationListItem[] };

/** One top-level row of the simple list as the sidebar holds it: a chat in no folder, or a folder. */
export type SimpleListItem =
  | { kind: 'chat'; chat: RecentConversationListItem }
  | { kind: 'folder'; folder: SimpleListFolder };

/** Names one row of the simple list: a chat by its session id, a folder by its folder id. */
export type SimpleListItemRef = { kind: 'chat' | 'folder'; id: string };

/** Where a row lands: the container (a folder's id, or null for the top level) and the row it sits directly after (null = first in that container). */
export type SimpleListPosition = { folderId: string | null; after: SimpleListItemRef | null };

/** Where the pointer says a carried row would land, before it is turned into a position: on a drawn row's edge, into a folder's header, or past the last row. */
export type SimpleListDropTarget =
  | { at: 'row'; item: SimpleListItemRef; edge: 'before' | 'after' }
  | { at: 'into'; folderId: string }
  | { at: 'end' };

/** The handlers and the hold-lift marker the simple list's carry (`useSimpleChatDrag`) hands every chat row and folder header: spread whole on the row's root element. */
export type SimpleListDragProps = Pick<HTMLAttributes<HTMLElement>, 'onPointerDown' | 'onClickCapture' | 'onDragStart'> & { 'data-hold-lift'?: '' };

/**
 * The rename the sidebar currently has open, if any.
 *
 * One value rather than two id/draft pairs, so a project and a session cannot
 * both be mid-rename, and rows can be handed a resolved `isEditing` instead of
 * the raw id — a keystroke then only invalidates the row being renamed.
 *
 * A session rename carries the project that owns it so SidebarProjectList can
 * decide in O(1) which project row the draft belongs to. Without it every row
 * has to be handed the whole value and a keystroke invalidates all of them.
 */
export type ActiveSidebarRename =
  | { target: 'project'; id: string; draft: string }
  | { target: 'session'; id: string; projectId: string; draft: string };

/**
 * The sidebar's pending delete confirmation. One value rather than a pair of
 * nullable states, so a project dialog and a session dialog cannot both be
 * open — they are portalled at the same z-index and would stack. The project
 * variant carries the session count the dialog warns with, and the `sessions`
 * variant the ids of a bulk delete, resolved when the dialog was opened.
 */
export type PendingSidebarDeletion =
  | { kind: 'project'; project: Project; sessionCount: number }
  | { kind: 'session'; sessionId: string; sessionTitle: string; isArchived: boolean }
  | { kind: 'sessions'; sessionIds: string[] };

/**
 * The sessions ticked for a bulk action, scoped to the one project whose list
 * is in selection mode. Scoping it keeps a delete from mixing rows of two
 * projects, and lets every other project row be handed a constant `null`.
 */
export type SidebarSessionSelection = {
  projectId: string;
  sessionIds: ReadonlySet<string>;
};

/** Whether a TaskMaster MCP server is present and configured for a project, or null while that status is still unknown. */
export type MCPServerStatus = {
  hasMCPServer?: boolean;
  isConfigured?: boolean;
} | null;

// Retained as `name` for backwards compatibility with existing settings
// consumers; the value is populated from `projectId` by normalizeProjectForSettings.
export type SettingsProject = {
  name: string;
  displayName: string;
  fullPath: string;
  path?: string;
  isFolderMissing?: boolean;
};

/** How the session picker's list stands: `ready` draws its rows, `loading` draws placeholders while the simple list's first page is in flight, `error` says the list could not be read. The project tree is always `ready`. */
export type SessionPickerStatus = 'ready' | 'loading' | 'error';

/**
 * One conversation as the session picker draws it, whichever list it came from. The picker's rows
 * are built from this and never from a `ProjectSession` or a `RecentConversationListItem`, so the
 * two lists the sidebar holds (the project tree and the simple list) reach the same row.
 * `title` is already named by the sidebar's own rule; the marks are the three session-id sets the
 * sidebar's rows read, resolved for this one row.
 */
export type SessionPickerRow = {
  sessionId: string;
  title: string;
  provider: LLMProvider;
  projectId: string | null;
  /** The project's name, drawn under the title where the row stands alone (the simple list); null under a project heading, which already says it. */
  projectName: string | null;
  /** What sets the project apart from another of the same name, drawn beside `projectName` in muted text (`projectNameHints`); null when the name is its own or the row has no `projectName`. */
  projectNameHint: string | null;
  /** The simple list's chosen icon name; null draws the default glyph. */
  icon: string | null;
  isRunning: boolean;
  /** A question or permission prompt waits on the reader. */
  isAwaitingInput: boolean;
  isSubagentRunning: boolean;
  /** The last run finished while the chat was out of sight; only the simple list's server feed knows it. */
  unread: boolean;
};

/**
 * One block of the session picker's list, in the reader's order. The simple list is a single block
 * with no heading; the project tree is one block per project, headed by the project's name, with
 * its loaded sessions newest first. A project with no sessions is a block with no rows, and the
 * picker says so under its heading.
 */
export type SessionPickerGroup = {
  key: string;
  /** The project's display name; null for the simple list's one block. */
  heading: string | null;
  rows: SessionPickerRow[];
};

/** The session ids that wear a mark in the picker's rows: running, waiting on an answer, subagents still running. The sidebar reads the same three sets from SessionProtectionContext for its own rows. */
export type SessionPickerMarks = {
  running: ReadonlySet<string>;
  awaitingInput: ReadonlySet<string>;
  subagentRunning: ReadonlySet<string>;
};

// ---------------------------

//----------------- SIDEBAR SEARCH ------------

/** Full result set of a conversation search, combining per-project message matches, session-title matches, the total match count and the query that produced them. */
export type ConversationSearchResults = {
  results: ConversationProjectResult[];
  titleResults: SessionTitleSearchResult[];
  totalMatches: number;
  query: string;
};

/** Progress of an in-flight conversation search, reported as the number of projects scanned out of the total so the UI can show how far the scan has got. */
export type SearchProgress = {
  scannedProjects: number;
  totalProjects: number;
};

/** One session whose title matched a conversation search, carrying enough project and session identity to open that session directly. */
export type SessionTitleSearchResult = {
  sessionId: string;
  provider: string;
  projectId: string | null;
  projectDisplayName: string;
  sessionTitle: string;
  lastActivity: string | null;
};

/** All conversation matches found inside a single project during a search, grouped so the results can be rendered under one project heading. */
export type ConversationProjectResult = {
  // Emitted by the provider search service so the sidebar can map a
  // match back to the Project in its current state by projectId.
  projectId: string | null;
  projectName: string;
  projectDisplayName: string;
  sessions: ConversationSession[];
};

/** One session within a ConversationProjectResult, pairing the session's summary with the individual message matches found in it. */
type ConversationSession = {
  sessionId: string;
  sessionSummary: string;
  provider?: string;
  matches: ConversationMatch[];
};

/** A single matching message from a conversation search, holding the author role, the surrounding snippet and the ranges to highlight inside that snippet. */
type ConversationMatch = {
  role: string;
  snippet: string;
  highlights: SnippetHighlight[];
  timestamp: string | null;
  provider?: string;
  messageUuid?: string | null;
};

/** A start/end character range within a search-result snippet that should be visually marked as the matched text. */
type SnippetHighlight = {
  start: number;
  end: number;
};

// ---------------------------

//----------------- PROVIDER SKILLS ------------

/** The LLM provider whose skills are being listed, uploaded or deleted; use it to target the provider-specific skills endpoints. */
export type SkillsProvider = LLMProvider;

/** Where a skill was discovered - the user's home directory, a project, a plugin, the repository, an admin location, or the built-in system set - used to group, order and label skills and to decide whether one can be deleted. */
export type SkillsScope = 'user' | 'project' | 'plugin' | 'repo' | 'admin' | 'system';

/** A project workspace whose skills can be listed or added to, identified by `projectId` with optional display name and path; passed into the skills settings UI as the list of selectable project scopes. */
export type SkillsProject = {
  projectId: string;
  displayName?: string;
  fullPath?: string;
  path?: string;
};

/** One skill available to a provider, carrying its slash command, description, originating scope and source path plus the owning plugin or project when it came from one. */
export type ProviderSkill = {
  provider: SkillsProvider;
  name: string;
  description: string;
  command: string;
  scope: SkillsScope;
  sourcePath: string;
  pluginName?: string;
  pluginId?: string;
  projectDisplayName?: string;
  projectPath?: string;
};

/** One skill to upload, holding its SKILL.md content, the directory and file names to write it under, and any accompanying base64-encoded support files. */
export type ProviderSkillCreateEntryPayload = {
  content: string;
  directoryName?: string;
  fileName?: string;
  files?: Array<{
    relativePath: string;
    content: string;
    encoding: 'base64';
  }>;
};

// ---------------------------

//----------------- TASK MASTER ------------

/** Identifier of a TaskMaster task or subtask, which TaskMaster may emit as either a number or a string. */
export type TaskId = string | number;

/** One task as returned by TaskMaster, including its status, priority, dependencies, implementation details and nested subtasks. */
export type TaskMasterTask = {
  id: TaskId;
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  details?: string;
  testStrategy?: string;
  parentId?: TaskId;
  dependencies?: TaskId[];
  subtasks?: TaskMasterTask[];
  createdAt?: string;
  updatedAt?: string;
  [key: string]: unknown;
};

/** A minimal pointer to a task, used by callbacks that only need its id and title rather than the full task record. */
export type TaskReference = {
  id: TaskId;
  title?: string;
  [key: string]: unknown;
};

/** A task handed to a click handler, which may be either a complete TaskMasterTask or a lightweight TaskReference. */
export type TaskSelection = TaskMasterTask | TaskReference;

/** A product-requirements document in a project's TaskMaster directory, used both for listing PRDs and for editing their content. */
export type PrdFile = {
  name: string;
  content?: string;
  isExisting?: boolean;
  modified?: string;
  created?: string;
  path?: string;
  size?: number;
  [key: string]: unknown;
};

/** The TaskMaster section of a project record, describing whether the project has been initialised and the status metadata TaskMaster reports for it. */
export type TaskMasterProjectInfo = {
  hasTaskmaster?: boolean;
  status?: string;
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
};

/** A Project augmented with the flattened TaskMaster fields (configured flag, status and task counts) that the task board and its callers read directly. */
export type TaskMasterProject = Project & {
  taskMasterConfigured?: boolean;
  taskMasterStatus?: string;
  taskCount?: number;
  completedCount?: number;
  taskmaster?: TaskMasterProjectInfo;
};




/** The layout the task board is currently rendering: kanban columns, a flat list, or a grid. */
export type TaskBoardView = 'kanban' | 'list' | 'grid';

/** The task field the board is currently sorted by. */
export type TaskBoardSortField = 'id' | 'title' | 'status' | 'priority' | 'updated';

/** The direction of the task board's current sort, ascending or descending. */
export type TaskBoardSortOrder = 'asc' | 'desc';

/** One column of the kanban board, pairing its status with the tasks that belong to it. */
export type TaskKanbanColumn = {
  id: string;
  title: string;
  status: string;
  tasks: TaskMasterTask[];
};

/** A TaskMaster task's lifecycle state; the known values are enumerated and the string fallback tolerates statuses added by newer TaskMaster releases. */
type TaskStatus =
  | 'pending'
  | 'in-progress'
  | 'done'
  | 'review'
  | 'blocked'
  | 'deferred'
  | 'cancelled'
  | string;

/** A TaskMaster task's priority; high, medium and low are the known values and the string fallback tolerates anything else TaskMaster emits. */
type TaskPriority = 'high' | 'medium' | 'low' | string;

// ---------------------------

//----------------- CLAUDE ACCOUNT CONTRACTS ------------
// The client mirror of the server's own contracts (`server/shared/types.ts` § CLAUDE ACCOUNT
// CONTRACTS), which is where each field is documented against the module's behaviour. The notes here
// are the half a SCREEN has to get right: which unit a number is in, and what "unknown" looks like.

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
 * whether there is a picture, never whether the request worked. The panel branches on it; with
 * `reachable: true` every field is the door's own.
 */
export type ClaudeAccounts =
  | ({ reachable: true } & ClaudeAccountsPicture)
  | { reachable: false; reason: string };

/**
 * One usage window as the meter measured it.
 * `percent: null` is "no reading" (em-dash, empty track); `0` is a REAL reading and says
 * "0% used". `rolled: true` is the server's mark that the reading predates a reset that has
 * passed: its percent describes a closed window, and the client draws the window that began at the
 * reset instead (`windowPastReset`). `severity` is present only when the vendor flagged the window, and
 * may only ESCALATE a meter's tone: a flagged window can read a comfortable 12 % and still
 * mean an account lock.
 */
export type ClaudeUsageWindow = { key: string; label: string; percent: number | null; resetsAt: string | null; rolled?: boolean; severity?: string };

/**
 * The pacer's projection for the account in use, in PERCENT as the usage route converts it
 * (`usage.pace`): the week's used and projected figures and the ceiling the pacer holds new
 * starts under. `null` on any figure the pacer could not give. `words` is the dispatcher's own
 * one sentence for the This week meter's caption. The key is ABSENT on a reading with no pace
 * (an older server, or a pacer that could not read the window), and an absent pace draws the
 * meters exactly as they were drawn before it existed.
 */
export type ClaudeUsagePace = {
  used7: number | null;
  projected7: number | null;
  ceiling7: number | null;
  words: string;
};

/**
 * Usage as the meter last measured it.
 * `checkedAt` and `staleSince` are epoch SECONDS — multiply by 1000 before `new Date`, like every
 * stamp the account door sends. With `reachable: false` the `reason`
 * is the route's own word (`unreachable`); with `reachable: true`
 * it is the meter's — `''` healthy, `pending` a poll in flight (reading, not broken), otherwise
 * the cause of a degraded reading.
 *
 * `account` is the digest of the login these figures were read from (`liveAccountDigest()`), so the
 * panel can tell whether they belong to the account in use; `''` is "could not be told". An expired
 * sign-in token is renewed before anything is sent; one that could not be renewed, or that the CLI cleared, is degraded `expired`,
 * and a login file that cannot be read is degraded `credentials`.
 */
export type ClaudeUsage =
  | { reachable: true; windows: ClaudeUsageWindow[]; account?: string; degraded: boolean; reason: string; staleSince: number | null; checkedAt: number; /** The pacer's projection, in percent, when the route attached one; absent draws no tick, no mark and no caption. */ pace?: ClaudeUsagePace }
  | { reachable: false; reason: string };

// ---------------------------

//----------------- MEMORY INTAKE CONTRACTS ------------
// The client mirror of `server/shared/types.ts` § MEMORY INTAKE CONTRACTS, where every field is
// documented against the memory lane's behaviour; a change to either shape belongs in both files at once.

/**
 * One row of a memory-intake list: enough to decide on, never enough to read. One lean shape serves
 * BOTH lists, so `status` says which one the row came back under — `pending` in the review queue,
 * `approved` on the filed list — and `assertedPath` is set only on an approved row.
 * `refusal` is the cap guard's own words about the last refused approve — the card is STILL
 * pending, so the row renders that text, and because the row records it the text survives a
 * refresh and reaches every other tab too.
 * `sessionId` is the APP session id of the chat that proposed the memory — the staging's unverified
 * provenance column, resolved on the server, display only: a list may mark a row as this chat's,
 * and nothing gates on it. `null` when the staging supplied none.
 */
export type MemoryCandidateLean = { id: string; name: string; target: string; project: string | null; status: string; source: string | null; assertedPath: string | null; refusal: string | null; createdAt: string | null; reviewedAt: string | null; sessionId: string | null };

/**
 * One candidate read whole — fetched only for the row a person actually expanded.
 * `body`, `rationale` and `indexLine` are operator-authored free text: each reaches the DOM as
 * a text node, never as markdown and never as markup, however much like markdown it looks.
 * `sessionId` is inherited from the lean row rather than declared here, so a card read whole and
 * the same card in a list can never disagree about which chat proposed it.
 */
export type MemoryCandidateFull = MemoryCandidateLean & { body: string; indexLine: string | null; rationale: string | null };

/**
 * One memory list — the review queue, or the filed memories when the read asked for them — or the
 * calm reason there is none; a read never fails.
 * `reachable: false` is NOT "nothing left": the list is empty and the panel
 * says the queue could not be read in words. It must never render as "All filed".
 */
export type MemoryPending =
  | { reachable: true; candidates: MemoryCandidateLean[] }
  | { reachable: false; reason: string };

/**
 * One candidate read by id, or the calm reason there is none.
 * `candidate: null` means ONE thing: no row carries that
 * id. A card reviewed elsewhere is NOT null — the by-id read has no status filter
 * — it reads WHOLE, with `status` saying `approved` or `rejected`.
 * Both cases render `memory.gone`: the screen's words for "no longer waiting", never an error.
 */
export type MemoryCandidateRead =
  | { reachable: true; candidate: MemoryCandidateFull | null }
  | { reachable: false; reason: string };

/**
 * What one review answered, in the terms the screen has to say back.
 * `refused` is a 422 carrying the service's OWN text verbatim, so the row can show what to trim and
 * the card stays pending; `gone` is a 404 (reviewed elsewhere); `unreachable` is a 5xx or a
 * thrown fetch, and it alone is a fault.
 */
export type MemoryReviewOutcome =
  | { kind: 'filed' }
  | { kind: 'discarded' }
  | { kind: 'refused'; reason: string }
  | { kind: 'gone' }
  | { kind: 'unreachable'; reason: string };

// ---------------------------

//----------------- ONE WRITE'S VERDICT ------------
// What `attemptWrite` in `src/shared/api.ts` answers, for the writers that raise their own toast.

/** One write's verdict: `landed` with the response (a 2xx), or not landed with the server's own sentence and `error.code` (each `null` when it sent none, or when no answer came at all). Never thrown — the caller decides what a miss costs. */
export type WriteAttempt = { landed: true; response: Response } | { landed: false; sentence: string | null; code: string | null };

// ---------------------------

//----------------- NOTES ------------
// The client mirror of `server/shared/types.ts` § NOTES, where the same shapes are stated for the
// wire. A change to either shape belongs in both files at once.

/** One note as the wire carries it: a card a person wrote. `createdAt` orders the list and never moves; `updatedAt` is the last save. Both are ISO-8601 UTC with milliseconds. The account it belongs to never leaves the server. */
export type Note = { id: string; title: string; description: string; createdAt: string; updatedAt: string };

/** What the two writes take: the whole of both fields, never a patch. It is also the shape of a draft, and both fields are the writer's own text, drawn as text nodes. */
export type NoteInput = { title: string; description: string };

/** The order a note save carries (the `Save-Order` header): `writer` names this tab, `seq` counts its sends from 1. The server refuses to write a save whose `seq` is not above one it already applied from the same writer — an older text arriving late. Mirror of the server's `SaveOrder`. */
export type SaveOrder = { writer: string; seq: number };

/** What a card says quietly about its own saving: `saving` while typed text is waiting for or on its way to the server, `saved` once the newest text has landed, `titleNeeded` while a title is missing and nothing can be sent. A card with no entry says nothing. */
export type NoteSaveStatus = 'saving' | 'saved' | 'titleNeeded';

/** How one card's autosave ended: `saved` — the newest text is on the server; `blocked` — the title draws as nothing, so nothing was sent and the last saved version stands; `failed` — the server or the network refused, the text is kept and the toast has been raised. */
export type NoteSaveOutcome = 'saved' | 'blocked' | 'failed';

// ---------------------------

//----------------- FOLLOWUPS ------------
// The client mirror of `server/shared/types.ts` § FOLLOWUPS, where the same shapes are stated for the
// wire. A change to either shape belongs in both files at once.

/** One item a chat keeps open for the person: a `next` step (a question put, an offer waiting, a step put off) or a known `gap` (something untested, unhandled or risky that was left). `state` is `open` until it is settled; `closedBy` says who settled it — the chat's own command (`chat`), the person ticking it in the widget (`user`), or the house itself (`completion`: it closed the item when the feature, task or epic it named finished, which `closedFor` names — `<feature>`, `<feature>/<task key>` or `epic:<epic>`) — and is `null` while open. `closedFor` is `null` unless `closedBy` is `completion`. All stamps are ISO-8601 UTC with milliseconds; `doneAt` is `null` while open (on a `completion` it is the stamp of the finish). The chat and the account it belongs to never ride the item. */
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

/** The frame the server sends to every open socket after a chat's followups moved. It names the chat by its APP session id under `appSessionId` (never `sessionId`, which would raise the chat's unread mark); the widget re-reads when the id is its own chat's. */
export type FollowupsChangedEvent = { kind: 'followups_changed'; appSessionId: string; at: number };

/** Sent to every open socket after a chat's panel changed: a thing shown, a new version of it, or the panel cleared. It names the chat by its APP session id under `appSessionId` (never `sessionId`, which would raise the chat's unread mark), and nothing else: a panel of that chat reads its versions again. */
export type SessionPanelChangedEvent = { kind: 'session_panel_changed'; appSessionId: string; at: number };

//----------------- SESSION PANEL ------------
// The session panel's wire shapes, read by `src/modules/session-panel/` and mirrored field-for-field from
// `server/shared/types.ts` § SESSION PANEL. A change to either shape belongs in both files at once.
/** The four kinds of thing a chat can put on its panel: a `diagram` (mermaid source), a `picture` (an http(s) address, or an image file on this box), a `page` (an http(s) address drawn in a frame) and a `widget` (an HTML body run in the sandboxed widget frame, a page the chat wrote itself). */
export type SessionPanelKind = 'diagram' | 'picture' | 'page' | 'widget';
/** One version of what a chat's panel shows, without its body: its never-reused `id` (what the transcript's mark points at), the `version` number a reader sees (from 1 for each chat, starting again after a clear), its `kind`, its `title` and when it was shown. The list a panel reads is these, oldest first; the newest is what the panel shows. */
export type SessionPanelVersionHead = { id: number; version: number; kind: SessionPanelKind; title: string; createdAt: string };
/** One version whole: its head and its `body` (mermaid source, an address, a path of a picture on this box, or an HTML body, by `kind`). `pictureIsFile` is true for a picture kept as a file on this box, which a reader's browser gets from the panel's own door and never by its path. */
export type SessionPanelVersion = SessionPanelVersionHead & { body: string; pictureIsFile: boolean };
/** What `panel show` and `panel update` carry before the service judges them: `kind` and `title` may be left out of an update, which keeps the ones showing. */
export type SessionPanelInput = { kind: SessionPanelKind | null; title: string | null; body: string };

// ---------------------------

//----------------- CERBERUS STATUS VOCABULARY ------------
// How the Cerberus tab draws a status. The one table that fills it is
// `src/modules/cerberus/utils/cerberusStatus.ts`, and the marks that paint it are
// `src/modules/cerberus/StatusMarks.tsx`. Nothing else in the tab decides a status's tone, icon or shape.

/**
 * The shape of a status's minute cell. The shape carries the status alongside its colour, with the
 * word in the mark's tooltip (MAN-578):
 * - `soft`: the tone's wash with no edge. Passing.
 * - `outline`: the wash inside the tone's edge. Close to the limit.
 * - `solid`: filled with the tone's dot. Failing and refused.
 * - `flat`: a plain grey fill with no edge, a clear lightness step from the passing wash (darker in
 *   light, lighter in dark), so the two stay apart in greyscale and to a colour-blind reader. Not enabled.
 * - `dashed`: an empty dashed edge, a minute with no reading. No result and paused.
 * - `surface`: the raised neutral ground inside an edge. Muted.
 */
export type CerberusCellShape = 'soft' | 'outline' | 'solid' | 'flat' | 'dashed' | 'surface';

// ---------------------------

//----------------- CERBERUS WRITE INPUTS ------------
// What the Cerberus tab hands the writes it presses. They are the client's own: the server's
// routes read a loose JSON body and validate it, so there is no wire type to mirror. The read model's
// shapes are in `src/shared/cerberus-types.ts`.

/** What a mute takes: the check's node and key, the moment it lifts on its own (epoch ms, within the next 24 h) and the person's reason — shown beside the mute until it lifts. An empty reason is stored as "No reason given". */
export type CerberusMuteInput = { node: string; key: string; until: number; reason: string };

/** What a label write takes: the node, and EITHER a check's `key` OR a `service` (never both), and the plain name to show for it. An empty `label` clears the name, and the raw id stands in again. */
export type CerberusLabelInput = { node: string; key?: string; service?: string; label: string };

/** What promoting a diagnosis's proposal takes (`POST /api/cerberus/diagnoses/:id/promote`): the name the fix button will carry, whether the entry runs on its own (the Promote dialog starts it off) and its limit — `runs` runs per `per` seconds, which the dialog always sends as an hour (3600). */
export type CerberusPromoteInput = { name: string; auto: boolean; limit: { runs: number; per: number } };

/** What minting an enrollment token takes: the node's name (lowercase letters, numbers and dashes) and, optionally, a line saying what the machine is — shown under the name in Fleet. */
export type CerberusEnrollInput = { name: string; desc?: string };

// ---------------------------

//----------------- CERBERUS NODE PROJECTS ------------
// What a machine's projects section (`src/modules/cerberus/fleet/NodeProjects.tsx`) hears back when it
// moves a project onto its node, or back to this server (`PUT /api/projects/:projectId/node`).

/**
 * What one move came to. `moved`: it landed, and the overview has been read again, so the section's
 * tiles already show it. `refused`: the server's 409 `PROJECT_NODE_NOT_COLOCATED` (the node is not on
 * this machine, or no longer enrolled), which the section says in its own words under its menu.
 * `failed`: any other refusal, or no answer at all, which the write's own toast has already said.
 * Answered by the Cerberus provider's `setProjectNode`, which the section's assign and unassign press.
 */
export type CerberusProjectMove = 'moved' | 'refused' | 'failed';

// ---------------------------

//----------------- CERBERUS FLEET MODEL ------------
// What the Cerberus tab's pure fleet model (`src/modules/cerberus/fleet/fleetModel.ts`) hands the
// Fleet views: one item per node, the filter groups over them and the rings' layout. They are the
// client's own — nothing here crosses a wire — and four views read them, so they live here.

/**
 * The word a whole NODE stands at: the worst of its services' words, `empty` for a node with no
 * service, and three states no service carries. `not_enabled` never appears (a switched-off service
 * counts as passing at the node level). `fixing` is a node with a fix running on one of its services
 * (fed from `overview.running`); `updating` is a node whose warden has an update queued or running
 * (`CerberusNodeView.updating`), whose checks are not paused yet — once the warden restarts they are,
 * and the word is `paused`; `enrolling` is a held place which no node reads yet.
 */
export type FleetStatus = Exclude<CerberusStatus, 'not_enabled'> | 'fixing' | 'updating' | 'enrolling' | 'empty';

/**
 * What a node's or a service's mark can be drawn as: any check status, or `fixing`, a fix running (the
 * info wrench, `FLEET_FIXING_LOOK`). `nodeMark` answers it for a node's word; `markLook` turns it into the
 * tone, icon, shape and word every mark is painted from.
 */
export type CerberusMark = CerberusStatus | 'fixing';

/**
 * The group a node's word falls in: `needs` is failing, denied, fixing and warn; `updating` is updating,
 * paused and enrolling; every other word is its own group. Cerberus's instrument stands the runs of its
 * hoop on these: Needs you, Updating, Passing (`ok`), and Silent for the rest.
 */
export type FleetGroup = 'needs' | 'unknown' | 'muted' | 'updating' | 'empty' | 'ok';

/**
 * What the fleet is doing, as Cerberus's core says it by its form (`CerberusInstrument`): a fix running on a machine (`fixing`, the
 * core writes toward that machine's slot), a check needing a person (`needs`, the listening dish), a warden updating or a machine
 * enrolling (`updating`, thinking), or nothing (`quiet`, the tide). Worked out by the cerberus module's `CerberusPanel`.
 */
export type FleetDoing = { kind: 'fixing'; nodeId: string } | { kind: 'needs' } | { kind: 'updating' } | { kind: 'quiet' };

/**
 * One node as the fleet ranks it (`fleetItems`, worst first). `status` is the node's own word (see
 * `FleetStatus`). The warden, the services, their minute cells and the checks stay on the overview's
 * `CerberusNodeView`, found by `id`.
 */
export type FleetItem = {
  id: string;
  desc: string | null;
  role: 'hub' | 'node';
  status: FleetStatus;
  /** Who started the fix running on the node, while its `status` is `fixing`: "Fix running on its own" or "Fix running". Null otherwise. */
  fixBy: 'auto' | 'you' | null;
};

/**
 * What opens the Cerberus check sheet, in `CheckSheet`'s own terms: the node, the service, the check
 * by its ID within the service (`session.valid`, its key after the first `/`), and the moment to look
 * up, epoch ms, left out for now. The caller resolves the check where it holds the data, so it is
 * never empty. A service's minute cell hands the check that set the minute — the service's worst check,
 * else its first, for a minute no check set — looked up at the moment the minute's word was reached
 * (`CerberusCell.at`, the moment the sheet's own strip uses), and now for the minute still running. A
 * need, or a service row pressed as a whole, hands its check and now. The tab's root holds one and hands its fields to `CheckSheet` as they are.
 * A need's run strip also hands `run`, the id of the run it shows, which the sheet's Fix output
 * opens on.
 */
export type CerberusSheetTarget = { node: string; service: string; check: string; lookupAt?: number; run?: string };

// ---------------------------

//----------------- CERBERUS HISTORY FEED ------------

/**
 * Where the foot of History's "Everything since" feed stands: `more` may be earlier, a page of them is
 * being read (`reading`), that read did not answer (`failed`), or the record starts at the oldest row
 * shown (`none`). `useActivityFeed` holds it and `EventsCard` draws it.
 */
export type CerberusFeedFoot = 'more' | 'reading' | 'failed' | 'none';

// ---------------------------

//----------------- CERBERUS DIALOGS ------------
// What the Cerberus tab's Enroll dialog (`src/modules/cerberus/modals/`) says about an ask that came back
// without a command. It is the client's own, read by the dialog, its install step and the ask.

/**
 * Why the Enroll dialog's last ask for an install command came back without one, as the dialog says
 * it: `notListening` is center's 409 `CERBERUS_NOT_LISTENING` (the warden gateway is not bound, so a
 * new machine would have nothing to reach); `unreachable` is no answer at all; `refused` is any other
 * refusal, with the server's own sentence when it sent one. A 409 `CERBERUS_NAME_TAKEN` is not here:
 * the name field says that one.
 */
export type CerberusEnrollRefusal =
  | { kind: 'notListening' }
  | { kind: 'unreachable' }
  | { kind: 'refused'; sentence: string | null };

// ---------------------------

//----------------- CERBERUS TAB ROOT ------------
// What the Cerberus tab's root (`src/modules/cerberus/CerberusPanel.tsx`) holds between presses.

/**
 * The Cerberus tab's views, in the order its strip offers them: Fleet, Catalog, Fixes, History, Tours, Bulletins, Uploads,
 * Scheduling, Proving, then Gina. The root's view table gives each its name and its hint.
 */
export type CerberusView = 'fleet' | 'catalog' | 'fixes' | 'history' | 'tours' | 'bulletins' | 'uploads' | 'scheduling' | 'proving' | 'gina';

// ---------------------------

//----------------- AFFECTED AREAS: THE TOURS VIEW ------------
// What the affected-areas module's hooks hand its view root, and the root hands its screens
// (`src/modules/affected-areas/`). The wire's own shapes are `@/shared/affected-areas-types`.

/**
 * Why a read or a press of the affected-areas lane brought no answer, as the Tours view says it:
 * `no_secret` (the lane could not read shadow-connector's internal secret, 503), `unreachable` (no answer
 * in time, 503), `unreadable` (an answer that is not JSON, 502), `gone` (no such tour or pano, 404) and
 * `failed` (any other refusal). Set by the module's hooks from the lane's body and drawn by its screens
 * as one banner with Try again.
 */
export type AffectedAreasTrouble = 'no_secret' | 'unreachable' | 'unreadable' | 'gone' | 'failed';

/**
 * One read of the affected-areas lane as a Tours screen draws it: `value` is the answer, null until one
 * arrives; `trouble` is why the last read brought none, null while reading and once answered; `retry`
 * reads again. Both null is loading. Returned by the module's read hooks (`useTours`, `useTour`,
 * `usePano`, `useCodebook`) and handed by the view root to its screens.
 */
export type AffectedAreasRead<T> = { value: T | null; trouble: AffectedAreasTrouble | null; retry: () => void };

/**
 * The open pano's read press as `ReadControl` draws it: `plan` is the dry run's answer (what a read would
 * buy), null while it is out; `pressing` is the press that is out, Read this pano (`read`) or Read again
 * (`again`); `last` is the last press's answer, whose refusal or partial read is said in words; `trouble`
 * is the lane's fault when a press brought no answer at all. Held by `usePano` beside the pano it presses.
 */
export type PanoPress = {
  plan: ReadResult | null;
  pressing: 'read' | 'again' | null;
  last: ReadResult | null;
  trouble: AffectedAreasTrouble | null;
};

/**
 * The walk of a tour's unread panos (`useTourReader`): one armed read at a time, in capture order.
 * `index` is the pano being read, 1-based, of `total`; `lastRefusal` is the reason code the walk stopped
 * at (shadow-connector's, such as `budget`, or the lane's, such as `unreachable`), null while it runs and
 * once it ends clean; `skipped` counts the panos it passed over because their views could not be cut
 * (`views_refused`, a refusal of that pano alone, which the engine's own walker goes past too). Drawn by
 * `ReadControl` on the tour screen and the pano screen alike.
 */
export type TourReaderProgress = { running: boolean; index: number; total: number; lastRefusal: string | null; skipped: number };

/**
 * A pano's room as the engine names it: the key and the floor a region's placement is compared with, to say "Counted in
 * {room}" when the plan credits the region to another room. Handed down from the pano screen to the region lists and to the
 * 360° chosen-area line.
 */
export type PanoRoom = { roomKey: string | null; floor: number | null };

/**
 * What the day-one sketch is handed for the open tour (`useDayOne`, drawn by `DayOneSketch` on the tour screen): the plan's
 * floors and the layout status as they stand now (the tour's own, or a newer answer of the open's rebuild or of the walk),
 * each floor's drawing as a URL by its sha (absent while its bytes load, null where they did not arrive), the press's latest
 * answer and lane fault, the layout walk, what is left to read, and the verbs of the press and the drawing's Try again. The
 * verbs that open a pano are the view root's, so they are not here.
 */
export type DayOneSection = {
  floors: DayOneFloor[];
  layout: LayoutStatus | null;
  drawings: Record<string, string | null>;
  rebuilding: boolean;
  lastAnswer: LayoutReadResult | null;
  pressTrouble: AffectedAreasTrouble | null;
  walk: TourReaderProgress;
  unreadPanos: number;
  unreadViews: number;
  onRetryDrawing: () => void;
  onReadLayout: () => void;
  onStopLayout: () => void;
};

/**
 * The Tours view's three screens, in the order its sub-switch offers them: the tours (picker, tour, pano), the Mark
 * screen walking a queue, and the proving tables. Held by the view root (`AffectedAreasView`) and drawn by
 * `ToursSwitch`; each screen keeps its place while another shows.
 */
export type ToursScreenKey = 'tours' | 'mark' | 'tables';

/**
 * What the pano's photo draws (`LayerSwitch`): `all`, every region the reader marked and every one drawn by hand —
 * the default, because the operator is judging what the model proposed — or `standing`, only the regions whose wire
 * `standing` flag is true: what the system currently believes. The flag is the engine's; the screen never re-derives it.
 */
export type RegionLayer = 'standing' | 'all';

/**
 * What a pano shows: one of its six views at a time (`Face`, the engine's own word for one), or `sphere`, the same six
 * stitched back into one 360° photo. The face strip offers 360° first, and a pano opens on it. Held by the view root
 * (`usePanoPlace`) and shared by `FaceStrip` and `PanoScreen`.
 */
export type PanoShown = 'sphere' | Face;

/**
 * The Mark screen's walk through one queue the engine orders (`useQueue(mode, cls)` over `GET /queue`):
 * - `item`: the area on screen; null while the first batch is read, after a trouble, and once the queue is spent;
 * - `regions`: every region of that area's view, so the others draw dimmed around it; the item's region alone until
 *   its pano answers (a queue item carries its own region and none of its neighbours);
 * - `left`: how many areas the engine still holds unjudged in this queue; null until the first batch answers;
 * - `trouble`: why the last read brought no answer; null while reading and once answered;
 * - `next`: moves on after a press, reading the next batch when this one is spent: a mark hands over the region the
 *   engine answered with, which counts off `left` and draws as judged among its neighbours; a skip hands over null and
 *   writes nothing; `retry` reads again.
 * Returned by the module's `useQueue`, pressed by `MarkScreen` and drawn by `MarkQueue`.
 */
export type MarkWalk = {
  item: QueueItem | null;
  regions: Region[];
  left: number | null;
  trouble: AffectedAreasTrouble | null;
  next: (answered: Region | null) => void;
  retry: () => void;
};

/**
 * Where Missed one stands on the pano's face (`MissedDraw`): `idle`; `drawing`, the photo taking a box; `drawn`, a
 * box held (in 0..1 of the view) and waiting for its kind, an optional note and Save; `saving`, the new area out. The
 * box and the chosen kind ride from `drawn` to `saving` and back, so a refused Save keeps what the operator drew.
 */
export type MissedStage =
  | { step: 'idle' }
  | { step: 'drawing' }
  | { step: 'drawn' | 'saving'; box: [number, number, number, number]; kind: string | null };

// ---------------------------

//----------------- CLI VERSION ------------
// The client mirror of `GET /api/cli-version` (`server/shared/types.ts` § CLI VERSION CONTRACTS,
// where every field is documented against the server's behaviour). Kept here rather than in the
// hook because two screens and one composer read it. `docs/MANUAL.md (cli-version)` is the prose.

/**
 * One live run and the CLI version its own process announced at init.
 * `startedAt` is epoch MILLISECONDS. `cliVersion` is `null` while that init message has not
 * arrived yet — "not heard yet", which is never stale and never stood in for by `installed`.
 */
export type CliVersionRun = { sessionId: string; startedAt: number; cliVersion: string | null };

/**
 * What the route answers, and the ONLY input to the stale comparison (`useCliVersion`).
 * `installed` is `null` when no version could be read — with `reason` saying so in plain words
 * — and then NOTHING is stale: an invented `0.0.0` would compare stale to every run alive.
 */
export type CliVersionReport = { installed: string | null; reason: string | null; binaryPath: string | null; running: CliVersionRun[] };

// ---------------------------

//----------------- DEEPSEEK BALANCE ------------
// The client mirror of `GET /api/deepseek/balance` (`server/shared/types.ts` § DEEPSEEK
// CONTRACTS, where every field is documented against the vendor's own body). One reading, drawn
// in two registers by the accounts module: the row under the account name, and the panel.

/**
 * The money left on this host's DeepSeek account, or the calm reason there is none.
 * `total` is the vendor's own decimal STRING — never parsed to a number here, because a balance
 * put through a float is a balance that can come back a cent short. `currency` is the vendor's
 * code (`USD`, `CNY`), and the two together are what the row draws as money.
 *
 * `available: false` is a REAL reading — the vendor answered and said the account can no longer
 * serve requests — so it is never folded into the unknown: the figure still shows, and the words
 * under it say what the vendor said.
 *
 * With `reachable: false` the `reason` is the server's own word — `unconfigured` (no key on this
 * host), `auth` (the vendor refused the key), `timeout`, `unreachable`, or `bad-response`. Every
 * one of them draws the same calm em-dash; the word only decides the sentence under it.
 */
export type DeepseekBalance =
  | { reachable: true; available: boolean; currency: string; total: string; checkedAt: number }
  | { reachable: false; reason: string };

export type DeepseekRange = 'today' | '7d' | '30d' | 'all';
export type DeepseekKind = 'chain' | 'heal' | 'run' | 'wave' | 'soul' | 'session';
export type DeepseekColumns = { input: number; output: number; cache_read: number; cache_write: number };
export type DeepseekDay = { day: string; outings: number; tokens: number; usd: number; usd_list: number };
export type DeepseekShareRow = { key: string; outings: number; usd: number; share: number };
export type DeepseekConsumer = DeepseekColumns & {
  kind: DeepseekKind; name: string; outings: number; tokens: number; usd: number; usd_list: number; share: number; last_ts: number;
};
export type DeepseekOuting = DeepseekColumns & {
  outing: string; session_id: string; segment: number; started_at: number; last_at: number;
  parent_session: string | null; soul: string | null; role: string; model: string; kind: DeepseekKind; name: string; run_id: string | null;
  tokens: number; usd: number; usd_list: number;
};
export type DeepseekReconHour = { hour_start: number; ledger_usd: number; balance_usd: number | null; topup_usd: number; readings: number };
export type DeepseekUsageSummary = {
  generated_at: number;
  ledger: { path: string; present: boolean; messages: number; outings: number; first_ts: number | null; last_ts: number | null; synced_at: number | null; sync_s: number | null; unpriced_models: string[] };
  pricing: { mode: 'per-row'; off_peak_factor: number; peak_utc: [number, number][]; weekdays_only: boolean; holidays_modelled: boolean; rates: Record<string, number[]> };
  endpoint: string;
  balance: { total: number; currency: string; available: boolean; checked_at: number } | null;
  spend: {
    today_usd: number; week_usd: number; all_usd: number; today_list_usd: number; week_list_usd: number; all_list_usd: number;
    today_outings: number; week_outings: number; all_outings: number; today_balance_usd: number | null; week_balance_usd: number | null;
  };
  days: DeepseekDay[];
  range: DeepseekRange;
  range_since: number | null;
  totals: DeepseekColumns & { outings: number; messages: number; tokens: number; usd: number; usd_list: number };
  columns: Record<keyof DeepseekColumns, { tokens: number; usd: number }>;
  kinds: DeepseekShareRow[];
  roles: DeepseekShareRow[];
  models: DeepseekShareRow[];
  souls: DeepseekShareRow[];
  consumers: DeepseekConsumer[];
  top: { kind: DeepseekKind; name: string; usd: number; share: number } | null;
  outings: DeepseekOuting[];
  feed: DeepseekOuting[];
  recon: {
    currency: string | null; readings: number; covered_hours: number; ledger_usd: number; balance_usd: number | null;
    gap_usd: number | null; topups_usd: number; unassigned_usd: number; hours: DeepseekReconHour[];
  };
};

// ---------------------------

//----------------- LIVE WIDGETS ------------

/** Frame → host: what a sandboxed widget's bridge script posts up to the page embedding it. */
export type WidgetFrameMessage =
  | { type: 'ready' }
  | { type: 'subscribe'; topic: string }
  | { type: 'unsubscribe'; topic: string }
  | { type: 'resize'; height: number };

/** Host → frame: what the page posts down into one widget's `contentWindow`. */
export type WidgetHostMessage =
  | { type: 'data'; topic: string; payload: unknown; at: number }
  | { type: 'error'; topic: string; reason: 'topic not allowed' | 'too many subscriptions' }
  | { type: 'theme'; dark: boolean; tokens: Record<string, string> };

/** Host-side only, never on the wire: what the embedder plugs in to answer a frame's topic requests. */
export type WidgetHostHandlers = {
  onSubscribe?: (topic: string, send: (message: WidgetHostMessage) => void) => void;
  onUnsubscribe?: (topic: string) => void;
  /** Called once per `ready` the host ACCEPTS — after its identity check, so a stray post never fires it. */
  onReady?: () => void;
};

/** A widget fence whose body is JSON naming one DocSpace block — the chat embeds it from ArchPulse instead of rendering HTML. */
export type DocSpaceBlockRef = { pageId: string; blockId: string };

/**
 * A widget fence whose body is JSON naming one ADDRESS — the chat draws that page in a frame and
 * knows nothing else about it.
 *
 * `title` is the card's heading when the model gave one, because "Embed" tells a reader nothing and
 * only the writer knows the page is a Grafana panel or a run's log tail. `height` is the drawn
 * height in CSS pixels, clamped where it is used (`EmbedUrlFrame`): a foreign page speaks none of
 * the widget protocol, so it can never report its own height and something has to say how tall it
 * is. Both are optional and both have a default; the address is the only required field.
 */
export type EmbedUrlRef = { url: string; title?: string; height?: number };

/** What a widget fence body turned out to be: raw HTML (the default), a DocSpace reference, an arbitrary address to embed, or a reference that does not parse. */
export type WidgetBodyShape =
  | { kind: 'html' }
  | { kind: 'docspace'; ref: DocSpaceBlockRef }
  | { kind: 'embed'; ref: EmbedUrlRef }
  | { kind: 'invalid'; reason: string };

/**
 * A live embed's identity, handed to a caller's framer: which kind it is, where a reader can open
 * it OUTSIDE this app, what to call it, and the fullscreen switch it wears.
 *
 * `openUrl` is null exactly for the HTML widget, which is model output this app composed inline and
 * so has nowhere else to be; it is ArchPulse's studio deep link for a DocSpace block and the address
 * itself for an embed. `title` is the model's own words for an embed and null for the other two,
 * whose names are fixed. `fullscreen`/`onToggleFullscreen` are owned by WidgetFrame — the component
 * that owns the live element — because a framer that held the state would have to move the frame in
 * the tree to draw it, and a moved iframe is a reloaded iframe.
 *
 * Built by WidgetFrame; read by the chat transcript's EmbedFrame.
 */
export type WidgetEmbed = {
  kind: 'html' | 'docspace' | 'embed';
  openUrl: string | null;
  title: string | null;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
};

/**
 * Wraps a LIVE embed. WidgetFrame calls it on its three live branches only, behind its mount and
 * streaming gates, never for the source `<pre>` or the error card. Passed by the chat transcript's
 * CodeBlock.
 */
export type WidgetEmbedFramer = (embed: WidgetEmbed, live: ReactNode) => ReactNode;

/**
 * A topic is a NAME, never an address. The host owns the vocabulary and `isAllowedTopic`
 * (`src/modules/live-bus/topics.ts`) owns the shapes; this alias exists so a signature reads
 * `topic` rather than `string` and cannot be confused with a URL by whoever writes the next one.
 */
export type LiveTopic = string;

/** One retained reading: the value and the instant it was published, epoch MILLISECONDS (`Date.now()`). */
export type LiveValue<T = unknown> = { payload: T; at: number };

/**
 * The client-side bus: a retained value per topic, dispatched synchronously to whoever subscribed.
 *
 * `subscribe` on an allowed topic replays the retained value SYNCHRONOUSLY when one is held, so a
 * subscriber that arrives after the producer still starts with a picture rather than with nothing;
 * on a disallowed topic it replays nothing and returns a no-op unsubscribe. `publish` on a
 * disallowed topic is a no-op. The bus knows no producer — it retains, dispatches and admits
 * topics, and a feed (`DispatcherFeed`, in `src/modules/dispatcher/`) publishes into it.
 */
export type LiveBus = {
  subscribe<T = unknown>(topic: LiveTopic, listener: (value: LiveValue<T>) => void): () => void;
  get<T = unknown>(topic: LiveTopic): LiveValue<T> | undefined;
  publish<T = unknown>(topic: LiveTopic, payload: T, at?: number): void;
  isAllowedTopic(topic: unknown): topic is string;
};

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
/** A card row's state in the dispatcher's store. */
export type DispatcherCardState = 'told' | 'queued' | 'walking' | 'asking' | 'done' | 'handed-back' | 'stopped' | 'withdrawn';
/** One case a card's walk wrote or ran, with its word as the dispatcher derived it at its read. */
export type DispatcherCardCase = { suite: string; name: string; word: string };
/** One stage of the card's walk; `launch_id` opens its transcript (`SubagentTranscriptTarget` kind `soul`), `cost_usd` is paid dollars. */
export type DispatcherCardStage = { name: string; soul: string | null; launch_id: string | null; status: string | null; verdict: string | null; cost_usd: number; /** The sitting's own tokens: its spend when it rode the Claude subscription, where `cost_usd` is 0. */ tokens_in: number; tokens_out: number };
/** One board card the dispatcher walks, as the `dispatcher_state` frame's `cards` carries it; matched to a board card by `board` and `card` (the board's own ids); `hold` is the sentence a queued card waits on, null otherwise. `flow` `cure` is the night's cure walk of a regression; `waited_days` and `rides_as` say how long a queued card has waited and the priority it is taken at once ageing moved it (null on any other card, and from a dispatcher build older than them). `single` is the single session's pick when one session walks the card (`report_cards`), else `null`; read tolerantly, a build older than the key writes none. */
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
/** The prompt CloudCLI has put up for a plan — on its card in the Roadmap tab's In flight face and in the Runs widget — and is still waiting on (`hooks/dispatcher/ask.py:asking`) — `null` on every plan it is not asking. `accept` is the intent lock: `question` is `dispatcher question`'s prompt word for word, markdown (the census line, what the plan delivers, its facts and open questions, then the phase lines with the done ones marked), `token` the lock it carries, `options` the three answers in their contract order — Queue, Hide, Rework — and `rework` the designer targets a Rework's notes are told to; `plans` is every plan the one lock names (an arc's lock names each plan of it still owing an Accept). `questions` is the designer's round: each question's text and options as `dispatcher show` prints them, and `target`, the name `dispatcher tell` sends the answers to. `asked` is the store's own record of the ask — the `asked` event's id and stamp — which is what makes a prompt the same ask across a restart. The card, the phone's buttons and every verb an answer runs are drawn from this and nothing else. */
export type DispatcherAsk = { plan: string; plans: string[]; asked: { id: number; at: string } } & ({ kind: 'accept'; header: string; question: string; token: string; options: Array<{ label: string; description: string }>; rework: string[] } | { kind: 'questions'; questions: Array<{ text: string; options: string[] }>; target: string });
/** One question of a round as it is being composed: the offered label picked, the words typed in its `Other…` field, and whether that field is open. The round's form holds one per question (`RoundAnswer`), and a saved draft of the round is the list of them (`AskDraft`). */
export type RoundPick = { picked: string | null; other: string; otherOpen: boolean };
/** A lock as it is being composed: whether Rework's notes field has taken the place of the answers, and the notes as typed. The lock's form holds one (`LockAnswer`), and a saved draft of the lock is exactly this (`AskDraft`). */
export type LockCompose = { rework: boolean; notes: string };
/** A half-composed answer to ONE open ask, as the `askDrafts` list of the `dispatcher` preference keeps it (`modules/dispatcher/askDrafts.ts`): `name` is the ask's `askIdentity`, and the rest is what its form needs to come back exactly — a round's picks, or a lock's Rework notes. One entry per ask; it is never sent by itself. */
export type AskDraft = { name: string } & ({ picks: RoundPick[] } | LockCompose);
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
/** The verbs this server may relay: `stop`, `resume`, `schedule` (a stopped plan's Resume at a time — `offpeak`, an ISO timestamp, or `none` to clear), `park` (a designed plan set aside), `unpark` (handed back to be cut), `model` (a plan's or an arc's own DeepSeek / Claude word; restarts nothing and wakes nobody — the word is read when a chain is launched), `drop` (a plan taken out of the store with everything it holds of it — refused while a phase of it walks or a planner outing for it or its arc is live; the one verb no press undoes), `planner-resume` (a plan's stalled planner outing put back to work through the verb the house already has for it — `cut`, `judge`, or a `tell` of `continue` — read fresh off the store at the press; refused when nothing of the plan ended short), `arm-accept` / `disarm-accept` (the operator's "Accept when cut" on a designed plan — or on every designed plan of an arc — and its Cancel; the press carries `--by app:card` and, on a plan, the design stamp it read), `queue` (an epic moved in the queue — `--before` another epic, `--last`, or `--at` a place; an epic's verb alone, relayed only through `POST /arcs/:name/queue`), `epics` (the epic dial's word — `pause` or `resume`; a BOARD verb that names no plan or arc, relayed only through `POST /epics`, so its answer carries `plan: ""`) `start` (the board's one Start — every plan held for its first Start let go at once, the queue and the dial then ordering them; a BOARD verb too, relayed only through `POST /start`, answered with `plan: ""`), `hide` (plans, or an epic's open plans, paused and held out of the queue until shown — relayed only through `POST /hide`) and `unhide` (Show: the hidden plans take their turn in the queue — relayed only through `POST /unhide`); both take plan or epic names in the request body, and their answers carry `plan: ""`. Beside them stands `override` (the operator's lift of the usage pacer's hold for ONE plan, and nothing else — the card's `Override`, and `Turn off` with `--off`; both carry `--by app:card`, and the dispatcher refuses the lift inside a Claude session, which this server's relay never is), and `pause-planning` / `resume-planning` (the operator's brake on ONE feature's or ONE epic's designing and planning, and its lift — the card's `Pause planning` and `Resume planning`; both carry `--by app:card`, the dispatcher resolves the name plan first and then epic, and it refuses `resume-planning` inside a Claude session too, which this server's relay never is; relayed under `/plans/:name` and `/arcs/:name`), and `single` (the card's `Build in one session` on a feature already cut into steps, none started, on Claude: its steps replaced by one session's; an approved feature keeps its approval and its place in the queue, and one not yet approved is accepted by the press as the card's Accept would; it carries `--by app:card`, and the dispatcher refuses it inside a Claude session, which this server's relay never is; relayed under `/plans/:name` alone). */
export type DispatcherVerb = 'stop' | 'resume' | 'schedule' | 'park' | 'unpark' | 'model' | 'drop' | 'planner-resume' | 'arm-accept' | 'disarm-accept' | 'queue' | 'epics' | 'start' | 'hide' | 'unhide' | 'override' | 'pause-planning' | 'resume-planning' | 'single';
/** What one relayed verb did. A refusal is a RESULT, not an error: the dispatcher prints its refusals on STDOUT (`REFUSED <verb> <name>: <reason>`, exit 2 — `REFUSED epics '<word>': <reason>` for the board's `epics`, which names no plan and whose answer carries `plan: ""`; a not-found line, exit 1 — `no plan <bare>`, or `no plan or arc <bare>` from one of the six verbs an arc's own name also reaches), so `stdout` carries the dispatcher's own first line whole and the reader never gets our paraphrase. `reason` is present only when the dispatcher never got to answer: it timed out, or its binary could not be spawned. */
export type DispatcherVerbResult = { ok: boolean; verb: DispatcherVerb; plan: string; exit: number | null; stdout: string; stderr: string; reason?: 'timeout' | 'spawn-failed' };
/** The card's answer door's reply (`POST /api/dispatcher/answer`). `took`, `already-answered`, `refused`: what the dispatcher did (`carryReply`). `not-open`: no open ask carries the name the card's ask derives — answered, re-cut, changed since it was drawn, or already being carried. `no-answer`: the decision names no offered option, or a Rework carries no notes. `unread`: the store could not be read to find the ask. */
export type DispatcherCardAnswer = {
  outcome: 'took' | 'already-answered' | 'refused' | 'not-open' | 'no-answer' | 'unread';
  /** The one line the card toasts: the dispatcher's own first line when it heard the answer, else the lane's sentence for why it never reached it — the field every relayed verb's sentence travels in. */
  stdout: string;
};
/** A plan's or an arc's OWN model word, as the store records it: `deepseek` or `claude`. A row that carries none is `null` everywhere this word is read, and follows its epic and then the HOUSE switch (`deepseek_flash.flag`). The two words have ONE home, `hooks/plan_runner/run_model.py:WORDS`, unpacked by `hooks/dispatcher/model.py` rather than re-spelled. */
export type DispatcherModelWord = 'deepseek' | 'claude';
/** What the model control sends through `POST /plans/:name/model` and `POST /arcs/:name/model`: a `DispatcherModelWord`, or `default` — no word of its own, follow the top (the dispatcher clears the row). The server checks a request against exactly these three (`readDispatcherModelChoice`) before anything is spawned, so the argv word is always ours. */
export type DispatcherModelChoice = DispatcherModelWord | 'default';
/** One move of an epic in the dispatcher's queue, as the board sends it through `POST /arcs/:name/queue`: `before` names the epic it now stands in front of, `last` puts it at the back. A drop names its place by a NEIGHBOUR and never by an index — a queue deck that is put away is not drawn, so a place on screen is not a place in the queue, while a neighbour is the same epic on screen and in the store. The route's `{ at: N }` is the terminal's; no drop sends it. */
export type DispatcherQueueMove = { before: string } | { last: true };
/** The four words the epic dial's door takes (`POST /epics`, `dispatcher epics <word>`): `pause` and `resume` (Pause all and Resume all, which the master controller sends) and `run-planning` and `hold-planning` (let planning through Pause all, and hold it again, which the Planning card sends). */
export type DispatcherEpicsWord = 'pause' | 'resume' | 'run-planning' | 'hold-planning';
/** `GET /plans/offpeak`: the dispatcher's next DeepSeek off-peak moment in epoch SECONDS (`dispatcher offpeak`, derived from `deepseek.PEAK_UTC`), or `null` when the dispatcher could not answer. The card's `Start at …` button shows it in the reader's clock and never computes it. */
export type DispatcherOffpeak = { at: number | null };
// ---------------------------
//----------------- DISPATCHER, CLIENT ONLY: the picture the lane's feed retains ------------
/** What the dispatcher's feed retains on `dispatcher:all`, and what every plan card reads off it: the frame's whole picture MINUS the two keys that change without anything moving (`home`, `generated_at`, restamped on every poll of the watcher) and minus the frame's own clock, which the bus carries as the value's `at`. It is the document's own spelling throughout — `offpeak_at` keeps its underscore — so the one place that renames it is the reader's `epochOf`. `planners` is the store's own list of outings, and it is what the Planning card's lines are read from (`planningLines`), the ones no plan card and no deck can carry among them: an arc's design before its arc file loads. */
export type DispatcherLanePicture = { plans: DispatcherPlan[]; arcs: DispatcherArc[]; planners: DispatcherPlanner[]; /** The board's card walks (`report_cards.py`), each matched to its board card by `board` and `card`; `[]` from a server older than the key. */ cards: DispatcherCard[]; route: DispatcherRoute; daemon: DispatcherDaemon; offpeak_at: string; /** The BROWSER's own clock (epoch ms) at the moment this reading reached it — stamped by `DispatcherFeed` when it publishes, never sent by the server. It is what a running working-time pill counts its seconds from (`useWorkedSeconds`): both ends of that subtraction are then this browser's clock, so a browser minutes ahead of or behind the server's still paints the server's figure. Absent only on a picture no feed has published. */ received_at?: number };
// ---------------------------
//----------------- DISPATCHER, CLIENT ONLY: the lane's top-level cards, in the operator's order ------------
/** One arc of the lane with the plans of it, in the arc's own order (`DispatcherArc.plans`) — one deck's worth. Built by `byArc`, drawn by `DispatchArcDecks`. */
export type DispatcherArcGroup = { arc: DispatcherArc; plans: DispatcherPlan[] };
/** One top-level card of the lane: an arc's whole deck, or one plan no arc holds. `byArc` returns every card in the ONE order both homes draw. */
export type LaneCard = { kind: 'arc'; group: DispatcherArcGroup } | { kind: 'plan'; plan: DispatcherPlan };
/** The lane split by arc, in the order both homes draw (`byArc`): `line` is the decks of the epics in the queue, by `queue.position` — the order the dispatcher starts them in; `groups` the other decks and `rest` the plans of no arc, each in the operator's card order; `cards` is `line` first, then the other decks and the plans of no arc interleaved in the card order (the widget's column). The same cards in every list, so the homes can never disagree about which comes first. Every plan given comes back exactly once. */
export type DispatcherArcSplit = { line: DispatcherArcGroup[]; cards: LaneCard[]; groups: DispatcherArcGroup[]; rest: DispatcherPlan[] };
// ---------------------------
//----------------- DISPATCHER, CLIENT ONLY: the Planning card's lines and the planning pause's presses ------------
/** Which of the two planning presses a Planning line draws (`featurePress`, `epicPress`, `loosePress` in `src/modules/dispatcher/planningPress.ts`): the brake (`pause`, `Pause planning`) or its lift (`resume`, `Resume planning`). A reading answers `null` where the dispatcher would take neither. Drawn by `PlanningPausePress`. */
export type PlanningPress = 'pause' | 'resume';
/** Whose planning pause stands on a feature (`planningPausedVia`): its own (`own`), or only its epic's (`epic`, which the epic's Resume planning lifts). Words a card's head line (`PlanningPausedLine`) and stands down a feature's Resume planner. */
export type PlanningPausedVia = 'own' | 'epic';
/** One subject being planned, one line of the Planning card (`planningLines` in `src/modules/dispatcher/planningLines.ts`, read once by `useDispatcherPlans` as its `planning`, drawn by `PlanningCard`): a feature or an epic with a planner outing on the document — queued, out, or ended short — or whose own planning pause stands with none. `name` is the subject's bare name as the board writes it (an outing's `target`). `kind` is what the lane holds it as; an outing whose target names no plan and no epic of the lane is an epic's design before its arc file loads (a feature's design opens its plan row first), so it reads `epic` with `loose` set. `drawn` is whether the subject has its own card or deck on this screen (`useDispatcherPlans`' drawn plans and arcs; always `false` for a loose line): a line with none carries its outing's pace hold and Override, since nothing else on the screen does. `outing` is the one entry the line words — out before queued before ended, `null` for a pause with no outing. `paused` is whether the subject's OWN pause holds it (a feature its epic's pause holds has no line of its own, whatever outing the document still carries for it: the epic's line carries the pause and its Resume). `press` is the reading's answer and `scope` the door it goes through (`plan` for a feature, `arc` for an epic and for a loose outing, whose name the dispatcher resolves). */
export type PlanningLine = { name: string; kind: Kind; loose: boolean; drawn: boolean; outing: DispatcherPlanner | null; paused: boolean; press: PlanningPress | null; scope: 'plan' | 'arc' };
// ---------------------------
//----------------- BUG DASHBOARD: the one answer the Bugs view's Dashboard face draws ------------
/** One part of the dashboard's answer that a house command printed (`cases stats`, `dispatcher bug stats`): its value, or the sentence the door threw. A part that did not answer blanks its own section of the dashboard and nothing else, so every reader of a part tests `ok` before it draws a number. */
export type BugDashboardPart<Value> = { ok: true; value: Value } | { ok: false; error: string };
/** A suite's newest night holding `nightly` runs, counted by each run's word (`cases stats`, `suites[].night`): `day` is `YYYY-MM-DD`. */
export type CasesSuiteNight = {
  day: string; ran: number; held: number; broken: number; cannot_run: number;
  kind: 'affected' | 'full' | null; changed_paths: number | null; picked: number | null; rechecks: number | null;
};
/** One suite of regression cases as `cases stats` counts it now: `active` cases, each counted once under the word it reads (`holding`, `broken`, `regressed`, `cant_run`, `not_run`), and its newest night, or `null` when no night has run it. `name` is the suite's name and `repo` the folder it guards. */
export type CasesSuiteStats = { name: string; repo: string; active: number; holding: number; broken: number; regressed: number; cant_run: number; not_run: number; night: CasesSuiteNight | null };
/** The open ticket that holds a regressed case's key (`~/.claude/hooks/cases/stats.py`, `_open_item`), named for a person (INV-76): its title, the ticket's own `state` (`filed`, `placed` or `unplaced`), and the board and card it became, both `null` until a board has taken it. `id` is the ticket's own number, a key and never a word. */
export type CasesRegressionTicket = { id: number; state: string; title: string; board: string | null; card: string | null };
/** One case that reads `regressed` now (`cases stats`, `regressions.open`): its suite, its name, the sentence it promises (a paragraph: 234 to 491 characters on the live store), when its break began (ISO-8601 UTC), the cure walk out on it with that walk's word (`due.cure_state`: `walking`, `stopped`, `gone`, or the walk record's own status, one of `ruling`, `done`, `nothing-changed`, `blocked`, `dead`), and the open ticket holding its key. `walk`, `walk_word` and `ticket` are `null` when there is none. */
export type CasesOpenRegression = { suite: string; name: string; sentence: string; broke_at: string; walk: string | null; walk_word: string | null; ticket: CasesRegressionTicket | null };
/** One case that is the operator's (`cases stats`, `regressions.theirs`): two cure walks of its break have ended and it still breaks, so no third is sent. By that rule it is normally in `regressions.open` too, under the same `suite` and `name`: a reader that draws both lists draws it once. */
export type CasesOperatorCase = { suite: string; name: string; sentence: string; broke_at: string };
/** `cases stats --days N --json`, whole: every suite counted now, the window's regressions (`ruled` a regression by triage, `cured` those holding again, the ones still `open`, and `theirs`, the operator's), and per UTC day the runs that began a break and the runs that ended one. Pure reads of the house's store. */
export type CasesStats = { days: number; suites: CasesSuiteStats[]; regressions: { ruled: number; cured: number; open: CasesOpenRegression[]; theirs: CasesOperatorCase[] }; by_day: Array<{ day: string; broke: number; held_again: number }> };
/** One way a ticket came in (`dispatcher bug stats`, `by_source[]`), counted over the tickets filed in the window: `source` is `chat`, `soul`, `nightly` or `cerberus`; `filed` is all of them, and the other four are where they stand now. */
export type TicketSourceStats = { source: string; filed: number; open: number; fixed: number; cleared: number; closed: number };
/** A ticket no board could take (`dispatcher bug stats`, `unplaced[]`): no board names the folder at `path`. It is placed the moment one does. */
export type UnplacedTicket = { id: number; title: string; path: string; filed_at: string };
/** `dispatcher bug stats --days N --json`, whole: the tickets filed in the window by source, the ones waiting for a board, and how many came back (`reopened`: a cleared ticket its detector opened again; `regressions`: a new ticket for a defect once fixed). */
export type TicketStats = { days: number; by_source: TicketSourceStats[]; unplaced: UnplacedTicket[]; came_back: { reopened: number; regressions: number } };
/** `GET /api/kanban-dispatch/dashboard?board=<id>|all&days=<n>`, whole: the board's own numbers and changelog (always present: they are this server's reads), and the two house parts, each of which may not have answered. Read by `useBugDashboard` and drawn by the kanban module's `BugDashboard`. `hunts` is `dispatcher hunt status --json` (`HuntStatus`), a part of its own, so a dispatcher that cannot answer it blanks only the hunters' section. */
export type BugDashboardAnswer = { stats: KanbanStats; changelog: KanbanChangelogEntry[]; cases: BugDashboardPart<CasesStats>; tickets: BugDashboardPart<TicketStats>; hunts: BugDashboardPart<HuntStatus> };
/** What the dashboard is asked for: `scope` is the open board alone or every board not archived, `days` the window. The kanban panel keeps it, so it survives a visit to the Board face and a board switch. */
export type BugDashboardView = { scope: 'board' | 'all'; days: 7 | 30 | 90 };
/** The dashboard's reading as its face draws it: `loading` before the first answer, `unreachable` when the route itself did not answer (the whole face says so, with a retry), else the answer. `stale` is true while a newer answer is being fetched over the one drawn. */
export type BugDashboardReading = { status: 'loading' } | { status: 'unreachable' } | { status: 'ready'; answer: BugDashboardAnswer; stale: boolean };
// ---------------------------
//----------------- BUG HUNTERS: the proposed features, and the hunts part of the dashboard ------------
/** One finding on a proposal (`bug proposals --json`, `findings[]`): the file or `<database>.<table>` it names (`null` when it names none), what was found there, and when (ISO-8601 UTC). Drawn in an opened `ProposalRow`. */
export type BugProposalFinding = { unit: string | null; words: string; found_at: string };
/** A stopgap ticket filed for a proposal (`stopgaps[]`): the smallest thing that stops the harm while the rework waits. `state` is the ticket's own word (`filed`, `placed`, `unplaced`, `fixed`, `cleared`, `closed`); `board` and `card` are `null` until a board has taken it, and only then is it a press. `ticket` is a key, never shown (INV-76). */
export type BugProposalStopgap = { ticket: number; title: string; state: string; board: string | null; card: string | null };
/** One proposed feature as `GET /api/kanban-dispatch/proposals` answers it: `bug proposals --json`'s row plus `boardName`, the board whose repositories hold its `path`. `kind` is why it is not a ticket (`too-big` for one, or the `design` is wrong); `source` is who proposed it as a ticket's source is spelled (`hunter`, `chat`, `soul`, …) and `hunt` the hunter's kind when one did. An ended proposal carries its ending: `feature` once promoted (its `state` the roadmap's word for the feature, read at the read), `sent_back` once sent back as a ticket, `reason` once dismissed. `id` is a key for the routes and for React, never shown (INV-76). A promoted proposal's feature has `title` and `state` `null` once that feature has been removed from the roadmap. */
export type BugProposal = {
  id: number;
  path: string;
  boardName: string;
  title: string;
  words: string;
  kind: 'too-big' | 'design' | 'epic';
  priority: KanbanPriority;
  state: 'open' | 'promoted' | 'sent-back' | 'dismissed';
  hunt: string | null;
  source: string;
  proposed_at: string;
  ended_at: string | null;
  feature: { name: string; kind: 'feature' | 'epic'; title: string | null; state: string | null } | null;
  reason: string | null;
  findings: BugProposalFinding[];
  stopgaps: BugProposalStopgap[];
  sent_back: { ticket: number; board: string | null; card: string | null } | null;
};
/** What the Proposed features face is asked for: `scope` is the open board alone or every board, `state` the open proposals or every one. The kanban panel keeps it, so it survives a visit to another face and a board switch. */
export type ProposalsView = { scope: 'board' | 'all'; state: 'open' | 'all' };
/** The proposals' reading as `useProposals` hands it and `ProposedFeatures` draws it: `loading` before the first answer, `unreachable` when the route did not answer, else the proposals in the server's order (high priority first, then the oldest). `stale` is true while a newer answer is being fetched over the one drawn. */
export type ProposalsReading = { status: 'loading' } | { status: 'unreachable' } | { status: 'ready'; proposals: BugProposal[]; stale: boolean };

/** Where a proposal is promoted to, as `POST /api/kanban-dispatch/proposals/:id/promote` takes it: an epic proposal lands as a new epic under a milestone (`milestone`), every other kind as an idea under an epic (`arc`). Each is the item's `name`. */
export type ProposalPromoteTarget = { arc: string } | { milestone: string };
/** One place a proposal can be promoted under, as `ProposalPromoteDialog`'s `Select` lists it: its `name` (what `promote` is sent as `arc` or `milestone`) and `title`, the title of the roadmap it stands in, and for an epic the title of its milestone (`null` when the place is a milestone). Flattened from `GET /api/roadmap` in the roadmap's own order. */
export type ProposalPromoteChoice = { name: string; title: string; roadmap: string; milestone: string | null };
/** The places' reading inside the promote dialog: asked when the dialog opens, `unreachable` when the roadmap did not answer. */
export type ProposalPromoteChoicesReading = { status: 'loading' } | { status: 'unreachable' } | { status: 'ready'; choices: ProposalPromoteChoice[] };
/** The newest night of hunting (`dispatcher hunt status --json`, `night`): the local date it opened on, whether it is still `open`, how many working minutes its sittings have used, and the dispatcher's own words for why it closed (`time spent`, `nothing left to hunt`, `stopped by the operator`, …), `null` while open. */
export type HuntNight = { night: string; state: 'open' | 'closed'; opened_at: string; minutes_used: number; why: string | null };
/** One hunter's standing on one project (`hunts[].projects[]`), every figure computed at the read: `total`, `covered`, `skipped` and `open` (not reached) are of the newest pass and counted in `unit_word`; `nights_left` is `null` before the pass's first sitting; `cause` is the fault's sentence when the project `could not be mapped`; `last` is its newest sitting (its `outcome` `null` while that sitting is still out). `project` is the folder, `name` what a person calls it. */
export type HuntProjectStanding = {
  project: string;
  name: string;
  unit_word: 'files' | 'tables';
  state: 'not started' | 'hunting' | 'done' | 'could not be mapped' | 'nothing of its kind' | 'no database named';
  pass: number | null;
  total: number;
  covered: number;
  skipped: number;
  open: number;
  tickets: number;
  proposals: number;
  nights_left: number | null;
  cause: string | null;
  last: { night: string; minutes: number; outcome: string | null; covered: number } | null;
};
/** One hunter (`hunts[]`): its kind (`security`, `behaviour`, `ui`, `data`, `code`), the soul and model that wear it, whether it takes a turn (`runs`: it is in the config's `order`), and its standing on each project. */
export type HuntHunter = { hunt: string; soul: string; model: string; runs: boolean; projects: HuntProjectStanding[] };
/** One unit a hunter could not hunt (`skipped[]`, the newest 200): the file or table, whose hunt and which project (its folder), the hunter's reason, and when it was marked. `project` is the project's FOLDER here, and `POST /api/kanban-dispatch/hunts/reopen` takes the project's NAME in the config (`hunt reopen HUNT PROJECT UNIT` refuses a folder): `Hunt it again` maps the folder to its name through `hunts[].projects[]` (`project` → `name`) and sends `{ hunt, project: <that name>, unit }`. */
export type HuntSkippedUnit = { hunt: string; project: string; unit: string; reason: string; marked_at: string };
/** One sitting (`sittings[]`, the newest 20): the night, the hunter and its soul, the project (its folder), the working minutes, how it ended (`pass done`, `wound down`, `tickets filed`, `waiting`, `stopped`, `failed`; `null` while it is out) with the cause of a failure, and what it marked and filed, counted by the sitting. */
export type HuntSittingRow = { night: string; hunt: string; soul: string; project: string; minutes: number; outcome: string | null; cause: string | null; covered: number; skipped: number; tickets: number; proposals: number };
/** `dispatcher hunt status --json`, whole: the dashboard answer's `hunts` part, drawn by `DashboardHunters`. The nightly switch and its start (the box's local `HH:MM`), the newest night, the sitting out now (`deadline` ISO-8601 UTC), the turn that would be taken next, every hunter, the skipped units and the last sittings. */
export type HuntStatus = {
  nightly: boolean;
  start: string;
  minutes: number;
  order: string[];
  turns: 'project' | 'hunter' | 'nightly';
  night: HuntNight | null;
  sitting: { hunt: string; soul: string; project: string; started_at: string; deadline: string } | null;
  /** `held` is the sweep's hold on this turn in the dispatcher's words (`queue: Pause all is on`), "" when nothing holds it. */
  next: { hunt: string; project: string; rehunt: boolean; held: string } | null;
  hunts: HuntHunter[];
  skipped: HuntSkippedUnit[];
  sittings: HuntSittingRow[];
};
// ---------------------------
//----------------- SPEND: a spend figure's two halves, decided once ------------
/** A spend figure DECIDED and not yet worded — `spendParts` (`src/shared/spend.ts`) is its one maker, and `spendText` and `SpendPills` (`src/modules/dispatcher/`) are its two drawers, so a sentence and a row of pills can never disagree about which halves a record has. `paid` is the PAID dollars, `null` where no API billed (a figure of 0 means the work rode Claude, never "this cost nothing"). `tokens` is the CLAUDE half: `split` when the record carries `in` and `out` that ARE its total, `total` when only the total can be trusted (a pre-split record, or a sum over records half of which predate the split), `null` when it carries neither. A split's `cacheRead` is the part of `in` served from the prompt cache, or `null` where the record does not state it (a record from before the field, a caller that has none) — `cachePercent` turns it into the `in` pill's `(94% cache)`, and `null` draws no suffix rather than a `0%`. Client-only: the server's mirrored dispatcher block above never carries it. */
export type SpendParts = { paid: number | null; tokens: { kind: 'split'; in: number; out: number; cacheRead: number | null } | { kind: 'total'; total: number } | null };
// ---------------------------
//----------------- FLOW: one node of a lane card's progress track ------------
/** One node of a dispatcher card's `StatusFlow` (`src/modules/dispatcher/StatusFlow.tsx`) — a phase on a plan card's track, a plan on an arc deck's. `key` is the thing's own address (the phase key, the plan name) and what `onSelect` hands back; `mark` is the glyph drawn inside the node (`✓`, `▶︎`, `…`, or a position), so the state survives greyscale; `tone` paints it through `data-tone` and nothing else; `label` is the node's whole accessible name, state word included; `live` is whether a walk is out on it right now, and it is what breathes. Built by the card that draws the flow, never by the flow. Client-only. */
export type LaneFlowNode = { key: string; mark: string; tone: Tone; label: string; live: boolean };
/** A lane card's whole track as its caller hands it to the frame that draws it (`DeckFrame`, `DeckStrip`): the nodes in the card's own order, how many of them are done (the accent fill's share), and the track's accessible name. Built by `DispatchArcDeck` over the arc's drawn plans. Client-only. */
export type LaneFlow = { nodes: LaneFlowNode[]; doneCount: number; ariaLabel: string };
// ---------------------------
/** How a launcher soul is going while it is out, and how it ended once its receipt landed. `stopped` is a cap, not a fault; the pinned agents keep the same two words apart for the same reason. */
export type SoulLaunchState = 'running' | 'completed' | 'failed' | 'stopped';
/** One launcher soul — a soul a session started by hand through `plan-runner soul` — as its pin draws it. `provider` is the one the pin PAINTS: `result.json`'s word once it landed, `spec.json`'s pin before then. `model` is the model the soul ran on, from the first record that names one: the id `result.json` records once the receipt landed, else the id the child itself announced on its log's init event (there seconds after the launch, which is what names a running soul that took the default model), else the word `spec.json` launched it with — `''` while none names one, which a pin draws as no model at all. `launched_by` is the CLI session id the launcher stamped into `spec.json` when it minted the launch (`null` when none) — the one ownership fact a chat may anchor on live, by EXACT match with its own CLI session id, since a chain's later stages leave no receipt in any transcript. `cost_usd`, `tokens`, `tokens_in`/`tokens_out` and `duration_s` are `null` until the receipt lands. AND ONE HALF OR THE OTHER, NEVER BOTH (operator rule, 2026-09-24): `cost_usd` is PAID dollars, `0` on a soul that rode the operator's Claude subscription, and `tokens*` are THE SUBSCRIPTION'S — `null` throughout on a soul a vendor billed, whose tokens are that vendor's own business. So the pin draws `$0.28 DeepSeek` with no tokens or `1.2M in · 48k out` with no `$`. */
export type SoulLaunchSnapshot = { launch_id: string; launched_by: string | null; dispatcher_work: boolean; role: string; agent: string; brief: string; provider: 'deepseek' | 'claude'; model: string; blocked: boolean; /** Set while the launch is waiting for the box's CPU to have room (`hooks/plan_runner/pacer/cpu_marker.py`'s marker, read while its launcher is alive and its soul has not started): the pin says "Waiting for CPU" with an Override instead of `running`. `null` otherwise. */ cpu_wait: DispatcherCpuWait | null; state: SoulLaunchState; status: string; cause: string; started_at: number; ended_at: number | null; duration_s: number | null; cost_usd: number | null; tokens: number | null; tokens_in: number | null; tokens_out: number | null };
/** The whole picture, pushed on change over `/ws`. `launches` is ordered by `started_at` ascending. `at` is epoch MILLISECONDS, unlike every field inside a snapshot. */
export type SoulLaunchStateEvent = { kind: 'soul_launch_state'; launches: SoulLaunchSnapshot[]; at: number };

// ---------------------------
//----------------- UNIVERSE: the estate map and its live activity ------------

/**
 * One node of the estate map: a star (a tracked file), a body (a directory), a galaxy (a repo), the
 * sun (`core`), or an endpoint (a Postgres database or an MCP server).
 *
 * The keys and the numbers are the crawler's own, carried through untouched — `l`, `t` and `c` come
 * off the git history, and `p` indexes the map's `nodes` array as the one process that wrote them
 * assigned it. Nothing on this side recomputes an index.
 */
export type UniverseNode = {
  /** Basename only: where a node sits is the chain of `p` links above it. */
  n: string;
  /** Parent node index; `-1` for a repo, the sun or an endpoint, which hang off nothing. */
  p: number;
  /** `system` is a directory the crawler's `systems.json` names as an integration folder — one
   *  per outside system the repo talks to — a body like `dir` in every way but the mark. */
  k: 'galaxy' | 'core' | 'dir' | 'endpoint' | 'system' | 'source' | 'config' | 'docs' | 'data-sql' | 'assets' | 'other';
  /** Lines of the file; `0` for a directory or an endpoint, which have no length. */
  l: number;
  /** Epoch SECONDS of the newest commit touching it — what a star's brightness is read from. */
  t: number;
  /** Commits touching it — the churn a star's size and brightness are read from. */
  c: number;
};

/**
 * The whole estate as one payload: every repo the registry covers, flattened into one node list
 * with every index already global. This is `merged.json` as the crawler wrote it, and the only
 * thing the tab reads.
 *
 * `mapId` is the first 12 hex of the four repo HEAD shas joined by a newline, so it changes when,
 * and only when, a repo's HEAD moves: a client holding a different one refetches, and that is the
 * whole invalidation rule. `resolve` is shipped as DATA rather than restated as code — a consumer
 * takes the FIRST entry its path starts with and never re-sorts, because the entries are ordered
 * longest path first and the ordering IS the rule.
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
  /** Logger name → the node of the file that logs under it. */
  loggers: Record<string, number>;
  /** Table name → the node of the file that touches it. */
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
 * One row of the estate's live activity, from a `universe_activity` frame: what happened, where, and
 * how much of it since the last frame. Rows are aggregated before they are sent — the raw stream is
 * an edit per keystroke and an execution per log line, and the wire carries neither.
 */
export type UniverseActivityRow = {
  /** Node index into the map; `-1` when nothing resolved. */
  node: number;
  kind: 'edit' | 'exec';
  /** Raw events this row aggregates since the last frame. */
  count: number;
  /** Epoch MILLISECONDS of the newest raw event in this row — unlike the map's epoch-second stamps. */
  at: number;
  /** A systemd unit name, or `'session'`. */
  source: string;
  /** The Claude session id, when `source === 'session'`. */
  session?: string;
};

/**
 * What the estate's feed puts on the live bus (`universe:*`): the last window's activity COUNTED,
 * never the rows themselves. The bus retains one value per topic and compares each publish by
 * `JSON.stringify`, so a lane carrying the raw stream would stringify the whole payload ten times a
 * second for as long as the estate is busy — the digest is what makes the lane cost a summary.
 *
 * `at` is the newest raw event the window held, epoch MILLISECONDS, and is what a reader measures
 * the digest's staleness against: a quiet minute publishes nothing, so the counts describe the last
 * window that had anything in it rather than the last second that elapsed.
 */
export type UniverseDigest = { edits: number; execs: number; at: number };

// ---------------------------
//----------------- SUBAGENT TRANSCRIPTS ------------
/** What one subagent transcript read answers, mirrored byte-for-byte from the server's `server/shared/types.ts`. `found` is `false` when the session, provider, file or launch cannot be resolved — then `activity` is empty, `total` is 0, `inFlight` is `false` and `finishedAt` is `null`, and "not found" is a 200 carrying this shape, never an HTTP error. `activity` is the LAST 1000 entries (the server's `SUBAGENT_TRANSCRIPT_LIMIT`), each truncated, and `total` is the untruncated count. */
export type SubagentTranscriptResult = { found: boolean; activity: SubagentActivity[]; total: number; inFlight: boolean; finishedAt: string | null };

/** What the widget's transcript view is open on: an `Agent`-tool row addressed by the tool call that spawned it (`id` is that call's `tool_id`), or a launcher soul addressed by its launch id. */
export type SubagentTranscriptTarget = { kind: 'agent' | 'soul'; id: string };

//----------------- JEV SEMANTIC JUDGMENT: switches and the reader ------------
/** The house Jev switches as one answer, mirrored from the server's `JevSwitches`: the master, each scope's STORED value, and each scope's LIVE one. A live field is the pair's actual effect (`master && stored`), not a file of its own — a narrower opt-in counts only while the master is on, and that rule is derived server-side so the panel cannot hold a second opinion about it. A scope added on the server arrives here as two more fields, which is why `JevContent.tsx` draws its rows from a table rather than field by field. */
export type JevSwitchState = {
  master: boolean;
  prompts: boolean;
  promptsLive: boolean;
  toolOutput: boolean;
  toolOutputLive: boolean;
};

/** The Usage-saving mode switches as one answer, mirrored from the server's `SingleSessionSwitches`: the master, each narrower switch's STORED value, and each one's LIVE value (`master && stored`), derived server-side so the panel holds no second opinion about it. */
export type SingleSessionSwitchState = {
  master: boolean;
  cards: boolean;
  cardsLive: boolean;
  inline: boolean;
  inlineLive: boolean;
  auto: boolean;
  autoLive: boolean;
};

/** The Jev reader's whole answer (`jev stats --json`), key for key: the tab draws it and nothing else. `balance` is an ESTIMATE — TypeSafe has no balance API — and `null` when the account file cannot be read; every `usd` is `null` for the same reason. `net` is all-time whatever `range` asked. */
export type JevRange = 'today' | '7d' | '30d' | 'all';
export type JevVerbTally = { calls: number; tokens: number; usd: number | null };
export type JevConsumer = {
  caller: string; calls: number; tokens: number; usd: number | null; share: number;
  avg_latency_s: number | null; unavailable: number; cache_hits: number; refusals: number;
  verbs: Record<string, JevVerbTally>; asks: string | null; source: string | null; mapped: boolean;
};
export type JevDay = { day: string; calls: number; tokens: number; usd: number | null };
export type JevFeedRow = {
  ts: number; caller: string; verb: string; ok: boolean | null; tokens: number | null;
  latency_s: number | null; answer: number | string | null; items: number | null;
};
export type JevReferenceRow = {
  caller: string; asks: string | null; source: string | null; mapped: boolean; retired: boolean; calls_all: number; last_ts: number | null;
};
export type JevSummary = {
  generated_at: number;
  ledger: { present: boolean; rows: number; bad_rows: number; bytes: number; first_ts: number | null; last_ts: number | null };
  switches: { master: boolean; prompts: boolean; tool_output: boolean };
  price: { usd_per_mtok: number | null; credit_usd: number | null; unledgered_tokens: number };
  balance: { credit_usd: number; spent_usd: number; left_usd: number; estimate: true } | null;
  spend: { today_usd: number | null; week_usd: number | null; all_usd: number | null; today_calls: number; week_calls: number; all_calls: number };
  days: JevDay[];
  range: JevRange;
  range_since: number | null;
  totals: { calls: number; tokens: number; usd: number | null; unavailable: number; cache_hits: number; cached_tokens: number; refusals: number; p50_s: number | null; p95_s: number | null };
  consumers: JevConsumer[];
  top: { caller: string; usd: number | null; share: number; asks: string | null } | null;
  net: { lines_in: number; lines_kept: number; chars_saved: number; net_chars: number; by_caller: { caller: string; chars: number }[] };
  feed: JevFeedRow[];
  reference: JevReferenceRow[];
  cache: { path: string; keys: number | null; draws: number | null; bytes: number | null; file_bytes: number | null; error: string | null };
  budget: { counters: { key: string; used: number; mtime: number }[] };
  no_send: { paths: string[]; source: 'file' | 'missing' };
};

// ---------------------------
//----------------- CRON REGISTRY: the tracked record of every scheduled job ------------
//
// The CLIENT MIRROR of the CRON REGISTRY group in server/shared/types.ts, field for field and
// doc-comment for doc-comment, for the Schedules tab. The registry is WRITTEN server-side — by
// the sync, and by the module's CLI door — and read here; nothing in this file mints a shape the
// server does not answer, so a field renamed on the server is a type error here rather than an
// `undefined` on screen.

/** Which of the two things a tracked row is: `cron` is a line the box's crontab runs, `scheduled-prompt` is a message the app will send at a time the operator chose. The kind decides which half of `CronJobState` the row may carry — the two never trade values. Mirrors the server's `CronJobKind` in server/shared/types.ts. */
export type CronJobKind = 'cron' | 'scheduled-prompt';
/** Whose job it is — always `user`: the registry tracks the operator's own crontab and scheduled prompts, and the OS's system cron is not read (operator ruling 2026-09-21: nothing the packages ship belongs on the screen). It stays a field because every stored row and every id carries it. Mirrors the server's `CronJobOrigin` in server/shared/types.ts. */
export type CronJobOrigin = 'user';
/** Every state a tracked job can be in. The four cron values and the three scheduled-prompt values share one union because a row of either kind is read through the same shape — but a row is only ever one kind's set, never a mix. Mirrors the server's `CronJobState` in server/shared/types.ts. */
export type CronJobState =
  | 'ok' | 'failed' | 'missing' | 'unknown'   // a cron row is only ever one of these four
  | 'pending' | 'sent' | 'cancelled';         // a scheduled-prompt row adds these three
/** How far a tracked row has moved from what the box actually holds: `none` when the sync's read agrees with the record, `adopted` when the row was just discovered, `missing` when the line is gone from the box, `changed` when the schedule or the command moved underneath it. Only the CLI door clears drift. Mirrors the server's `CronJobDrift` in server/shared/types.ts. */
export type CronJobDrift = 'none' | 'adopted' | 'missing' | 'changed';
/** One tracked job, exactly as the registry holds it: one crontab line or one scheduled prompt, with everything the screen shows and the sync writes. Every field is declared here — this file reads what the server wrote and invents nothing. Mirrors the server's `CronJob` in server/shared/types.ts. */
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
/** What one sync run did, told as counts rather than as a diff: what the box showed, what the registry gained, what it had to mark gone, and how long the read took. `ok: false` still carries a report — a sync that failed still ran, and the error text is the reason, never an exception thrown at the caller. Mirrors the server's `CronSyncReport` in server/shared/types.ts. */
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

// THE STATE MAPPING, named here so the screen has to invent nothing. A `cron` row's state is
// 'ok' when the sync saw its line on the box, 'missing' when it did not, 'failed' when a reader
// could not answer for it, 'unknown' before any sync. A `scheduled-prompt` row carries
// `ScheduledMessageStatus` ONE-TO-ONE — 'pending' -> 'pending', 'sent' -> 'sent', 'failed' ->
// 'failed', 'cancelled' -> 'cancelled'. Nothing is collapsed: 'pending' is the operator's own
// question and must survive the trip.

/** The whole registry as one read: every tracked job, and the last sync that touched them — the answer `GET /api/schedules` gives. `lastSync: null` means no sync has ever been recorded, which is not the same as a sync that found nothing. Mirrors the server's `CronRegistrySnapshot` in server/shared/types.ts. */
export type CronRegistrySnapshot = {
  readAt: string;
  jobs: CronJob[];
  lastSync: CronSyncReport | null;
};

// ---------------------------
//----------------- CHAT HOST ------------

/** Where the live chat is drawn: `'home'` is the chat tab, `'panel'` the floating panel beside the switcher's FAB, `'window'` a picture-in-picture window. Held by chat-host's provider, read by its slot and hosts and, through `useChatHost`, by the modules that wire it. Never stored — every load opens with the chat home. */
export type ChatPlacement = 'home' | 'panel' | 'window';

/** A move of the live chat between hosts, as its window-bound code hears it. `phase` is 'before' while the chat's node still sits in the host it is leaving (flush what a closing window would lose) and 'after' once it stands in the new one; `floating` says whether the host it lands in is a floating one (the panel or the picture-in-picture window) rather than the chat tab. Read through `useHostMove`. */
export type HostMove = { phase: 'before' | 'after'; floating: boolean };

/** What `HostWindowProvider` hands its subtree: the window the subtree is drawn in (the opener's own `window`, or a picture-in-picture window), and a subscription to every move of the chat between hosts. Built by chat-host's provider and read by `src/shared/context/HostWindowContext.tsx`, so it lives here rather than in either file. */
export type HostWindowValue = {
  hostWindow: Window;
  subscribeMove: (listener: (move: HostMove) => void) => () => void;
};

/** The FAB's drawn rect held outside React's state, in the shape `useSyncExternalStore` reads (`subscribe` and `getSnapshot`) plus the one write, `set`. Built by chat-host's `createAnchorStore` and held by its provider, whose `reportAnchor` writes it and whose floating panel is the only reader — so a drag of the FAB re-renders the panel and nothing else. An unchanged rect keeps the old object, which is what lets the snapshot be compared by identity. */
export type AnchorStore = {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => DOMRect | null;
  set: (rect: DOMRect | null) => void;
};

/** Where the floating panel stands and how big it is, in viewport pixels, as `panelPlacement` computes it from the FAB's rect. `grip` is the panel's corner farthest from the FAB, where the resize handle goes. Named by both the geometry (chat-host's `panelGeometry.ts`) and the panel component that draws it, so it lives here. */
export type PanelPlacement = {
  left: number;
  top: number;
  width: number;
  height: number;
  grip: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
};

// ---------------------------
//----------------- APPLICATION SWITCHER ------------

/** One half of the switcher's layer. With dual screen off only `left` is ever drawn. Read by the switcher's context, its front-pane hook, its layer and its pane; `AppPane` writes it onto the frame as `data-pane-side`. */
export type PaneSide = 'left' | 'right';

/**
 * One of the layer's two slots: the app it shows (or nothing), the url that app is framed at, and the
 * nonce a Reload bumps.
 *
 * The URL IS RESOLVED AT THE OPEN SITE and travels with the slot. Resolving `{host}` needs the page's
 * own address, and this module has exactly one place that reads it — the drawer's rows, which is also
 * the place that has to decide whether a row is this app looking at itself. Doing it again in the
 * layer would be a second reader of the same fact and a second answer to disagree with it.
 */
export type PaneSlot = { appId: string | null; src: string | null; reloadNonce: number };

/** The application in front of the switcher's layer, with the url its pane frames. Answered by the switcher's `useCurrentApplication`; read by whoever needs to know what the reader is looking at (the chat door asks it for the application's project). */
export type CurrentApplication = { app: AppEntry; src: string };

/** The chat's one door, as the FAB, the radial, the palette and the hotkey use it. Built by project-workspace's `useChatDoor`, the one place that knows which conversation an application brings; handed to the switcher's `useSwitcherActions` and its FAB. */
export type ChatDoor = {
  /** Whether the live chat is floating (the panel or the picture-in-picture window) rather than home. */
  floating: boolean;
  /** A reply landed in the chat's conversation while the chat was out of sight; the FAB draws it as its dot while the chat is not floating. */
  unread: boolean;
  /** Collapses a floating chat; else floats it and brings the front application's project. MUST run inside the press. */
  toggle: () => void;
  /** Brings a floating chat home. */
  collapse: () => void;
};

/** One of the switcher's five acts, as data: drawn as the radial's items and as the palette's Applications group, from one list. Built by `useSwitcherActions` in the order the operator reads them. */
export type SwitcherAction = {
  key: 'chat' | 'applications' | 'reload' | 'close' | 'open-in-tab';
  /** The words the item shows, already translated. */
  label: string;
  /** Short English search words the palette matches, as the Navigate rows' `keywords` carry. */
  keywords: string;
  icon: ComponentType<{ className?: string }>;
  /** True when the act has nothing to act on (no application up); the item stays in place, greyed. */
  disabled: boolean;
  /** The key the act answers to, as printed beside it — the chat's hotkey; null for the rest. */
  shortcut: string | null;
  run: () => void;
};

// ---------------------------
//----------------- AUTH TRACE: why a page ended, or refused to end, its session ------------

/** One record of an auth decision, kept in localStorage by authTrace.ts and handed to the server's journal (POST /api/auth/client-events) by AuthContext once a session is up again. It holds the SHAPE of the token involved (age, time to expiry) and never the token, and its url is a path with no query string. `outcome` is `signed-out` when the page dropped the session, `ignored` when a verdict was set aside because it was about a different token than the one now stored, or a refreshed token was refused because it was expired, older than the stored one (a replay from the browser's HTTP cache) or arrived with no session held (either way the stored session, if any, is untouched), `followed` when the page adopted a change another tab made to the shared session. */
export type AuthTraceEvent = {
  at: string;
  trigger: string;
  outcome: 'signed-out' | 'ignored' | 'followed';
  url: string | null;
  method: string | null;
  status: number | null;
  authError: string | null;
  /** `none` when the request carried no token, else `token`. */
  sent: 'none' | 'token';
  /** How the token now in storage relates to the one the verdict is about. */
  stored: 'none' | 'same' | 'different';
  tokenAgeHours: number | null;
  tokenExpiresInHours: number | null;
  page: 'visible' | 'hidden';
  pageAgeMinutes: number;
  /** How many identical decisions in a row this record stands for; a burst of refusals is one record, so it cannot push the cause out of the ring. */
  count: number;
};

// ---------------------------
//----------------- ROADMAP TREE: what the roadmap's tree and its panel share ------------

/**
 * A feature's state as its dot paints it: the feature's word, except that an unshipped feature held back
 * by its own, its epic's or its milestone's blocked reason is `blocked`. Derived once, by the roadmap
 * module's `layoutTree`, and read from its `dots` map by the tree and by the panel's feature rows, so the
 * two cannot disagree about a feature. `inFlight` is the word `in flight` spelled as a key. The panel's
 * milestone and epic rows borrow three of its paints for their own words (reached or complete is
 * `shipped`, in progress `inFlight`, anything else `idea`).
 */
export type RoadmapDotState = 'shipped' | 'inFlight' | 'designing' | 'proposed' | 'idea' | 'blocked';

/**
 * What the roadmap's tree has selected: the roadmap itself, which a press on the goal selects, or one
 * milestone, epic or feature by its name. The tree marks it with its dotted halo and says it as its words
 * (`tree/RoadmapTree` and `tree/treeWords` in the roadmap module), and the panel under the tree draws its
 * details, whose rows hand back the selection of their own item (`panel/TreePanel` and its bodies); a name
 * the picture no longer holds reads as nothing selected.
 */
export type RoadmapTreeSelection = { kind: 'roadmap' } | { kind: 'milestone' | 'epic' | 'feature'; name: string };

// ---------------------------
//----------------- THE HOOP: the kit's set of things as slots on a band round a core, and what its painter and its users share ------------

/**
 * How a thing on the kit's hoop (`Hoop`) stands, drawn in the square on its slot's face: `asleep` the frame alone (a chat with no
 * live host, a bug in the backlog, a silent machine, a proposal that ended), `idle` the square lit and still, `working` a ring of
 * accent dashes turning in it, `waiting` the square filled in the accent and breathing (a word is owed), `done` the square green
 * (finished, passing), `failed` the square in the danger ink, and `more` three dots: a run's further things, past what its run shows.
 */
export type HoopSlotState = 'asleep' | 'idle' | 'working' | 'waiting' | 'done' | 'failed' | 'more';

/**
 * One thing on the kit's hoop, a slot on its band. `id` is its key, never shown. `group` is the run it stands in (a folder, a lane,
 * a state; null for none) and `groupName` the run's name, written along the ground (null writes none): a run's things stand side by
 * side. `title` and `words` are read out under the hoop while it faces you: its name, then how it stands in words. `state` is its
 * square (`HoopSlotState`); `edge` how much of its top edge is lit, 0 to 1 (whole for a chat's reply unread, a bug's checklist done,
 * a machine's checks passing); `beads` one bead along its foot for each helper at work, in its model's material (three at most are
 * drawn); `height` how tall it stands, as a share of the band (1 when absent): a thing that matters more stands taller. Made by the
 * sidebar module's `SessionsHalo`, the kanban module's `bugHoop` and `proposalHoop` and the cerberus module's `fleetHoop`; drawn by
 * the kit's `hoopPainter`.
 */
export type HoopSlot = {
  id: string;
  group: string | null;
  groupName: string | null;
  title: string;
  words: string;
  state: HoopSlotState;
  edge: number;
  beads: readonly SubagentDot[];
  height?: number;
};

/**
 * A dealing between what stands in a hoop's middle and one of its things: the thing by id, and the way the words go (`in`: read from
 * it; `out`: written to it). The kit's `Hoop` draws it as a line from the core's edge to that slot, a bead travelling it.
 */
export type HoopLink = { id: string; way: 'in' | 'out' };

/**
 * What the kit's `Hoop` answers through its ref: where a thing's slot stands on the page right now (`pointOf`, the middle of its top
 * edge; null for a thing not on the hoop), for an `Opening` to hang from; and its direction from the hoop's middle (`azimuthOf`,
 * degrees counter-clockwise from three o'clock), for a core that reads from it or writes to it.
 */
export type HoopHandle = {
  pointOf: (id: string) => AstrolabePoint | null;
  azimuthOf: (id: string) => number | null;
};

/**
 * How a screen shows the set its instrument turns through: `hoop`, the slots on a band round the core; `list`, the same things as
 * plain rows under the core, run by run (the kit's `HoopList`), for a set too crowded to read round a band. Chosen with the kit's
 * `HoopViewSwitch` in the screen's head and kept on the device (`useHoopView`); read by the kanban module's `BugInstrument` and the
 * cerberus module's `CerberusInstrument`. Docked at a foot an instrument is always its hoop. The sessions home reads it too, where
 * `hoop` is its own form, the board of folders side by side, and `list` the same chats as rows (the sidebar module's `SessionsBoard`).
 */
export type HoopView = 'hoop' | 'list';

/**
 * The one measure an instrument's core wears (the kit's `InstrumentCore`): a flat ring round the body, filled clockwise from twelve
 * (`value`, 0 to 1), named on a plate when it is pointed at (`label` · `detail`). It is grey until it passes `warn` (0.8 when absent),
 * then yellow, then red from `danger` (1 when absent); a measure that is never a load, such as a share finished, passes thresholds it
 * cannot reach.
 */
export type InstrumentMeasure = { value: number; label: string; detail?: string; warn?: number; danger?: number };

/**
 * One subagent still at work, as the dot a chat draws for it: the core its model wears (the shared `useCoreMaterials`, the reader's
 * choice for each model), or null for an agent whose model is not known. Made by the sidebar
 * module's `subagentDots`; drawn by its `SessionTile` and by the kit's `hoopPainter` as a slot's beads.
 */
export type SubagentDot = CompanionMaterial | null;

// ---------------------------
//----------------- ROADMAP STACK: what the roadmap's stack, its painter and its face share ------------

/**
 * One plan in flight as a wall on the ring, laid out once by the roadmap module's `layoutStack` and read by the
 * stack's painter (`utils/stackPainter`), its canvas (`stack/RoadmapStack`), its presses (`stack/StackAct`) and its card
 * (`stack/StackCard`). `plan` is the dispatcher's own plan, which the presses turn on. `feature` is that plan in the
 * roadmap's words: the feature it is on whichever roadmap holds it, with `epic` and `milestone` its own there, or a
 * feature read off the plan with both `null` when no roadmap holds it. `kind` is which of the ring's three kinds it is. `at` and
 * `width` are its place and its room round the ring, in radians. `frame` is how tall it stands, as a share of a full wall:
 * how far along its path the feature is. `fill` is how much of that frame is built, the share of its tasks done. `tone` is
 * what it says in colour beside its form: `danger` when it is blocked (by its own, its epic's or its milestone's reason)
 * or stalled, `warn` when it waits on the operator. `unseen` is a wall said in the positive colour, standing over the
 * rest: a finished one, until it is dismissed. `attention` orders what asks for him: 3 a word he owes, 2 finished,
 * 1 stalled, 0 nothing.
 */
export type RoadmapStackWall = {
  feature: RoadmapFeature;
  epic: RoadmapEpic | null;
  milestone: RoadmapMilestone | null;
  plan: DispatcherPlan;
  kind: RoadmapStackKind;
  at: number;
  width: number;
  frame: number;
  fill: number;
  tone: 'danger' | 'warn' | null;
  unseen: boolean;
  attention: 0 | 1 | 2 | 3;
};

/** The three kinds of plan the ring holds: finished and not yet dismissed, being built (at work, or stalled at it), and held (waiting for its Start or its turn, stopped, parked, or still being designed and cut). */
export type RoadmapStackKind = 'finished' | 'building' | 'held';

/**
 * One ring of walls, in ring order. What is in flight is ONE ring (`layoutStack`); the painter lays out however many it is handed.
 * `name` is the ring's key across pictures. `span` is how much of the ring its walls take, in radians:
 * the walls keep a readable width and leave the rest of the rim bare.
 */
export type RoadmapStackTier = {
  name: string;
  walls: RoadmapStackWall[];
  span: number;
};

/** What a press on the stack asks its face to open: a feature's card, by the feature's name. */
export type RoadmapStackTarget = { kind: 'feature'; name: string };

/**
 * What the stack's owner can ask of it: bring a feature's wall to the front, on whichever ring it stands. Handed out
 * by `stack/RoadmapStack` and held by `RoadmapStackFace`, for a feature's row pressed in an epic's card.
 */
export type RoadmapStackHandle = { face: (name: string) => void };

/**
 * What the stack's painter reports after each frame, so the canvas can say it in words: the ring in front (`tier`, an index
 * into the tiers), the wall that faces the pointer there, and the ring the operator is pointing at or has chosen with a
 * first tap (`shown`, -1 for none). `readingTop` is where the words go, in the canvas's own pixels, under the stack. `grown` is how far up it stands, 0
 * resting as its small circle to 1 standing; a stack with no rest is always 1.
 */
export type RoadmapStackFrame = { tier: number; facing: RoadmapStackWall | null; shown: number; readingTop: number; grown: number };

/**
 * Where the roadmap's stack rests as one small circle, in the pixels of the box it is drawn in: its middle and its radius. Given by the page that keeps the
 * stack small until it is pressed (project-workspace's sessions home, through the roadmap module's `RoadmapCircle`), handed down `stack/StackOf` and
 * `stack/RoadmapStack` to the painter (`utils/stackPainter`).
 */
export type RoadmapStackRest = { cx: number; cy: number; radius: number };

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

/** One save from the Claude API keys card: `key` only when the reader typed a new one, and any setting left out keeps what the slot holds — `renewsDay: null` clears the renewal day deliberately. Sent to PUT /api/settings/claude-api/:slot, whose body is never logged or echoed. */
export type ClaudeApiKeySave = {
  key?: string;
  label?: string;
  creditUsd?: number;
  renewsDay?: number | null;
};

/** What the Claude API keys card draws, and what its hook returns: the door's picture (`{unreadable:true}` when it could not be read, `null` while the read is on the wire), the slot a write is in flight on, the door's own words for a refused save with the slot they belong to, and the three acts — `save` resolving true only on SAVED, `remove`, and `refresh`, the retry. */
export type ClaudeApiCardView = {
  picture: ClaudeApiPicture | ClaudeApiUnreadable | null;
  savingSlot: number | null;
  refusal: { slot: number; words: string } | null;
  save: (slot: number, body: ClaudeApiKeySave) => Promise<boolean>;
  remove: (slot: number) => Promise<void>;
  refresh: () => Promise<void>;
};

// ---------------------------

//----------------- KAYLEE STATION ------------

/**
 * How wide the window is, by the station's two edges: `wide` (1360 px and up), `laptop` (a small laptop's window, 1024 px and up)
 * or `narrow` (below 1024 px, a phone included), where the station is always compact. Read from the window's width on `resize`
 * by the station's context and handed to every region as `StationRegionProps.tier`.
 */
export type StationTier = 'wide' | 'laptop' | 'narrow';

/**
 * How the station's shell arranges its regions: `wide` and `laptop` (the scene: the companion or the stage in the center, a rim
 * on either side that opens only while something in it is true, the dock across the foot; a laptop's rims are narrower),
 * `compact` (one column under the companion's head, one switch between its sections) or `phone` (the head as the top row, the
 * section in the middle, a bottom bar of the sections round the talk control, for the thumb). Computed by `StationShell` from the
 * window's `tier`, `useStation().phone` and your `compact` switch: compact below 1024 px (the tier `narrow`) and wherever the
 * switch is on. Drawn by `StationShellView`, which draws the bar in every arrangement but the phone's.
 */
export type StationArrangement = 'wide' | 'laptop' | 'compact' | 'phone';

/**
 * Every place the station remembers a scroll position for: its regions and the `stage`. The key of the station's scroll
 * memory, written when a region scrolls and put back when the page reloads or the layout moves a region. The names of the
 * regions removed with the old station stay, so a stored record still reads.
 */
export type StationRegion = 'strip' | 'live' | 'sessions' | 'corner' | 'head' | 'conversation' | 'dock' | 'talk' | 'needs' | 'stage';

/**
 * The station's own preferences, as a stored record may still hold them (nothing reads them since the old regions were removed): `stripCollapsed` (the strip is folded),
 * `cornerOpen` (the corner is open), `compact` (his switch for the one-column arrangement), `asleepOpen` (the left rail's fold
 * of his asleep chats is open), `completeOpen` (its fold of the roadmap's complete epics is open), `compactSection` (the
 * section the one-column arrangement shows, a `StationCompactSection`), `compactSectionAside` (the section he was in when the
 * stage pulled him to it, which clearing the stage returns him to: a `StationCompactSection` other than `stage`, or none) and
 * `herView` (how her column draws her, a `StationHerView`).
 */
export type StationPrefKey =
  | 'stripCollapsed' | 'cornerOpen' | 'compact' | 'asleepOpen' | 'completeOpen' | 'compactSection' | 'compactSectionAside' | 'herView';

/**
 * How her column draws her, held per device by the station pref `herView` and chosen by the toggle in her head: `portrait` (the
 * default: her face, large and undisced, over the words of her latest answer alone) or `chat` (her face in its disc over her
 * whole conversation with him). Read only by the station's memory, when it reads a stored record.
 */
export type StationHerView = 'portrait' | 'chat';

/**
 * The section the one-column station shows under her head: `conversation` (her conversation, her draft and the box to type to
 * her), `needs` (what needs him), `where` (his sessions, the roadmap and her memory corner) or `stage` (whatever is in focus).
 * Held per device by the station pref `compactSection`; drawn by the compact arrangement (its switch) and the phone's (its bar).
 */
export type StationCompactSection = 'conversation' | 'needs' | 'where' | 'stage';

/**
 * The props every region of the station's layout takes: the `tier` it is drawn in, and its `density`: `full` in the columns,
 * `compact` in the one-column arrangement, where a region whose drawing differs draws its denser form (one-line rows, her
 * controls behind one menu) and every other region draws as in full. A region draws itself for what it is given and never
 * reads the window's width or the arrangement on its own.
 */
export type StationRegionProps = { tier: StationTier; density: StationDensity };

/**
 * How densely a region of the station draws: `full` (the columns) or `compact` (the one-column arrangement). The second half
 * of `StationRegionProps`, and the prop each region's view takes.
 */
export type StationDensity = 'full' | 'compact';

/**
 * One word or line the station draws: its locale `key` and its `english`, the `defaultValue` it is drawn with when the locale holds
 * none. The station's tables of words (the rail's fault lines, its item's status words, the ask's wells, `STATION_NEED_KINDS`)
 * are made of these, so each is drawn as `t(words.key, words.english)`.
 */
export type LocaleWords = { key: string; english: string };

/**
 * What an item of the station's right rail says it is: its need's kind (`StationNeed.kind`), with a chat's ask told apart by its
 * own kind (`StationAskKind`: a `permission`, a `question` the chat asked, a `plan` to approve) — seven in all. The key of
 * `STATION_NEED_KINDS`, which gives each its glyph, its word, its tone and its one act.
 */
export type StationNeedKind = Exclude<StationNeed['kind'], 'ask'> | StationAskKind;

// ---------------------------

//----------------- AT WORK: every agent running now, on Autopilot's first face ------------

/**
 * The places of the At work floor, in the floor's order: the chats, Kaylee, the roadmap's work (plan stages and planners), the bug
 * board's (card stages), the heals, and R&D (the scouts and the house's own work: Optimizations, Housekeeping). Read by the at-work module.
 */
export type AtWorkPlace = 'chats' | 'kaylee' | 'roadmap' | 'bugs' | 'heal' | 'rnd';

/**
 * Where an agent's Open goes: its chat (floated over the floor), its plan's card on the roadmap, its bug card's drawer, another face of
 * Autopilot (Heal, R&D, Housekeeping), or Kaylee's panel. Built by the at-work module's roster and pressed by its opening.
 */
export type AtWorkDoor =
  | { kind: 'chat'; sessionId: string }
  | { kind: 'plan'; plan: string }
  | { kind: 'ticket'; board: string; card: string }
  | { kind: 'face'; face: 'heal' | 'rnd' | 'housekeeping' }
  | { kind: 'kaylee' };

/**
 * ONE AGENT ON THE AT WORK FLOOR, as the at-work module's roster (`useAtWorkRoster`) joins it from what the app already holds: a running
 * chat, Kaylee, a dispatched soul (a card's or a plan's stage, a planner, a scout, a hand-launched soul), a heal, or a plan or a card
 * that asks for a word. `id` is its own key across readings (`chat:<id>`, `soul:<launch id>`, `heal:<id>`, `ask:<…>`, `kaylee`).
 *
 * `state` is the core's form: a chat with helpers out is writing (dispatching), a soul's form follows the work its role names (a
 * builder writes, a reviewer or a scout reads, the rest think), anything that waits on the reader listens. `link` names another agent
 * on the floor it is turned to (Kaylee's chat). `since` is when it started, in ms, or null where nothing says. `tokens` and `costUsd`
 * are what it has spent where a record says so (a soul's receipt is written when it ends), never a guess. `phase` is `working` while
 * it runs, then `landed` (it ended well) and `leaving` for the moments its core takes to go.
 */
export type AtWorkAgent = {
  id: string;
  place: AtWorkPlace;
  title: string;
  role: string;
  project: string | null;
  model: string | null;
  provider: 'claude' | 'deepseek' | null;
  state: 'idle' | 'thinking' | 'reading' | 'writing' | 'speaking' | 'listening';
  /** What it is doing, in words: Kaylee's own, a chat's ask or its helpers, else the words for its form. */
  doing: string;
  since: number | null;
  /** The models of the helpers it has out, one entry each (`''` for a model not recorded). */
  helpers: readonly string[];
  link: string | null;
  phase: 'working' | 'landed' | 'leaving';
  /** The word its landing says ("Done", "Healed"); null while it works. */
  pip: string | null;
  tokens: number | null;
  costUsd: number | null;
  door: AtWorkDoor | null;
};

/** An agent the runner holds at the door while the box's CPU is over its line: its launch (Start now names it), when it began waiting (ms), and the gate's own words. */
export type AtWorkWaiting = { launchId: string; title: string; role: string; model: string | null; place: AtWorkPlace; since: number; words: string };

// ---------------------------

//----------------- PLACES: the places rail and its dial, the trail and the palette's Places group ------------

/** One thing that landed today, as the Today page lists it (the debrief module): a bug's card done (`detail` its board), a heal ended (`title` its kind, `detail` the rows it closed), an R&D candidate filed (`detail` its source). `at` is when, in ms. */
export type DebriefLanding = { kind: 'bug' | 'heal' | 'candidate'; key: string; title: string; detail: string; at: number };
/** A run worth a line on the Today page: days in a row with a bug fixed, heals landed in a row since one was blocked, R&D candidates adopted. */
export type DebriefStreak = { kind: 'bugDays' | 'healsClean' | 'adopted'; count: number };
/** What of the work that runs itself last landed while the page was open: a bug's card fixed, a heal ended, a scout come back. */
export type AutopilotLanded = 'bug' | 'heal' | 'scout';
/** Autopilot as the dial says it (project-workspace's `useAutopilotPulse`): whether any of it is running now, and what last landed (for a few seconds, then null). */
export type AutopilotPulse = { working: boolean; landed: AutopilotLanded | null };
/** A routine the autopilot switches (the house's `hooks/autopilot`): At work draws each, the workspace's quiet line names it. */
export type AutopilotRoutineKey = 'bug-hunters' | 'bug-fixers' | 'test-suite' | 'rnd-scouts' | 'optimizations' | 'housekeeping' | 'heals';
/**
 * One routine as GET /api/autopilot reads it: `on` its own switch (kept under the master; null when its home could not be read),
 * `effective` what applies now (the master AND its own), `running` its agents out now (null when not counted) and `next` its next
 * scheduled start (ISO 8601), null when it has none.
 */
export type AutopilotRoutine = { key: AutopilotRoutineKey; name: string; on: boolean | null; effective: boolean; running: number | null; next: string | null };
/** The autopilot as the server reads it from the house: the master, how many agents are still out, and the seven routines. */
export type AutopilotPicture = { master: boolean; stillRunning: number; routines: AutopilotRoutine[] };
/** A place of the navigation that is several screens behind one mark and one strip (the shared `PLACE_GROUPS`). */
export type PlaceGroupId = 'autopilot' | 'roadmap' | 'cerberus' | 'insights';

/**
 * A place the app's navigation leads to, by the name the reader knows it by: the two pages over the workspace (`home`, `station`), the
 * last chat (`chat`), the workspace's screens (`roadmap` is the `runner` view, `bugs` the `kanban` view, the others by their own ids)
 * and Settings, a door. The dial draws each at a fixed bearing, so a place keeps its angle whatever else is there.
 */
export type PlaceId = 'home' | 'station' | 'roadmap' | 'bugs' | 'suite' | 'autopilot' | 'insights' | 'chat' | 'rnd' | 'cerberus' | 'analytics' | 'inbox' | 'api' | 'universe' | 'schedules' | 'rules' | 'accounts' | 'settings';

/**
 * One place as the navigation lists it, resolved for the page on screen: its name (the chat's own title for `chat`), its glyph (which
 * is all the rail draws of it), the ring it stands on (the five visited most on the inner, the rest on
 * the outer), whether it is where the reader is (`here`), the words the palette's search also matches, what waits there (`mark`, or null
 * while nothing does), and `go`, the press that takes the reader there (to the part that answers the mark, when one stands). Built by
 * project-workspace's `PlacesProvider`; read by its rail (`PlacesRail`), its menu's dial (`PlacesDial`) and its command palette's Places group.
 */
export type Place = {
  id: PlaceId;
  label: string;
  icon: ComponentType<{ className?: string; strokeWidth?: string | number }>;
  ring: 'inner' | 'outer';
  here: boolean;
  keywords: string;
  mark: PlaceMark | null;
  go: () => void;
};

/**
 * What waits at a place, drawn as a bead over its glyph on the rail and, gathered, on the dial of the press that brings the rail up: `owed`, a word of the
 * reader's is owed there (the accent, breathing); `done`, work finished there that has not been looked at yet (the green tick). `words`
 * say what, after the place's name: in its tooltip, and to a reader of the screen. Built by project-workspace's `PlacesProvider`
 * from the figures each place's own screen already reads; drawn by its `PlacesRail` and `PlacesMenu`.
 */
export type PlaceMark = {
  kind: 'owed' | 'done';
  words: string;
};

/**
 * One step of the trail: a place the reader has stood on in this page's life, newest last. `key` tells two steps apart (`home`,
 * `station`, `view:<tab>`, `chat:<session id>`), `label` is its name and `kind` the sort of place it is, said under the name. Recorded
 * by project-workspace's `PlacesProvider`, which also takes the reader back to one; drawn by its `PlaceTrail`, the course a held back
 * arrow opens.
 */
export type PlaceTrailStep = {
  key: string;
  label: string;
  kind: 'page' | 'screen' | 'chat';
};

/**
 * A page inside a screen claiming the screen's one way back while it stands (`shared/context/HeadBackContext`): the head's back arrow
 * then steps up to where it says, named `label` ("All carriers"), and goes there by `onBack`; the head's title says `title` ("Allstate")
 * under an eyebrow of the screen's name and `within`, the levels the page stands inside, outermost first ("Bulletins"). Claimed by the
 * carrier-bulletins module's `CarrierPages` and `PageScreen` and the affected-areas module's `TourScreen` and `PanoScreen`; drawn by
 * project-workspace's `ScreenHead`.
 */
export type HeadBackClaim = {
  label: string;
  onBack: () => void;
  title?: string;
  within?: string[];
};

/**
 * The way back every head's back arrow takes when no page inside the screen claims it: `label` names the place it goes to (the place
 * the reader stood on before this one: a page, a screen, a chat by its title; Kaylee Station or Home when nothing stands behind),
 * `place` is that place's key as the places' trail keys it (`home`, `station`, `view:<tab>`, `chat:<session id>`), and `go` goes
 * there, one step back as a browser's back is. Kept by project-workspace's `PlacesProvider` (`shared/context/HeadBackContext`'s
 * `WayBackProvider`); read by project-workspace's `ChatHead` and `ScreenHead`, the kanban module's `BugHead` and the station module's
 * `StationShell` (which carries the roadmap home along when `place` is the home).
 */
export type WayBack = {
  label: string;
  place: string;
  go: () => void;
};

//----------------- SOUNDS: the app's sound set (src/shared/sounds) ------------

/**
 * One of the app's sounds, by the moment it marks: a question or a permission prompt waiting in a chat (`asking`), a plan on the roadmap
 * stopped on an ask (`planAsks`), a turn ended (`finished`), and Kaylee's ears opening and closing a recording (`listenOpen`,
 * `listenClose`). Played by `shared/sounds`; named by `shared/utils.ts`'s notification sounds and the companion module's earcons.
 */
export type SoundName = 'asking' | 'planAsks' | 'finished' | 'listenOpen' | 'listenClose' | 'bugFixed' | 'healLanded';
