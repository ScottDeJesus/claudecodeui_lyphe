import {
  expireAuthSession,
  getStoredAuthToken,
  storeAuthToken,
} from '@/shared/authToken';
import type { GinaAsideBody, GinaBugBody, GinaFeatureBody, GinaNotesState } from '@/shared/daybook-feedback-types';
import type { AuthTraceEvent, AutopilotRoutineKey, CerberusEnrollInput, CerberusLabelInput, CerberusMuteInput, CerberusPromoteInput, ClaudeApiKeySave, DeepseekRange, DispatcherAsk, DispatcherEpicsWord, DispatcherModelChoice, DispatcherQueueMove, FileLinePatch, JevRange, NoteInput, NtfySettingsInput, ProposalPromoteTarget, SaveOrder, SimpleListItemRef, SimpleListPosition, SubagentTranscriptResult, VocabularyEntry, VoiceProvider, VoiceSettingsPatch, WriteAttempt } from '@/shared/types';
import type { RndScheduleChange, RndScoutsRun } from '@/shared/rnd-types';
import type { AreteSettingsChange } from '@/shared/arete-types';
import type { AgentLaunchDefaultsChange, AgentLaunchRowChange } from '@/shared/agent-launch-types';
import type { MarkRequest, MissedRequest, Queue, ReadRequest, ThresholdRequest, UnderstandingMarkRequest } from '@/shared/affected-areas-types';
import type { CerberusCatalogEntryInput } from '@/shared/cerberus-types';
import type { CompanionSettings } from '@/shared/companion-types';
import type { KanbanPriority } from '@/shared/kanban-types';
import type { ClaudeUpdateApplyRequest } from '@/shared/claude-update-types';
import type { RoadmapWriteBody } from '@/shared/roadmap-types';
import type { StationAskAnswer } from '@/shared/station-types';
import type { RuleSourceId } from '@/shared/rules-types';
import type { SuiteQuery } from '@/shared/test-suite-types';
import type { UploadRunsWindowDays } from '@/shared/upload-runs-types';
import type { SchedulingWindowDays } from '@/shared/scheduling-report-types';
import type { CodexAction, CurateRequest } from '@/shared/codex-review-types';
import { IS_PLATFORM, companionClientId, recordingFileName } from '@/shared/utils';
import { readVoiceConfig, voiceConfigHeaders } from '@/shared/voiceConfig';
import { synthesizeOnOwnEndpoint } from '@/shared/voiceDirect';

// Headers are a plain record rather than the full `HeadersInit` union so the
// defaults below can be merged with a caller's headers by spreading.
export type ApiRequestOptions = Omit<RequestInit, 'headers'> & {
  headers?: Record<string, string>;
  /** Overrides `REQUEST_TIMEOUT_MS`. `0` waits forever, for a caller that means to. */
  timeoutMs?: number;
};

/**
 * The ceiling on a whole request — headers AND body, because `AbortSignal.timeout` is a
 * wall-clock deadline on the entire exchange, not a first-byte one.
 *
 * A browser does NOT time these out on its own: when the API restarts under a keep-alive
 * socket — a dev-supervisor bounce, a tab woken after sleep — the request the page sends is
 * written into a connection nobody will ever answer, and `fetch` waits on it forever. That is
 * what left the app sitting on "Loading authentication state…" with no way out but a manual
 * reload, since the boot gate awaits exactly such a request.
 *
 * Since it covers the body, anything whose length belongs to the WORK rather than to the
 * network opts out with `NO_REQUEST_TIMEOUT` — an install that shells out to npm, a
 * self-update, a file whose bytes take longer than this to arrive over a slow link.
 */
export const REQUEST_TIMEOUT_MS = 30_000;

/** Opt-out for a request whose length is the work's, not the network's. */
export const NO_REQUEST_TIMEOUT = 0;

/**
 * The gate's own, much shorter deadline: nothing is on screen but a spinner until these two
 * answer, and AuthContext retries them — with a LONGER deadline each attempt, so a cold or
 * loaded server gets waited out rather than declared unreachable at four seconds while six
 * abandoned requests pile onto it.
 */
export const BOOT_REQUEST_TIMEOUTS_MS = [4_000, 8_000, 12_000] as const;

/**
 * The whole gate's wall clock, not one request's. The ladder above is ~25s per request and the
 * gate makes TWO in sequence, so without a shared budget the spinner could stand for ~50s while
 * the code claimed 25 — the retries stop when this is spent, whichever request is in hand.
 */
export const BOOT_TOTAL_BUDGET_MS = 25_000;

/**
 * The least any single boot request may be given, even with the shared budget nearly spent.
 * The gate's second request would otherwise inherit whatever milliseconds the first left it and
 * "fail" instantly, which reported an unreachable server that had just answered.
 */
export const BOOT_REQUEST_FLOOR_MS = 3_000;

/**
 * A signal that aborts on the deadline — unless the caller brought its own (it owns
 * cancellation then) or the body is an upload, whose duration belongs to the file.
 *
 * `AbortSignal.timeout` is absent on older WebKit (iOS 15), which this app can be installed on
 * as a PWA. Its absence has to cost the DEADLINE, not the request: calling it there throws
 * synchronously inside the auth boot, and the user was then told the server could not be
 * reached while it was answering perfectly.
 */
const supportsTimeoutSignal = () => typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function';

export const requestTimeoutSignal = (timeoutMs: number): AbortSignal | undefined => (
  supportsTimeoutSignal() ? AbortSignal.timeout(timeoutMs) : undefined
);

const timeoutSignal = ({ signal, body, timeoutMs = REQUEST_TIMEOUT_MS }: ApiRequestOptions) => {
  if (signal || body instanceof FormData || timeoutMs <= 0) {
    return signal;
  }
  return requestTimeoutSignal(timeoutMs);
};

// Utility function for authenticated API calls
export const authenticatedFetch = (
  url: string,
  options: ApiRequestOptions = {},
): Promise<Response> => {
  const token = getStoredAuthToken();

  const defaultHeaders: Record<string, string> = {};

  // Only set Content-Type for non-FormData requests
  if (!(options.body instanceof FormData)) {
    defaultHeaders['Content-Type'] = 'application/json';
  }

  if (!IS_PLATFORM && token) {
    defaultHeaders['Authorization'] = `Bearer ${token}`;
  }

  const { timeoutMs: _timeoutMs, ...requestInit } = options;

  return fetch(url, {
    ...requestInit,
    signal: timeoutSignal(options),
    headers: {
      ...defaultHeaders,
      ...options.headers,
    },
  }).then((response) => {
    const refreshedToken = response.headers.get('X-Refreshed-Token');
    if (refreshedToken) {
      storeAuthToken(refreshedToken, { trigger: 'refresh-header', url, method: requestInit.method ?? 'GET', status: response.status });
    }
    const authError = response.headers.get('X-Auth-Error');
    if (authError) {
      expireAuthSession({ trigger: 'request-verdict', token, url, method: requestInit.method ?? 'GET', status: response.status, authError });
    }
    return response;
  });
};

// ─── Request helpers ────────────────────────────────────────────────────────
// Every endpoint below goes through these so verb, JSON encoding and query
// serialization stay consistent across the whole frontend.

type QueryValue = string | number | boolean | null | undefined;

// Serializes a query object into `?a=1&b=2` (or an empty string). Empty and
// `false` values are dropped so optional flags can be passed unconditionally.
const query = (params: Record<string, QueryValue>): string => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined || value === '' || value === false) {
      continue;
    }
    search.set(key, String(value));
  }
  const serialized = search.toString();
  return serialized ? `?${serialized}` : '';
};

/**
 * The server's own sentence, out of whatever the envelope put in `error` or `details`.
 *
 * Two shapes arrive on this wire. A route that refuses by hand answers a plain string
 * (`{ error: 'An attachment needs a file.' }`); the error middleware answers an object
 * (`{ error: { code, message, details } }`). Both reach the reader through the same toast, and an
 * object rendered as a string is `[object Object]` — a sentence that says nothing and buries the
 * one the server wrote.
 *
 * Exported for the callers that read a REFUSAL out of a body they had to inspect themselves —
 * `readApiJson` is the whole story only where the status is not the caller's business, and a
 * 422 whose words are the entire point is not.
 */
export function errorMessage(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() === '' ? null : value;
  if (value !== null && typeof value === 'object') {
    const message = (value as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim() !== '') return message;
  }
  return null;
}

/**
 * Reads a `{ success, error, details }` envelope response, throwing the server's
 * message when the request failed.
 *
 * Endpoints return a bare Response, so call sites unwrap it themselves. Most do
 * so in ways that differ deliberately (bare casts where the caller inspects the
 * payload, abort-aware reads in the git panel); this is the shared form for
 * callers that want a failed request to throw.
 */
export async function readApiJson<T>(response: Response): Promise<T> {
  const data = await response.json();
  if (!response.ok || data.success === false) {
    throw new Error(
      errorMessage(data.error) ?? errorMessage(data.details) ?? `Request failed (${response.status})`
    );
  }
  return data as T;
}

/**
 * An Error whose message is a sentence the SERVER wrote for a refusal (a route's `error`), as opposed to one this page or the browser made
 * up (a status line, a JSON parse failure, a timeout). A caller that shows the person the server's words and otherwise says its own line
 * tells the two apart with `instanceof`. Thrown by `uploadAttachmentFiles` and by the companion provider's `ensureOk`.
 */
export class ServerSentenceError extends Error {}

/**
 * The server's own sentence out of a refusal body, or `null` when the body carried none — or was
 * not JSON at all. Both envelope shapes `errorMessage` reads arrive here: a route's plain `error`
 * string, and the error middleware's `{ error: { code, message } }`. For the writers that answer
 * the person with a toast and keep the server's words under it (the notes and the Cerberus
 * providers), where `readApiJson` would throw the sentence away with the status.
 */
export async function refusalSentence(response: Response): Promise<string | null> {
  try {
    const body: unknown = await response.json();
    if (body === null || typeof body !== 'object') return null;
    const envelope = body as { error?: unknown; details?: unknown };
    return errorMessage(envelope.error) ?? errorMessage(envelope.details);
  } catch {
    return null;
  }
}

/**
 * One write, judged: lands (a 2xx) or does not, and when it does not, the server's own sentence and
 * machine-readable code if it sent them. A refusal, an unanswered request and a thrown fetch are all
 * "did not land" — the caller raises its own toast over the verdict, which is why this never throws.
 * For the writers that keep the person's text when a write fails (the notes' autosave and delete).
 */
export async function attemptWrite(request: () => Promise<Response>): Promise<WriteAttempt> {
  try {
    const response = await request();
    if (response.ok) return { landed: true, response };
    // The code first: it reads a clone, so the sentence below can still read the body.
    const code = await refusalCode(response);
    return { landed: false, sentence: await refusalSentence(response), code };
  } catch {
    // No answer at all — this app's own network — so there is no server sentence or code to carry.
    return { landed: false, sentence: null, code: null };
  }
}

/**
 * The machine-readable `error.code` of a refusal body (`PROJECT_NODE_NOT_COLOCATED`), or `null` when
 * the body carries none or is not JSON. For the writers that treat one particular refusal as an answer
 * of their own rather than a failure. It reads a CLONE, so `refusalSentence` can still read the body
 * of the response it was given.
 */
export async function refusalCode(response: Response): Promise<string | null> {
  try {
    const body: unknown = await response.clone().json();
    if (body === null || typeof body !== 'object') return null;
    const error = (body as { error?: unknown }).error;
    if (error === null || typeof error !== 'object') return null;
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : null;
  } catch {
    return null;
  }
}

/** A note save's `Save-Order` header value: `<writer>:<seq>`. The server's route reads exactly this shape. */
const formatSaveOrder = (order: SaveOrder): string => `${order.writer}:${order.seq}`;

const get = (url: string, options: ApiRequestOptions = {}) => authenticatedFetch(url, options);

const withBody =
  (method: string) =>
    (url: string, body?: unknown, options: ApiRequestOptions = {}) =>
      authenticatedFetch(url, {
        method,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        ...options,
      });

const post = withBody('POST');
const put = withBody('PUT');
const patch = withBody('PATCH');
const del = withBody('DELETE');

/** The request options every companion call carries: this page's name for her, in the header she reads it from. */
const companionOptions = (): ApiRequestOptions => ({ headers: { 'x-companion-client': companionClientId() } });

// ─── URL builders ───────────────────────────────────────────────────────────
// Exported for the consumers that cannot go through `authenticatedFetch`:
// `EventSource` and `XMLHttpRequest` need a bare URL.

/**
 * Persisted messages for one session. Omitting `limit` requests the whole
 * transcript; passing one always pairs it with an explicit offset so automatic
 * refreshes can never accidentally become an unbounded transcript request.
 */
export const sessionMessagesUrl = (
  sessionId: string,
  { limit = null, offset = 0 }: { limit?: number | null; offset?: number } = {},
): string => {
  const base = `/api/providers/sessions/${encodeURIComponent(sessionId)}/messages`;
  return limit === null || limit === undefined
    ? base
    : `${base}${query({ limit, offset: offset ?? 0 })}`;
};

const fileContentPath = (projectId: string, filePath: string) =>
  `/api/file-tree/projects/${projectId}/files/content${query({ path: filePath })}`;

const pluginAssetPath = (pluginName: string, assetFile: string) =>
  `/api/plugins/${encodeURIComponent(pluginName)}/assets/${encodeURIComponent(assetFile)}`;

/**
 * The lesson index's ceiling, as the route states it (`learning.routes.ts` — a larger `limit` is
 * REFUSED there, not clamped, so this is as much of the corpus as one read can carry).
 *
 * It is exported because the index answers with rows and no total: a caller that receives exactly
 * this many rows cannot tell a corpus of this size from a cut one, and the only honest thing to say
 * about the list is then "at least this many". The reader that says it lives in
 * `memory-intake/hooks/useLessonReview.ts`; the number lives here, beside the call that sends it.
 */
export const LESSON_LIST_LIMIT = 500;

/** The deadline of an Edit Agent Chains write: the relay's own 90 s for the CLI, with the network's margin. */
const AGENT_LAUNCH_WRITE_TIMEOUT_MS = 95_000;

// ─── API endpoints ──────────────────────────────────────────────────────────
// Every `/api/...` path the frontend talks to is declared here; components
// import a named method instead of assembling URLs of their own.

export const api = {
  // Auth endpoints (no token required)
  auth: {
    // The boot gate awaits this one, so it gets a SHORTER deadline than the rest: the app is
    // showing nothing but a spinner until it answers, and AuthContext retries with a longer one.
    status: (timeoutMs: number = BOOT_REQUEST_TIMEOUTS_MS[0]) =>
      fetch('/api/auth/status', { signal: requestTimeoutSignal(timeoutMs) }),
    login: (username: string, password: string) => fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    }),
    register: (username: string, password: string) => fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    }),
    refresh: () => post('/api/auth/refresh'),
    // The page's own record of why its session ended or was kept, for the server's journal.
    clientEvents: (events: AuthTraceEvent[]) => post('/api/auth/client-events', { events }),
    user: (timeoutMs: number = BOOT_REQUEST_TIMEOUTS_MS[0]) => get('/api/auth/user', { timeoutMs }),
  },

  // Protected endpoints
  // config endpoint removed - no longer needed (frontend uses window.location)
  // After the projectName → projectId migration the path/query identifier is
  // the DB-assigned `projectId`; parameter names reflect that for clarity.
  projects: {
    list: () => get('/api/projects'),
    // Assigns a project's sessions to a node's warden, or back to this server with `null`: the next CLI a
    // chat in the project needs is spawned there. Answers 204; a node that is not on this machine is
    // refused with 409 `PROJECT_NODE_NOT_COLOCATED`.
    setNode: (projectId: string, node: string | null) =>
      put(`/api/projects/${encodeURIComponent(projectId)}/node`, { node }),
  },
  archivedProjects: () => get('/api/projects/archived'),
  projectSessions: (
    projectId: string,
    { limit = 20, offset = 0 }: { limit?: number; offset?: number } = {},
    options: ApiRequestOptions = {},
  ) =>
    get(
      `/api/projects/${encodeURIComponent(projectId)}/sessions${query({ limit, offset })}`,
      options,
    ),
  projectTaskmaster: (projectId: string) =>
    get(`/api/projects/${encodeURIComponent(projectId)}/taskmaster`),
  renameProject: (projectId: string, displayName: string) =>
    put(`/api/projects/${projectId}/rename`, { displayName }),
  restoreProject: (projectId: string) =>
    post(`/api/projects/${encodeURIComponent(projectId)}/restore`),
  // `hardDelete` => server `?force=true` (remove DB row + Claude *.jsonl + sessions rows for path).
  deleteProject: (projectId: string, hardDelete = false) =>
    del(`/api/projects/${projectId}${query({ force: hardDelete })}`),
  createProject: (projectData: unknown) => post('/api/projects/create-project', projectData),
  migrateLegacyProjectStars: (projectIds: string[]) =>
    post('/api/projects/migrate-legacy-stars', { projectIds }),
  toggleProjectStar: (projectId: string) =>
    post(`/api/projects/${encodeURIComponent(projectId)}/toggle-star`),
  // EventSource cannot send an Authorization header, so the token rides along as
  // a query parameter on the streaming endpoints below.
  cloneProjectProgressUrl: (params: Record<string, QueryValue>) =>
    `/api/projects/clone-progress${query({ ...params, token: getStoredAuthToken() })}`,
  searchConversationsUrl: (searchQuery: string, limit = 50) =>
    `/api/providers/search/sessions${query({
      q: searchQuery,
      limit,
      token: getStoredAuthToken(),
    })}`,

  // Session endpoints. Provider/project metadata are resolved by the backend
  // from the session id.
  // Session deletion mirrors project deletion:
  // - default: archive only (`isArchived = 1`)
  // - hardDelete: remove the row and, by default, its persisted transcript file
  deleteSession: (sessionId: string, hardDelete = false) =>
    del(`/api/providers/sessions/${sessionId}${query({ force: hardDelete })}`),
  getArchivedSessions: () => get('/api/providers/sessions/archived'),
  // Resolves one session (by app id or provider-native id) to its metadata and
  // owning project — used when a /session/<id> URL isn't in loaded payloads.
  sessionDetails: (sessionId: string) =>
    get(`/api/providers/sessions/${encodeURIComponent(sessionId)}`),
  runningSessions: () => get('/api/providers/sessions/running'),
  recentConversations: (
    { limit = 40, offset = 0, simpleList }: { limit?: number; offset?: number; simpleList?: boolean } = {},
  ) => get(`/api/providers/sessions/recent${query({ limit, offset, simpleList })}`),
  providerSessionId: (sessionId: string) =>
    get(`/api/providers/sessions/${encodeURIComponent(sessionId)}/provider-id`),
  restoreSession: (sessionId: string) => post(`/api/providers/sessions/${sessionId}/restore`),
  // Creates an independent session holding this one's conversation up to
  // `upToAnchorId` (all of it when omitted). The source is left untouched.
  forkSession: (sessionId: string, body: { upToAnchorId?: string; title?: string } = {}) =>
    post(`/api/providers/sessions/${encodeURIComponent(sessionId)}/fork`, body),
  renameSession: (sessionId: string, summary: string) =>
    put(`/api/providers/sessions/${sessionId}`, { summary }),
  // Sets or clears the icon a chat carries in the simple list. `null` restores
  // the default glyph.
  setSessionIcon: (sessionId: string, icon: string | null) =>
    put(`/api/providers/sessions/${encodeURIComponent(sessionId)}/icon`, { icon }),
  // Marks a chat with a colour in the simple list, or clears the mark with `null`.
  setSessionHighlight: (sessionId: string, highlight: string | null) =>
    put(`/api/providers/sessions/${encodeURIComponent(sessionId)}/highlight`, { highlight }),
  // Pins or unpins a chat: a pinned chat sorts first in every list and is never closed when it
  // falls asleep. The server broadcasts the change, so every open sidebar re-reads its order.
  setSessionPinned: (sessionId: string, pinned: boolean) =>
    put(`/api/providers/sessions/${encodeURIComponent(sessionId)}/pinned`, { pinned }),

  // The simple list's folders and the place of its rows. The feed keeps its own
  // helper (`recentConversations`) above.
  simpleList: {
    createFolder: (name: string) => post('/api/providers/simple-list/folders', { name }),
    updateFolder: (folderId: string, change: { name?: string; collapsed?: boolean }) =>
      patch(`/api/providers/simple-list/folders/${encodeURIComponent(folderId)}`, change),
    deleteFolder: (folderId: string) => del(`/api/providers/simple-list/folders/${encodeURIComponent(folderId)}`),
    move: (item: SimpleListItemRef, position: SimpleListPosition) =>
      put('/api/providers/simple-list/position', { item, folderId: position.folderId, after: position.after }),
  },

  // Scheduled messages: send a message to a session at a future time.
  scheduledMessages: {
    list: (sessionId?: string) =>
      get(`/api/scheduled-messages${sessionId ? query({ sessionId }) : ''}`),
    create: (body: { sessionId: string; content: string; scheduledFor: string; options?: unknown }) =>
      post('/api/scheduled-messages', body),
    cancel: (id: string) => del(`/api/scheduled-messages/${encodeURIComponent(id)}`),
  },

  // Workspace file tree
  readFile: (projectId: string, filePath: string) =>
    get(`/api/file-tree/projects/${projectId}/file${query({ filePath })}`),
  // Raw bytes for a workspace file. The endpoint requires the auth header, so
  // media call sites fetch a blob through here instead of using a bare `src`.
  // No deadline by default: these are raw bytes, and a large file over a slow link (Tailscale,
  // mobile) would otherwise be aborted mid-body and read as a broken file.
  readFileBlob: (projectId: string, filePath: string, options: ApiRequestOptions = {}) =>
    get(fileContentPath(projectId, filePath), { timeoutMs: NO_REQUEST_TIMEOUT, ...options }),
  // `respectGitignore` is the server's flag under its own name. `true` — the default, and what every
  // caller but the tree sends — walks the project through its `.gitignore`, so an ignored `.env`,
  // `dist/` or `state/` never arrives; `false` is the Files tab's "show ignored files" switch
  // (`useFileTreeShowIgnored`). Spelled out as a string so `query()` cannot drop a `false`.
  getFiles: (
    projectId: string,
    { respectGitignore = true, ...options }: ApiRequestOptions & { respectGitignore?: boolean } = {},
  ) =>
    get(`/api/file-tree/projects/${projectId}/files${query({ respectGitignore: String(respectGitignore) })}`, options),

  // The file manager's two reads. `path` is relative to the project root; empty means the root
  // itself, which is why it goes through `query()` (it drops the empty value) rather than being
  // interpolated. Both answer `DirectoryListing` / `FilePreview`; the server clamps `lines`.
  listDirectory: (projectId: string, path: string, options: ApiRequestOptions = {}) =>
    get(`/api/file-tree/projects/${projectId}/list${query({ path })}`, options),
  // `start` is the first line of the window — 1 for the top of the file, and `line - 40` when a
  // file reference asked for a line. The server clamps it to at least 1 and answers an empty
  // window for a start past the end, so nothing here has to know how long the file is.
  previewFile: (
    projectId: string,
    path: string,
    lines = 200,
    start = 1,
    options: ApiRequestOptions = {},
  ) => get(`/api/file-tree/projects/${projectId}/preview${query({ path, lines, start })}`, options),
  // One window of whole lines read for editing, at `start` (1-based, clamped to at least 1).
  // `lines` is clamped by the server to 1-400.
  editWindow: (projectId: string, path: string, start: number, lines: number) =>
    get(`/api/file-tree/projects/${projectId}/edit-window${query({ path, start, lines })}`),
  // Replaces one contiguous range of original lines. `baseRev` is the revision the range was
  // read from; a moved file is refused with a 409 rather than overwritten.
  patchFile: (projectId: string, body: FileLinePatch) =>
    patch(`/api/file-tree/projects/${projectId}/edit`, body),

  // File operations
  createFile: (
    projectId: string,
    { path, type, name }: { path: string; type: string; name: string },
  ) => post(`/api/file-tree/projects/${projectId}/files/create`, { path, type, name }),

  renameFile: (projectId: string, { oldPath, newName }: { oldPath: string; newName: string }) =>
    put(`/api/file-tree/projects/${projectId}/files/rename`, { oldPath, newName }),

  deleteFile: (projectId: string, { path, type }: { path: string; type: string }) =>
    del(`/api/file-tree/projects/${projectId}/files`, { path, type }),

  // Uploads with a progress bar go through XMLHttpRequest, which needs the URL.
  uploadFilesUrl: (projectId: string) =>
    `/api/file-tree/projects/${encodeURIComponent(projectId)}/files/upload`,

  // Browse filesystem for project suggestions
  browseFilesystem: (dirPath: string | null = null) =>
    get(`/api/file-tree/browse-filesystem${query({ path: dirPath })}`),

  createFolder: (folderPath: string) => post('/api/file-tree/create-folder', { path: folderPath }),

  // Git READ endpoints. The `project` param carries the DB projectId post-migration.
  // There is no write helper here on purpose: the source-control panel reads, and every
  // commit or push goes through the agent run it delegates to. The server's own write
  // routes still exist and are untouched — nothing in the client calls them.
  git: {
    status: (projectId: string, options: ApiRequestOptions = {}) =>
      get(`/api/git/status${query({ project: projectId })}`, options),
    diff: (projectId: string, filePath: string, options: ApiRequestOptions = {}) =>
      get(`/api/git/diff${query({ project: projectId, file: filePath })}`, options),
    commitDiff: (projectId: string, commit: string) =>
      get(`/api/git/commit-diff${query({ project: projectId, commit })}`),
    branches: (projectId: string, options: ApiRequestOptions = {}) =>
      get(`/api/git/branches${query({ project: projectId })}`, options),
    remoteStatus: (projectId: string) =>
      get(`/api/git/remote-status${query({ project: projectId })}`),
    commits: (
      projectId: string,
      { limit }: { limit?: number } = {},
      options: ApiRequestOptions = {},
    ) => get(`/api/git/commits${query({ project: projectId, limit })}`, options),
  },

  // Provider (coding agent) endpoints — models, capabilities, sessions, MCP, skills.
  providers: {
    capabilities: () => get('/api/providers/capabilities'),
    authStatus: (provider: string) =>
      get(`/api/providers/${encodeURIComponent(provider)}/auth/status`),

    models: (provider: string) => get(`/api/providers/${provider}/models`),
    createModel: (provider: string, input: unknown) =>
      post(`/api/providers/${provider}/models`, input),
    updateModel: (provider: string, recordId: string | number, input: unknown) =>
      patch(`/api/providers/${provider}/models/${recordId}`, input),
    deleteModel: (provider: string, recordId: string | number) =>
      del(`/api/providers/${provider}/models/${recordId}`),

    createSession: (payload: {
      provider: string;
      projectPath: string;
      initialMessage?: unknown;
      simpleList?: boolean;
    }) => post('/api/providers/sessions', payload),
    sessionMessages: (
      sessionId: string,
      pagination: { limit?: number | null; offset?: number } = {},
      options: ApiRequestOptions = {},
    ) => get(sessionMessagesUrl(sessionId, pagination), options),
    sessionTokenUsage: (sessionId: string) =>
      get(`/api/providers/sessions/${encodeURIComponent(sessionId)}/token-usage`),
    sessionActiveModel: (provider: string, sessionId: string) =>
      get(`/api/providers/${provider}/sessions/${encodeURIComponent(sessionId)}/active-model`),
    setSessionActiveModel: (provider: string, sessionId: string, model: string) =>
      post(`/api/providers/${provider}/sessions/${encodeURIComponent(sessionId)}/active-model`, {
        model,
      }),
    setSessionActiveEffort: (provider: string, sessionId: string, effort: string) =>
      post(`/api/providers/${provider}/sessions/${encodeURIComponent(sessionId)}/active-effort`, {
        effort,
      }),

    mcpServers: (
      provider: string,
      { scope, workspacePath }: { scope: string; workspacePath?: string },
    ) => get(`/api/providers/${provider}/mcp/servers${query({ scope, workspacePath })}`),
    saveMcpServer: (provider: string, payload: unknown) =>
      post(`/api/providers/${provider}/mcp/servers`, payload),
    deleteMcpServer: (
      provider: string,
      serverName: string,
      { scope, workspacePath }: { scope: string; workspacePath?: string },
    ) =>
      del(
        `/api/providers/${provider}/mcp/servers/${encodeURIComponent(serverName)}${query({ scope, workspacePath })}`,
      ),
    saveGlobalMcpServer: (payload: unknown) => post('/api/providers/mcp/servers/global', payload),

    skills: (provider: string, { workspacePath }: { workspacePath?: string } = {}) =>
      get(`/api/providers/${encodeURIComponent(provider)}/skills${query({ workspacePath })}`),
    saveSkills: (provider: string, payload: unknown) =>
      post(`/api/providers/${provider}/skills`, payload),
  },

  // Slash commands
  commands: {
    // `projectPath` stays optional: a workspace without a resolved path omits
    // the field entirely, which is what the server expects.
    // `projectId` names the owned project the server checks `projectPath` against; without it no
    // project commands are listed.
    list: (projectPath: string | undefined, projectId: string | undefined) =>
      post('/api/commands/list', { projectPath, projectId }),
    execute: (payload: unknown) => post('/api/commands/execute', payload),
  },

  // Chat attachments, stored globally under ~/.cloudcli/assets
  assets: {
    uploadFiles: (formData: FormData) =>
      authenticatedFetch('/api/assets/files', {
        method: 'POST',
        headers: {}, // Let browser set Content-Type for FormData
        body: formData,
      }),
    // No deadline by default, for the reason `readFileBlob` has none: a 200MB attachment
    // pulled over a slow link would otherwise be aborted mid-body and read as a broken file.
    file: (storedName: string, options: ApiRequestOptions = {}) =>
      get(`/api/assets/files/${encodeURIComponent(storedName)}`, { timeoutMs: NO_REQUEST_TIMEOUT, ...options }),
    image: (filename: string, options: ApiRequestOptions = {}) =>
      get(`/api/assets/images/${encodeURIComponent(filename)}`, { timeoutMs: NO_REQUEST_TIMEOUT, ...options }),
  },

  // TaskMaster endpoints — all addressed by DB projectId post-migration.
  taskmaster: {
    // Update a task
    updateTask: (projectId: string, taskId: string | number, updates: unknown) =>
      put(`/api/taskmaster/update-task/${projectId}/${taskId}`, updates),

    tasks: (projectId: string) => get(`/api/taskmaster/tasks/${encodeURIComponent(projectId)}`),
    mcpStatus: () => get('/api/taskmaster/mcp-status'),
    installationStatus: () => get('/api/taskmaster/installation-status'),

    prdFiles: (projectId: string) => get(`/api/taskmaster/prd/${encodeURIComponent(projectId)}`),
    prdFile: (projectId: string, fileName: string) =>
      get(`/api/taskmaster/prd/${encodeURIComponent(projectId)}/${encodeURIComponent(fileName)}`),
    savePrd: (projectId: string, { fileName, content }: { fileName: string; content: string }) =>
      post(`/api/taskmaster/prd/${encodeURIComponent(projectId)}`, { fileName, content }),
  },

  // User endpoints
  user: {
    gitConfig: () => get('/api/user/git-config'),
    updateGitConfig: (gitName: string, gitEmail: string) =>
      post('/api/user/git-config', { gitName, gitEmail }),
    onboardingStatus: () => get('/api/user/onboarding-status'),
    completeOnboarding: () => post('/api/user/complete-onboarding'),

    // Preferences and chat drafts live server-side so they follow the user
    // from one device to another. `savePreferences` is a merge-patch: only the
    // keys it is given are written.
    preferences: () => get('/api/user/preferences'),
    // `options` is for the one save that must outlive its page: the station's look-away stamp goes with `keepalive`.
    savePreferences: (updates: Record<string, unknown>, options?: ApiRequestOptions) =>
      patch('/api/user/preferences', updates, options),
    drafts: () => get('/api/user/drafts'),
    /** Writes only the text; the scope's stored queued message is left as the server has it. */
    saveDraft: (scope: string, draft: { text: string }) =>
      put('/api/user/drafts', { scope, ...draft }),
    /** Appends to the scope's queued message on the server and answers the message that is now queued. */
    appendQueuedMessage: (scope: string, queuedMessage: unknown) =>
      post('/api/user/drafts/queued-message', { scope, queuedMessage }),
    clearQueuedMessage: (scope: string) => del('/api/user/drafts/queued-message', { scope }),
  },

  // Server-side settings: API keys, stored credentials, notifications, web push
  settings: {
    apiKeys: () => get('/api/settings/api-keys'),
    createApiKey: (keyName: string) => post('/api/settings/api-keys', { keyName }),
    deleteApiKey: (keyId: string) => del(`/api/settings/api-keys/${keyId}`),
    toggleApiKey: (keyId: string, isActive: boolean) =>
      patch(`/api/settings/api-keys/${keyId}/toggle`, { isActive }),

    credentials: (type: string) => get(`/api/settings/credentials${query({ type })}`),
    createCredential: (payload: {
      credentialName: string;
      credentialType: string;
      credentialValue: string;
      description?: string;
    }) => post('/api/settings/credentials', payload),
    deleteCredential: (credentialId: string) => del(`/api/settings/credentials/${credentialId}`),
    toggleCredential: (credentialId: string, isActive: boolean) =>
      patch(`/api/settings/credentials/${credentialId}/toggle`, { isActive }),

    notificationPreferences: () => get('/api/settings/notification-preferences'),
    saveNotificationPreferences: (preferences: unknown) =>
      put('/api/settings/notification-preferences', preferences),

    // The plan runner's DeepSeek switch — a file on this host, not a per-user preference, so it
    // is the same answer for anyone signed in and both calls return the state read back off disk.
    deepseekFlash: () => get('/api/settings/deepseek-flash'),
    saveDeepseekFlash: (enabled: boolean) => put('/api/settings/deepseek-flash', { enabled }),
    deepseekFeatures: () => get('/api/settings/deepseek-features'),
    saveDeepseekFeatures: (enabled: boolean) => put('/api/settings/deepseek-features', { enabled }),

    // The usage pacer's weekly stop — where plans stop starting on the weekly window. Host-wide with the
    // same read-back answer: `percent` is the whole number the file holds, 50 to 99, 95 when none is set.
    weeklyStop: () => get('/api/settings/weekly-stop'),
    saveWeeklyStop: (state: { percent: number }) => put('/api/settings/weekly-stop', state),
    cpuLimit: () => get('/api/settings/cpu-limit'),
    saveCpuLimit: (state: { percent: number | null }) => put('/api/settings/cpu-limit', state),
    // Who picks a phase's crew, the dispatcher's own switch relayed: both answer `{ by, picks }` read back after the act, `picks` null when
    // the agreement count could not be read.
    pipelineCrew: () => get('/api/settings/pipeline-crew'),
    savePipelineCrew: (state: { by: 'odysseus' | 'script' }) => put('/api/settings/pipeline-crew', state),
    // How busy the box's CPU is now: `busy` (0 to 1 of all its cores) and `cores`. A reading only; At work's bench asks it.
    cpuLoad: () => get('/api/settings/cpu-load'),
    // The autopilot's master and its seven routine switches (`/api/autopilot`): each answers the house's reading, a write's afresh.
    autopilot: () => get('/api/autopilot'),
    saveAutopilotMaster: (state: { on: boolean }) => put('/api/autopilot/master', state),
    saveAutopilotRoutine: (key: AutopilotRoutineKey, state: { on: boolean }) => put(`/api/autopilot/routines/${key}`, state),

    // The dispatcher's three numbers for board cards, `~/.claude/charters/cards.toml` — how many cards it walks at once
    // (`width`, 1-4), how sure the sort must be (`threshold`, 0.50-0.99) and how many whole days (0-30) a queued card waits
    // before it rides one priority higher (`ageDays`; 0 turns ageing off); host-wide, not a per-user preference. The
    // routes relay `dispatcher card config` and both answer the numbers read back off the file (`ageDays` null from a
    // dispatcher that does not report it); the PUT takes any of the fields.
    bugBoard: () => get('/api/kanban-dispatch/settings'),
    saveBugBoard: (state: { diagnosedWidth?: number; threshold?: number; ageDays?: number }) => put('/api/kanban-dispatch/settings', state),
    // One board's own number of fixers at once (`dispatcher card config --board`): both answer `{ board, width }` read back off the file.
    boardFixers: (boardId: string) => get(`/api/kanban-dispatch/boards/${encodeURIComponent(boardId)}/fixers`),
    saveBoardFixers: (boardId: string, width: number) => put(`/api/kanban-dispatch/boards/${encodeURIComponent(boardId)}/fixers`, { width }),

    // The bug hunters' settings, `~/.claude/charters/hunts.toml` — the nightly switch, its start, minutes and tickets a night,
    // the hunters' turn order, the projects' order, and how turns are taken; host-wide, not a per-user preference. The
    // routes relay `dispatcher hunt config` and both answer the config read back off the file; a refused value is a 409
    // carrying the dispatcher's sentence.
    bugHunters: () => get('/api/kanban-dispatch/hunts/settings'),
    saveBugHunters: (state: { nightly?: boolean; start?: string; minutes?: number; ticketsPerNight?: number; order?: string[]; projects?: string[]; turns?: string }) =>
      put('/api/kanban-dispatch/hunts/settings', state),

    // The dispatcher's park-at-peak switch — the fourth flag file on this host, and the same shape
    // as the three above for the same reason: a file the dispatcher's own process re-reads, not a
    // preference the browser owns. On, an Accept during DeepSeek's peak window queues the plan and
    // arms the hour it lifts; off, Accept walks now. Both calls answer with the state read back off
    // disk, never with what was sent.
    parkAtPeakSwitch: () => get('/api/settings/park-at-peak'),
    saveParkAtPeakSwitch: (state: { enabled: boolean }) =>
      put('/api/settings/park-at-peak', state),

    // The Claude API keys' own door — a store on this host, host-wide like the switches above and
    // no per-user preference. The GET answers the door's picture (`claude-api status --json`):
    // which payer rides and why, both slots, the pace — never a key. The PUT takes ONE slot's save
    // (`key` only when the reader typed one) and answers a fresh picture; its 422 is the door's own
    // refusal sentence. The DELETE clears a slot and answers the same. THE BODY IS NEVER LOGGED,
    // ECHOED OR PUT IN AN ERROR: it carries a key, and a key reaches the door's stdin only.
    claudeApi: () => get('/api/settings/claude-api'),
    saveClaudeApiKey: (slot: number, body: ClaudeApiKeySave) =>
      put(`/api/settings/claude-api/${slot}`, body),
    removeClaudeApiKey: (slot: number) => del(`/api/settings/claude-api/${slot}`),

    // The plan runner's Dactyls switch — the fifth flag file in this shape: whether Hephaestus on
    // Claude hands his code edits to one-file children. The GET answers the position read off the file
    // beside the verb's readiness (`model`, `effort`, `ready`, `why`, each null when that call failed);
    // the PUT answers the same, with the position read back off the file, never what was sent.
    dactylsSwitch: () => get('/api/settings/dactyls'),
    saveDactylsSwitch: (state: { enabled: boolean }) => put('/api/settings/dactyls', state),

    // The Custom compaction switch — the sixth flag file in this shape: whether a CloudCLI chat's
    // compaction is written by the launch table's `[summarizer]` words instead of by the CLI. The GET
    // answers the position read off the file beside `summarize --status`'s details (`model`, `effort`,
    // `ready`, `why`, each null when that call failed); the PUT answers the same, with the position
    // read back off the file, never what was sent.
    customCompactionSwitch: () => get('/api/settings/custom-compaction'),
    saveCustomCompactionSwitch: (state: { enabled: boolean }) =>
      put('/api/settings/custom-compaction', state),
    // Tool calls in brief, the second compaction flag: answers the whole widened state, as its twin does.
    saveCompactionCallLines: (state: { enabled: boolean }) =>
      put('/api/settings/custom-compaction/call-lines', state),

    // The Dactyls-for-the-main-session switch — the seventh flag file in this shape: whether a main session
    // changes a repository file only through a dactyl. The GET answers the position read off the file beside
    // `dactyl --session-status`'s details (`model`, `effort`, `ready`, `why` and the week's `hand` ledger,
    // each null when that call failed); the PUT answers the same, with the position read back off the file,
    // never what was sent.
    mainSessionDactylsSwitch: () => get('/api/settings/main-session-dactyls'),
    saveMainSessionDactylsSwitch: (state: { enabled: boolean }) =>
      put('/api/settings/main-session-dactyls', state),

    // The Code Mode switches — one flag file a kind, all moved by `code-mode set`. The GET answers the verb's
    // status (`ready`, `why` and the `kinds` list with each `enabled`; all three null when the verb could not be
    // asked); the PUT flips one kind and answers the status the verb printed after it, never what was sent.
    codeMode: () => get('/api/settings/code-mode'),
    saveCodeMode: (state: { kind: string; enabled: boolean }) =>
      put('/api/settings/code-mode', state),

    // The heal reflex's MASTER switch — the reflex's whole launching, on one word. `off` stops it
    // launching from the next ending onwards while an ending still indexes, and the typed `/heal`
    // door is never gated by it; `on` is what the flag file being absent has always meant. Same
    // host-wide shape as the two above, for the same reason: a file on this host, not a preference
    // the browser owns.
    healMaster: () => get('/api/settings/heal-master'),
    saveHealMaster: (enabled: boolean) => put('/api/settings/heal-master', { enabled }),

    // The reflex's two knob files, beside the master switch and in the shape of the switches above: the
    // nightly cycle's schedule (on/off and its UTC hour) and the day's spend ceiling. Both answer
    // the state read back off disk, never what was typed. `usd: null` is NO CEILING.
    healCycle: () => get('/api/settings/heal-cycle'),
    saveHealCycle: (state: { enabled: boolean; hour: number }) => put('/api/settings/heal-cycle', state),
    healCap: () => get('/api/settings/heal-cap'),
    saveHealCap: (usd: number | null) => put('/api/settings/heal-cap', { usd }),
    geminiPlanCap: () => get('/api/settings/gemini-plan-cap'),
    saveGeminiPlanCap: (usd: number) => put('/api/settings/gemini-plan-cap', { usd }),

    // The heal reflex's MODEL switch — which model a heal's souls run on, its own file beside the
    // chat composer's DeepSeek switch rather than the same one, so the two can disagree: the heal's
    // choice never moves the chat's, and the chat's never moves the heal's. The body is ALWAYS one of
    // the two words — the file names a side in every state, and an absent file means `deepseek`.
    healModel: () => get('/api/settings/heal-model'),
    saveHealModel: (model: 'deepseek' | 'claude') =>
      put('/api/settings/heal-model', { model }),

    // The house Jev switches, same shape of answer for the same reason: flag files on this host,
    // not per-user preferences. `saveJev` sends only the switches named, so a PUT that moves one
    // never moves another, and both calls answer with the state read back off disk.
    jev: () => get('/api/settings/jev'),
    saveJev: (patch: { master?: boolean; prompts?: boolean; toolOutput?: boolean }) =>
      put('/api/settings/jev', patch),
    // The Usage-saving mode switches: flag files on this host, the Jev pair's shape. `saveSingleSession` sends only the switches named.
    singleSession: () => get('/api/settings/single-session'),
    saveSingleSession: (patch: { master?: boolean; cards?: boolean; inline?: boolean; auto?: boolean }) =>
      put('/api/settings/single-session', patch),
    // The gates' ceiling beside them: whole hours while on, `null` for off; both answer `{ hours }` read back off the file.
    singleSessionCeiling: () => get('/api/settings/single-session-ceiling'),
    saveSingleSessionCeiling: (state: { hours: number | null }) => put('/api/settings/single-session-ceiling', state),
    // How many of ONE epic's one-session features may build at once, 1 to 8: both answer `{ width }` read back off the file.
    singleSessionEpicWidth: () => get('/api/settings/single-session-epic-width'),
    saveSingleSessionEpicWidth: (state: { width: number }) => put('/api/settings/single-session-epic-width', state),

    push: {
      vapidPublicKey: () => get('/api/settings/push/vapid-public-key'),
      subscribe: (subscription: { endpoint?: string; keys?: unknown }) =>
        post('/api/settings/push/subscribe', subscription),
      unsubscribe: (endpoint: string) => post('/api/settings/push/unsubscribe', { endpoint }),
    },
  },

  // The ntfy phone-push channel. It sits here rather than under `settings` because its
  // routes are the notifications module's own, mounted on /api/notifications — and because
  // its topic and access token never come back: `get` answers a masked view, and `save`
  // omits what the user did not type so an untouched form cannot erase a stored token.
  notifications: {
    ntfy: {
      get: () => get('/api/notifications/ntfy'),
      save: (input: NtfySettingsInput) => put('/api/notifications/ntfy', input),
      remove: () => del('/api/notifications/ntfy'),
      test: () => post('/api/notifications/ntfy/test'),
    },
  },

  plugins: {
    list: () => get('/api/plugins'),
    install: (url: string) => post('/api/plugins/install', { url }),
    uninstall: (name: string) => del(`/api/plugins/${encodeURIComponent(name)}`),
    update: (name: string) => post(`/api/plugins/${encodeURIComponent(name)}/update`),
    toggle: (name: string, enabled: boolean) =>
      put(`/api/plugins/${encodeURIComponent(name)}/enable`, { enabled }),
    // Plugin bundles/icons are fetched with auth headers and handed to the
    // browser as blobs, so a bare asset URL is never requested unauthenticated.
    asset: (pluginName: string, assetFile: string) => get(pluginAssetPath(pluginName, assetFile)),
    // Exposed so the icon cache can key on the resolved asset path.
    assetUrl: pluginAssetPath,
    rpc: (pluginName: string, method: string, path: string, body?: unknown) =>
      authenticatedFetch(
        `/api/plugins/${encodeURIComponent(pluginName)}/rpc/${String(path).replace(/^\//, '')}`,
        {
          method: method || 'GET',
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        },
      ),
  },

  browserUse: {
    status: () => get('/api/browser-use/status'),
    settings: () => get('/api/browser-use/settings'),
    saveSettings: (settings: unknown) => put('/api/browser-use/settings', settings),
    sessions: () => get('/api/browser-use/sessions'),
    stopSession: (sessionId: string) => post(`/api/browser-use/sessions/${sessionId}/stop`),
    deleteSession: (sessionId: string) => del(`/api/browser-use/sessions/${sessionId}`),
    // npm install plus `playwright install chromium` behind one response: minutes of work and
    // a ~150MB download. The ceiling reported a failure over an install that was still running.
    installRuntime: () => post('/api/browser-use/runtime/install', undefined, { timeoutMs: NO_REQUEST_TIMEOUT }),
  },

  voice: {
    health: () => get('/api/voice/health'),
    transcribe: (formData: FormData, headers: Record<string, string> = {}) =>
      authenticatedFetch('/api/voice/transcribe', {
        method: 'POST',
        headers,
        body: formData,
      }),
    tts: (text: string, options: ApiRequestOptions = {}) => post('/api/voice/tts', { text }, options),
    // The account's read-aloud provider, home server address and Gemini choices (the backup transcription model among them), with the
    // status of its two keys: `{ settings: VoiceSettings, key: GeminiKeyStatus, homeServerKey: HomeServerKeyStatus }`. A save answers
    // the same shape; the Gemini key calls answer `{ key }` and the home server key calls `{ homeServerKey }`. A key goes out on its
    // save and never comes back, only its status. A refusal is a 400 `VOICE_SETTINGS_INVALID`.
    settings: () => get('/api/voice/settings'),
    saveSettings: (patch: VoiceSettingsPatch) => put('/api/voice/settings', patch),
    saveGeminiKey: (key: string) => put('/api/voice/gemini-key', { key }),
    clearGeminiKey: () => del('/api/voice/gemini-key'),
    saveHomeServerKey: (key: string) => put('/api/voice/home-server-key', { key }),
    clearHomeServerKey: () => del('/api/voice/home-server-key'),
    // The account's house words, as one whole list: `{ vocabulary: VocabularyEntry[] }` both ways. The save REPLACES the list and
    // answers it as stored (trimmed, deduplicated); a refusal is a 400 `VOICE_VOCABULARY_INVALID` whose sentence names the entry or form.
    vocabulary: () => get('/api/voice/vocabulary'),
    saveVocabulary: (vocabulary: VocabularyEntry[]) => put('/api/voice/vocabulary', { vocabulary }),
    // The server's speech engine for a caller that talks to its own OpenAI-compatible backend (this page's browser-direct read-aloud):
    // the server never sees that traffic, so it answers the text half alone. `speakable` answers `{ text }`, the text to hand a
    // speech backend with house words respelled.
    speakable: (text: string, options: ApiRequestOptions = {}) => post('/api/voice/speakable', { text }, options),
  },

  // Kaylee, the voice companion. Every call names THIS page to her in `x-companion-client`: the page that last typed or
  // opened her panel holds the floor, and a chat she opens is opened on that page alone. A refusal is the app's own
  // envelope, so `refusalSentence` reads the words the panel shows. Her sentences, draft and notes come back as
  // `companion_*` frames on the socket, not as answers here; the answers carry only what the caller folds in itself.
  companion: {
    // Her whole picture: the settings, the models, the process, the activity, the draft, the walk, the notes, the log.
    picture: () => get('/api/companion', companionOptions()),
    // His typed line. `attachments` are the records the upload store answered for his files (`uploadAttachmentFiles`), sent only when there
    // are any: a line of words alone posts `{ text }`, as it always has. A line of files alone posts empty words.
    sendText: (text: string, attachments: unknown[] = []) =>
      post('/api/companion/messages', attachments.length > 0 ? { text, attachments } : { text }, companionOptions()),
    // The panel opened on this page: she acts on it from now on.
    floor: () => post('/api/companion/floor', undefined, companionOptions()),
    // A partial of her settings; `register: null` restores the original register. Answers the settings as they now read.
    saveSettings: (patch: Partial<CompanionSettings> | { register: null }) => put('/api/companion/settings', patch, companionOptions()),
    editDraft: (text: string) => put('/api/companion/draft', { text }, companionOptions()),
    clearDraft: () => del('/api/companion/draft', undefined, companionOptions()),
    // His × on the card of the action waiting for his word: it comes off his panel, withdrawn. Answers 204 whether or not one was standing;
    // the provider clears that action from its picture on the 2xx (only while it still holds it), and the frame the route sends carries the pending that stands.
    cancelAction: () => del('/api/companion/action', undefined, companionOptions()),
    // Sends the draft as it stands. Answers `{ outcome: 'started' | 'folded' }`; a refused send is a 409 carrying the reason.
    sendDraft: (mode: 'turn' | 'steer') => post('/api/companion/draft/send', { mode }, companionOptions()),
    dismissNote: (id: number) => del(`/api/companion/notes/${id}`, undefined, companionOptions()),
    // What one tool call of a turn was given and what it answered (`CompanionWorkBody`), read when the call is opened in the log; 404 for one no longer kept.
    work: (id: number) => get(`/api/companion/work/${id}`, companionOptions()),
    // His keep on a card: `pin` sets it pinned or not (a pinned card survives her Clear and she cannot take it down). Answers 204, or a 404
    // `COMPANION_NOTE_NOT_FOUND` for a card that is no longer on his panel; the `companion_note_pinned` frame carries it to every page.
    notes: {
      pin: (id: number, pinned: boolean) => put(`/api/companion/notes/${id}/pin`, { pinned }, companionOptions()),
    },
    // His Back, Next and × on the one walk she holds: `move` puts its cursor on item `at` (from 1) and answers 204, or a 409
    // `COMPANION_WALK_REFUSED` carrying the sentence (no walk held, or `at` past the last item); `end` ends it, 204 whether or not one was held.
    // Her tool's own move arrives as the same `companion_walk` frame, and she is told of his by the shell's `<view>`, never by a push.
    walk: {
      move: (at: number) => put('/api/companion/walk', { at }, companionOptions()),
      end: () => del('/api/companion/walk', undefined, companionOptions()),
    },
    // Stops her own turn; the chat sessions she talks about are not touched.
    interrupt: () => post('/api/companion/interrupt', undefined, companionOptions()),
    // Wipes her conversation, log, unpinned cards, draft, walk and focus. The wind-down of her process is awaited, so it can take a while.
    clear: () => post('/api/companion/clear', undefined, { ...companionOptions(), timeoutMs: 90_000 }),
    // His talk press: the clip as multipart `audio` (named by its type, as the chat's mic names its upload) and the recorder's own
    // `durationMs` for it. Takes the floor for this page (a name press does not take it from the page that holds it) and answers 202 `{ text }` once the press has been heard and pushed to her;
    // a hearing that came to nothing is a 409 `COMPANION_SPEECH_REFUSED` or a 502 `COMPANION_SPEECH_FAILED` carrying the sentence,
    // and the system line in her log. An upload has no deadline of its own (see `timeoutSignal`). `opened` says what began the press: his
    // button (the default, sent as nothing) or her name, heard by this page's ears, which is the multipart field `opened=name`; the
    // server strips her name and the closing "over to you" from a name press's words before they are logged or pushed.
    press: (blob: Blob, mimeType: string, durationMs: number, opened: 'button' | 'name' = 'button') => {
      const body = new FormData();
      body.append('audio', blob, recordingFileName(mimeType));
      body.append('durationMs', String(Math.round(durationMs)));
      if (opened === 'name') body.append('opened', 'name');
      return authenticatedFetch('/api/companion/press', { method: 'POST', body, ...companionOptions() });
    },
    // Where the page's ears (the worker in `useEars`) read their models from: this server's own `GET /api/companion/ears/files/<repo>/<path>`,
    // an absolute URL on the page's origin (the worker refuses any other). Nothing is fetched here; the worker asks, with the page's sign-in.
    earsFilesBase: () => `${window.location.origin}/api/companion/ears/files/`,
    // One of her sentences as raw PCM (24 kHz, mono, signed 16-bit little-endian), asked by the page that holds the floor. Answers the
    // Response itself, its body still arriving, for the player to read: 200 audio, 204 nothing to say, 404 `COMPANION_NO_SENTENCE`,
    // 409 `COMPANION_NOT_FLOOR` or `COMPANION_SPEECH_REFUSED` (Google's refusal in a sentence; the server has written the panel's line),
    // 502 `COMPANION_SPEECH_FAILED`. `signal` is the request's only deadline (a sentence streams for as long as it is spoken): aborting
    // it hangs up, which stops the synthesis when no other request is reading it.
    speech: (turnId: string, index: number, signal: AbortSignal) =>
      get(`/api/companion/speech/${encodeURIComponent(turnId)}/${index}`, { ...companionOptions(), signal }),
    // The talk press while she sounds: `heard` is the last sentence of the turn whose playback ended and `interrupted` the one playing
    // at the press (`null` for none). Answers 204 once her turn has been stopped, which can take seconds; her next message opens with `<cut>`.
    cut: (input: { turnId: string; heard: number | null; interrupted: number | null }) =>
      post('/api/companion/cut', input, companionOptions()),
    // Her memory: the docstore bank of what he told her to keep, which `clear` above never touches. Her bank is the account's and no page's,
    // so these name no client. `read` answers `CompanionMemoryReading`: how many memories it holds, or `count: null` with the door's
    // sentence as `reason` when the bank cannot be read (still a 200), and the id of her DocSpace page. `clear` is his act in Settings: it retires
    // every memory and answers `{ forgotten }`; a door that stops it is a 502 `COMPANION_MEMORY_UNREACHABLE` carrying the sentence, and some may
    // have been forgotten before it, so a caller reads again either way. The retires run one by one, so it gets the same ceiling as `clear`.
    memory: {
      read: () => get('/api/companion/memory'),
      clear: () => del('/api/companion/memory', undefined, { timeoutMs: 90_000 }),
    },
    // Her face: the portrait her pages draw, made once from a photo and played from memory. Like her memory it is the account's and no
    // page's, so these name no client. Every answer is the Response itself, for the caller to read. A face id names its bytes for ever, so
    // `manifest`, `sheet` and `contact` are cached for a year by the browser, and carry the token because an `<img src>` to an
    // authenticated route would not. A refusal is the app's envelope: 400 `COMPANION_FACE_INVALID` (its message is the sentence the card shows),
    // 404 `COMPANION_FACE_NOT_FOUND` (a face this account may not read, or one not made), 503 `COMPANION_STOPPING`.
    face: {
      // His photo as multipart `photo` (JPEG, PNG or WebP, at most 15 MB). 200 `{ face }` when that photo's face was already made and is now
      // hers, 202 `{ face }` while it is made: its progress comes as `companion_face` frames. An upload has no deadline of its own.
      upload: (file: Blob) => {
        const body = new FormData();
        body.append('photo', file);
        return authenticatedFetch('/api/companion/face', { method: 'POST', body });
      },
      // The look to wear, by its `key` (a house look's, or `own`, his photo): 200 `{ face }` once the server has stored it and announced it to
      // every page of the account as a `companion_face` frame; 400 `COMPANION_FACE_INVALID` with "There is no look called <key>." or
      // "That look isn't ready yet; it can be picked once it is made."; 503 `COMPANION_STOPPING`.
      pick: (avatar: string) => put('/api/companion/face/avatar', { avatar }),
      // Removes his photo and the face made from it, and drops a bake still being made: 200 `{ face }`. A look of the house he wears stays; a pick of his photo goes back to the house's first.
      remove: () => del('/api/companion/face'),
      // The face's `CompanionFaceManifest` (JSON): where every frame sits in the sheets.
      manifest: (faceId: string) => get(`/api/companion/face/${encodeURIComponent(faceId)}/manifest`),
      // One sheet of the face by the file name the manifest gives it (`image/webp`; `manifest.sheets[n].file`, or a larger tier's in `manifest.largerTiers`), for `createImageBitmap`.
      sheet: (faceId: string, file: string) => get(`/api/companion/face/${encodeURIComponent(faceId)}/sheet/${encodeURIComponent(file)}`),
      // The contact sheet: every frame, named (`image/webp`). For him to read in Settings.
      contact: (faceId: string) => get(`/api/companion/face/${encodeURIComponent(faceId)}/contact`),
    },
    // Kaylee Station's reads. `sessions` is his chats as the station's left rail draws them, in the order and with the line she reads of each:
    // 200 `{ sessions: StationSession[] }`, or a 503 `{ error }` carrying the sentence when the database or the approvals gateway cannot be read.
    // The station's provider reads it at mount, on every `station_sessions_changed` hint and on reconnect.
    station: {
      sessions: () => get('/api/companion/station/sessions', companionOptions()),
      // `needs` is everything waiting on his word, in his order: 200 `{ needs: StationNeed[], faults: StationNeed['kind'][] }`, `faults` naming
      // the kinds a reader could not read (left out of `needs`, said by the rail), or a 503 `{ error }` carrying the sentence when the read failed
      // whole. The station's needs provider reads it at mount and on each of its five other events (`StationNeedsContext`). It names this page like
      // every call of the group; the route reads no client (the list is the account's, not a page's).
      needs: () => get('/api/companion/station/needs', companionOptions()),
      // `answerAsk` is his word for one chat's waiting ask, sent from the ask's stage: the body is a `StationAskAnswer`. 200 `{ told }` is the
      // sentence that says what was done; a 400 `{ error }` says what to answer instead, and a 409 `{ error }` that the ask is no longer waiting.
      answerAsk: (body: StationAskAnswer) => post('/api/companion/station/asks', body, companionOptions()),
    },
  },

  system: {
    // `git pull && npm install`, answered on completion. Aborting the WAIT never aborted the
    // update — it only told the user it had failed, inviting a second one onto the same tree.
    update: () => post('/api/system/update', undefined, { timeoutMs: NO_REQUEST_TIMEOUT }),
  },

  // The Claude update pipeline (MAN-7401–MAN-7404 are the check, the install/restart backend and this
  // client's own row; MAN-7408–MAN-7414 are the reference form): what the two Claude
  // packages are on, what npm has, the two presses that move them, and the switch that makes the app
  // press the first itself when no Claude work is running. The report is also what every action
  // answers with, so one read serves the tab, the cards and the sidebar row — `setAutoInstall`
  // included: its position comes back in the report's own `autoInstall` block.
  //
  // `check` opts out of the request ceiling for the same reason `system.update` does: it waits out
  // however long npm takes to answer, and a ceiling here would report a check that is still running
  // as a failed one.
  //
  // `apply` and `restart` refuse with a `ClaudeUpdateRefusal` — a 400/409 whose `message` is the
  // sentence the tab shows under the button that asked. The caller reads it off the raw response
  // rather than through `readApiJson`, because the status IS the answer.
  claudeUpdates: {
    report: () => get('/api/claude-updates'),
    check: () => post('/api/claude-updates/check', undefined, { timeoutMs: NO_REQUEST_TIMEOUT }),
    apply: (request: ClaudeUpdateApplyRequest) => post('/api/claude-updates/apply', request),
    restart: () => post('/api/claude-updates/restart'),
    setAutoInstall: (enabled: boolean) => put('/api/claude-updates/auto-install', { enabled }),
  },

  // The Claude account lane and its usage meter, served by the server's own accounts module.
  // Both reads answer 200 whatever the state — the calm `{reachable:false, reason}` when nothing
  // can be computed — so a caller reads the BODY rather than the status. Every write carries the
  // service's OWN status and body through, which is why they are read from the raw response and
  // never through `readApiJson`; a door write's refusal is a 422 whose `error` is the door's own words.
  accounts: {
    // `picture`, not `accounts`: the group is already named for the lane, and the panel calls this
    // body a picture everywhere it appears. The body is the door's own picture under `reachable`.
    picture: () => get('/api/accounts'),
    usage: () => get('/api/usage'),
    // The door's three writes: choose the account in use, turn the automatic switch on or off, and
    // remove an account with its token. Each answers the door's line on 200 or its refusal on 422.
    use: (slug: string) => post('/api/accounts/use', { slug }),
    auto: (on: boolean) => post('/api/accounts/auto', { on }),
    remove: (slug: string) => post('/api/accounts/remove', { slug }),
  },

  // The memory-intake lane (docs/MANUAL.md (memory-intake)): what a session PROPOSES and a person reviews.
  // The reads answer 200 with the `reachable` envelope the panel, the Inbox's waiting count and the
  // command palette all branch on — it is a fact about the read now rather than about a remote server, and
  // no shape moved when the lane moved here. The two writes are read from the RAW response for the
  // same reason the accounts writes are: a 422 is a VERDICT the caller reads — the cap guard
  // refusing in plain English, with the candidate left pending — never a failed request.
  memory: {
    pending: () => get('/api/memory'),
    approved: () => get('/api/memory?status=approved'),
    candidate: (id: string) => get(`/api/memory/${encodeURIComponent(id)}`),
    approve: (id: string) => post(`/api/memory/${encodeURIComponent(id)}/approve`, {}),
    reject: (id: string) => post(`/api/memory/${encodeURIComponent(id)}/reject`, {}),
  },

  // The notes lane (docs/MANUAL.md MAN-7517): one account's cards, read whole. The read answers the
  // list, newest first, which is exactly the shape the wall draws. The two saves answer the note they
  // wrote — a create's answer is read for the new note's id, which is what lets the card it was typed
  // in stay open on that note — but the list on screen still comes from the read that follows the
  // write, so a card is never drawn from an answer the server has already moved past. The two saves
  // take request options because autosave sends them `keepalive`, so a save on the way out of a page
  // outlives the page.
  notes: {
    list: () => get('/api/notes'),
    // `idempotencyKey` is the blank card's one key for its first save: a retry of a create whose answer
    // never arrived sends the same key, and the server answers it with the note the first one made.
    // `order` is the save's place in this tab's sends (the `Save-Order` header): a save the server has already
    // seen a newer one from this tab for is answered with the note as it stands and writes nothing.
    create: (input: NoteInput, idempotencyKey: string, order: SaveOrder, options?: ApiRequestOptions) =>
      post('/api/notes', input, {
        ...options,
        headers: { ...options?.headers, 'Idempotency-Key': idempotencyKey, 'Save-Order': formatSaveOrder(order) },
      }),
    update: (id: string, input: NoteInput, order: SaveOrder, options?: ApiRequestOptions) =>
      put(`/api/notes/${encodeURIComponent(id)}`, input, {
        ...options,
        headers: { ...options?.headers, 'Save-Order': formatSaveOrder(order) },
      }),
    remove: (id: string) => del(`/api/notes/${encodeURIComponent(id)}`),
  },

  // The followups lane: one chat's next steps and known gaps, keyed on the chat's app session id. The
  // read answers the chat's items, open and done, oldest first; `setState` ticks (`done`) or unticks
  // (`open`) one and answers the item as stored. Both answer `{ success: true, data }`.
  followups: {
    list: (appSessionId: string) => get(`/api/followups?session=${encodeURIComponent(appSessionId)}`),
    setState: (id: number, state: 'open' | 'done') => patch(`/api/followups/${id}`, { state }),
  },

  // The session panel's lane: what one chat has put on its panel, keyed on the chat's app session id. `list` answers the chat's
  // versions without their bodies, oldest first (the newest is what the panel shows); `version` answers one whole; `picture`
  // answers the bytes of a version's picture file, which need the auth header and so are fetched as a blob, never named in a
  // bare `src`. The person only reads here: a panel is changed by its chat's own `panel` command.
  sessionPanel: {
    list: (appSessionId: string) => get(`/api/session-panel?session=${encodeURIComponent(appSessionId)}`),
    version: (id: number) => get(`/api/session-panel/versions/${id}`),
    picture: (id: number) => get(`/api/session-panel/versions/${id}/picture`, { timeoutMs: NO_REQUEST_TIMEOUT }),
  },

  // The tool-set lane (MAN-8490): which of the box's named MCP sets one chat has on.
  // Both verbs answer `{ success: true, data }` and a refusal is the app's `{ success: false, error }`
  // envelope, so a caller reads them through `readApiJson`. `read` answers the chat's `SessionToolsetsView`;
  // `set` answers the `ToolsetSwitchResult` of the switch, whose `view` is the read that would follow it,
  // so the menu draws from the answer and never asks twice. The chat is the APP's session id, and a set
  // goes by NAME only: no verb here carries a server config, and the box's file is the one place one lives.
  // The switch outlasts the default deadline by design: on a live chat the server waits up to 30 s for the
  // process to confirm the servers, and the answer that says `unconfirmed` or `failed` is the one the
  // menu exists to show, so the deadline is the `toolset` command's 45 s (bin/toolset.mjs), never 30.
  toolsets: {
    read: (sessionId: string) => get(`/api/toolsets/sessions/${encodeURIComponent(sessionId)}`),
    set: (sessionId: string, set: string, on: boolean) =>
      put(`/api/toolsets/sessions/${encodeURIComponent(sessionId)}/sets/${encodeURIComponent(set)}`, { on }, { timeoutMs: 45_000 }),
  },

  // The Analytics area (server/modules/analytics): the sections the server holds a reader for (`AnalyticsSectionList`), and
  // one section's answer over a window of days (`AnalyticsAnswer<T>`, src/shared/analytics-types.ts). Each is the Response;
  // `useAnalyticsSection` narrows the envelope and hands `data` to the section's own narrow.
  analytics: {
    sections: () => get('/api/analytics'),
    section: (id: string, days: number) => get(`/api/analytics/${encodeURIComponent(id)}${query({ days })}`),
  },
  // The Cerberus lane (server/modules/cerberus/MANUAL.md): center's read model of the fleet, read
  // whole. Every read answers its wire shape BARE — not wrapped in `{ success, data }` — and a
  // refusal is the app's `{ success: false, error }` envelope. The `cerberus_changed` frame is only
  // a HINT that something moved: the screen reads again and draws the answer, never the frame. The
  // check read takes two moments — `lookup`, the instant the sentence is about, and `end`, where the
  // 60 cells and the recorded results stand; both are epoch milliseconds and both default to now.
  // The mute and the lift answer the `CerberusMute` they wrote and the label answers 204; nobody
  // draws from those answers, because the screen is drawn from the read that follows the write.
  cerberus: {
    // `options.signal` lets the one caller that must judge a hung read (the provider's stale rule) bring a deadline
    // of its own: a signal handed in replaces `REQUEST_TIMEOUT_MS`'s, which older WebKit cannot build.
    overview: (options: ApiRequestOptions = {}) => get('/api/cerberus/overview', options),
    checks: () => get('/api/cerberus/checks'),
    check: (node: string, service: string, id: string, { lookup, end }: { lookup?: number; end?: number } = {}) =>
      get(`/api/cerberus/checks/${encodeURIComponent(node)}/${encodeURIComponent(service)}/${encodeURIComponent(id)}${query({ lookup, end })}`),
    lookup: (node: string, key: string, at: number) => get(`/api/cerberus/lookup${query({ node, key, at })}`),
    // `before` is exclusive, newest first: "Show earlier" passes the `at` of the oldest line it holds.
    activity: ({ before, limit }: { before?: number; limit?: number } = {}) => get(`/api/cerberus/activity${query({ before, limit })}`),
    mute: (input: CerberusMuteInput) => post('/api/cerberus/mutes', input),
    liftMute: (id: string) => post(`/api/cerberus/mutes/${encodeURIComponent(id)}/lift`, {}),
    setLabel: (input: CerberusLabelInput) => put('/api/cerberus/labels', input),
    enroll: (input: CerberusEnrollInput) => post('/api/cerberus/enrollments', input),
    enrollment: (name: string) => get(`/api/cerberus/enrollments/${encodeURIComponent(name)}`),
    // The fixes (server/modules/cerberus/MANUAL.md): the catalog read answers every unretired entry; a write
    // answers the entry it wrote, which nobody draws from (the screen is the read that follows). `runEntry`
    // answers `{ runId }` once the warden has accepted, up to 10 s after the press; a 409 says why not
    // (`CERBERUS_RUN_ACTIVE`: the check has a run going, `CERBERUS_NODE_SILENT`: its warden is not linked,
    // `CERBERUS_NODE_UPDATING`: its warden is updating).
    // `run(id)` is one run with every line it holds, which `useRunOutput` reads before its frames append.
    catalog: (options: ApiRequestOptions = {}) => get('/api/cerberus/catalog', options),
    writeEntry: (input: CerberusCatalogEntryInput) => post('/api/cerberus/catalog', input),
    setAuto: (id: string, on: boolean) => put(`/api/cerberus/catalog/${encodeURIComponent(id)}/auto`, { on }),
    runEntry: (id: string) => post(`/api/cerberus/catalog/${encodeURIComponent(id)}/run`, {}),
    run: (id: string, options: ApiRequestOptions = {}) => get(`/api/cerberus/runs/${encodeURIComponent(id)}`, options),
    // The warden updates (server/modules/cerberus/MANUAL.md): `wardens` answers the release on offer, each node's
    // version against it and the batch running; `startUpdate` answers `{ batch, updates }` and the screen follows
    // the batch by `updateBatch` (every update of it, with its steps). A 409 says why not (`CERBERUS_UPDATE_RUNNING`:
    // a batch is already going, `CERBERUS_NO_RELEASE`: nothing is built).
    wardens: (options: ApiRequestOptions = {}) => get('/api/cerberus/wardens', options),
    startUpdate: (nodes: string[]) => post('/api/cerberus/updates', { nodes }),
    updateBatch: (batch: string, options: ApiRequestOptions = {}) => get(`/api/cerberus/updates/${encodeURIComponent(batch)}`, options),
    // The diagnosis (server/modules/cerberus/MANUAL.md): `diagnose` answers `{ id }` at once and the diagnosis runs on
    // in the background (no `model`: center picks its own; a probe passes one); `diagnosis(id)` is the whole
    // `CerberusDiagnosisView` with every step, which `useDiagnosis` reads before its `cerberus_diag_step` frames append.
    // `runProposal` answers `{ runId }` and never touches the catalog; `promote` answers the new entry and is the only
    // route that does. A 409 says why not (`CERBERUS_DIAG_RUNNING`: the check has a diagnosis going, and for a run:
    // no proposal, or its one-off has expired).
    diagnose: (input: { node: string; check: string; model?: string }) => post('/api/cerberus/diagnoses', input),
    // The Fixes page: the pipeline's view (`CerberusFixView`), and its two presses on a problem nobody is working. Restart answers
    // `{ did }` or a 409 naming why there is nothing to restart; close answers 204.
    fix: () => get('/api/cerberus/fix'),
    restartFix: (node: string, service: string, check: string) =>
      post(`/api/cerberus/fix/${encodeURIComponent(node)}/${encodeURIComponent(service)}/${encodeURIComponent(check)}/restart`, {}),
    closeFix: (node: string, service: string, check: string) =>
      post(`/api/cerberus/fix/${encodeURIComponent(node)}/${encodeURIComponent(service)}/${encodeURIComponent(check)}/close`, {}),
    // The sweep: every problem nobody is working, taken up at one press; answers `CerberusFixSweep`.
    sweepFix: () => post('/api/cerberus/fix/sweep', {}),
    diagnosis: (id: string, options: ApiRequestOptions = {}) => get(`/api/cerberus/diagnoses/${encodeURIComponent(id)}`, options),
    runProposal: (id: string) => post(`/api/cerberus/diagnoses/${encodeURIComponent(id)}/run`, {}),
    promote: (id: string, input: CerberusPromoteInput) => post(`/api/cerberus/diagnoses/${encodeURIComponent(id)}/promote`, input),
    // The per-check switch for "Diagnose on its own": answers 204, and the sheet's own re-read of the check shows it.
    // A check that is not active is a 404 (`CERBERUS_UNKNOWN_CHECK`).
    setAutoDiagnosis: (node: string, service: string, id: string, on: boolean) =>
      put(`/api/cerberus/checks/${encodeURIComponent(node)}/${encodeURIComponent(service)}/${encodeURIComponent(id)}/auto-diagnosis`, { on }),
  },

  // The Gemini spend view's two doors (src/modules/gemini-spend, MAN-10233): `geminiUsage` is shadow-connector's
  // /api/gemini-usage through its lane (server/modules/gemini-usage), `geminiMeter` CloudCLI's own meter. Both answer a
  // bare Response: the view reads each door's status and sentence itself, so one door down never hides the other.
  geminiUsage: {
    usage: (range: 'today' | '7d' | '30d') => get(`/api/gemini-usage/usage${query({ range })}`),
    setSwitch: (feature: string, enabled: boolean) => put(`/api/gemini-usage/switches/${encodeURIComponent(feature)}`, { enabled }),
  },
  // The connector's /api/routes-usage through its lane (server/modules/routes-usage): Google Routes' own door, read-only.
  routesUsage: {
    usage: (range: 'today' | '7d' | '30d') => get(`/api/routes-usage/usage${query({ range })}`),
  },
  geminiMeter: {
    usage: (range: 'today' | '7d' | '30d') => get(`/api/gemini-meter/usage${query({ range })}`),
    setSwitch: (feature: string, enabled: boolean) => put(`/api/gemini-meter/switches/${encodeURIComponent(feature)}`, { enabled }),
  },

  // The affected-areas lane (the Tours tab; wire shapes in `@/shared/affected-areas-types`): DocuSketch tours,
  // what the reader saw in each pano, and the operator's marks, forwarded to shadow-connector by CloudCLI. Every
  // answer is its wire shape BARE. A failure arrives in one of three bodies, so read `.error` AND `.detail`, never one:
  // `{ error: string }` from the lane itself (503 `no_secret` / `unreachable`, 502 `unreadable`, 422 a malformed id or
  // query value, 404 a path the lane does not forward); `{ detail: string }` or `{ detail: [...] }` from shadow-connector's
  // reader routes, passed through (404 `no such tour`, FastAPI's list-shaped 422); `{ error, detail }` (`Refusal`) from
  // its marks routes. The answer type of each verb is named beside it. Ids are encoded here, so a caller passes them as
  // it holds them.
  // The slow press, `readPano`, outlasts the default deadline by design: a read of a pano's views takes up to 120 s (the
  // lane's own deadline), and the answer that says `refused` is the one the screen shows.
  affectedAreas: {
    // → TourList
    tours: ({ q, limit }: { q?: string; limit?: number } = {}) => get(`/api/affected-areas/tours${query({ q, limit })}`),
    // → TourDetail
    tour: (tourId: string) => get(`/api/affected-areas/tours/${encodeURIComponent(tourId)}`),
    // → PanoDetail
    pano: (tourId: string, panoId: string) =>
      get(`/api/affected-areas/tours/${encodeURIComponent(tourId)}/panos/${encodeURIComponent(panoId)}`),
    // → ReadResult
    readPano: (tourId: string, panoId: string, body: ReadRequest) =>
      post(`/api/affected-areas/tours/${encodeURIComponent(tourId)}/panos/${encodeURIComponent(panoId)}/read`, body, { timeoutMs: 120_000 }),
    // The bytes of one view's JPEG, not JSON: the caller reads `.blob()`. `options.signal` lets it abort a fetch
    // whose view has since changed.
    image: (sha: string, options: ApiRequestOptions = {}) => get(`/api/affected-areas/images/${encodeURIComponent(sha)}`, options),
    // The day-one layout (wire shapes in `@/shared/affected-areas-layout-types`). `readLayout` is the layout press: six
    // views at high thinking, so it outlasts even `readPano` (the lane gives it 270 s), and `{ armed: false }` is the
    // dry run that answers `planned` with the count and the budgets and buys nothing. `buildPlan` rebuilds the plan from
    // what is stored, with no model, and spends nothing; the screen sends it once when it opens on a `stale` plan.
    // → LayoutReadResult
    readLayout: (tourId: string, panoId: string, body: ReadRequest) =>
      post(`/api/affected-areas/tours/${encodeURIComponent(tourId)}/panos/${encodeURIComponent(panoId)}/layout`, body, { timeoutMs: 270_000 }),
    // → LayoutPlanResult
    buildPlan: (tourId: string) => post(`/api/affected-areas/tours/${encodeURIComponent(tourId)}/layout/plan`, {}),
    // The bytes of one floor's drawing (`DayOneFloor.drawingSha`), an SVG, not JSON: the caller reads `.blob()`, as it does
    // for `image`. `options.signal` lets it abort a fetch whose floor has since changed.
    planDrawing: (sha: string, options: ApiRequestOptions = {}) => get(`/api/affected-areas/layout-drawings/${encodeURIComponent(sha)}`, options),
    // → Codebook
    codebook: () => get('/api/affected-areas/codebook'),
    // The marks writes (`mark`, `missed`, `markUnderstanding`, `setThreshold`) are the marks plan's. wire.py names the
    // answer of `markUnderstanding` alone; the others answer the shape the contract already holds for what they wrote.
    // → Region (the one judged, its `mark` filled)
    mark: (regionId: string, body: MarkRequest) => post(`/api/affected-areas/regions/${encodeURIComponent(regionId)}/marks`, body),
    // → Region (the new human one)
    missed: (sha: string, body: MissedRequest) => post(`/api/affected-areas/images/${encodeURIComponent(sha)}/regions`, body),
    // → UnderstandingMarkResult
    markUnderstanding: (readId: string, body: UnderstandingMarkRequest) =>
      post(`/api/affected-areas/reads/${encodeURIComponent(readId)}/marks`, body),
    // → Queue. `skip` is the region ids a walk has passed over, at most 50: they leave the items and stay in `remaining`.
    queue: ({ mode, cls, limit, skip }: { mode: Queue['mode']; cls?: string; limit?: number; skip?: string[] }) =>
      get(`/api/affected-areas/queue${query({ mode, class: cls, limit, skip: skip?.join(',') })}`),
    // → Proving
    proving: ({ model, contract }: { model?: string; contract?: string } = {}) =>
      get(`/api/affected-areas/proving${query({ model, contract })}`),
    // → ProvingClass (the class as it now stands, its line moved)
    setThreshold: (cls: string, body: ThresholdRequest) => put(`/api/affected-areas/thresholds/${encodeURIComponent(cls)}`, body),
  },

  // The carrier-bulletins lane (the Bulletins view of the Cerberus tab; wire shapes in `@/shared/carrier-bulletins-types`):
  // what Claude read in each carrier's SERVPRO bulletin and what the house settled it into, forwarded to shadow-connector
  // by CloudCLI. READ-ONLY: every verb is a GET, and no verb here writes a rule. Every JSON answer is its wire shape BARE,
  // in snake_case. A failure arrives as `affectedAreas`' do: `{ error: string }` from the lane, `{ detail: string }`
  // passed through from shadow-connector (404: no such bulletin or page). The answer of each verb is named beside it.
  // Ids are encoded here, so a caller passes them as it holds them.
  carrierBulletins: {
    // → OverviewRow[] (every carrier with a current file). The response header `X-Left-Out`, a JSON array of
    // LeftOutCarrier, names a carrier whose file could not be planned and so has no row; `useOverview` reads it.
    overview: (options: ApiRequestOptions = {}) => get('/api/carrier-bulletins/overview', options),
    // → BulletinPage[] (one bulletin's pages, in page order)
    pages: (bulletinId: string, options: ApiRequestOptions = {}) =>
      get(`/api/carrier-bulletins/bulletins/${encodeURIComponent(bulletinId)}/pages`, options),
    // → PageReading (what Claude read on one page)
    page: (bulletinId: string, page: number, options: ApiRequestOptions = {}) =>
      get(`/api/carrier-bulletins/bulletins/${encodeURIComponent(bulletinId)}/pages/${encodeURIComponent(page)}`, options),
    // The bytes of one page's PNG, not JSON: the caller reads `.blob()`. `sha` is the file's `file_sha256`. `options.signal`
    // lets it abort a fetch whose page has since changed.
    image: (sha: string, page: number, options: ApiRequestOptions = {}) =>
      get(`/api/carrier-bulletins/files/${encodeURIComponent(sha)}/pages/${encodeURIComponent(page)}/image`, options),
  },

  // The proving-views lanes (the Proving face of the Cerberus tab; wire shapes in `@/shared/bulletin-compare-types`,
  // `@/shared/codex-review-types` and `@/shared/shadow-scoreboard-types`): shadow-connector's bulletin compare, codex
  // review queue and shadow scoreboard, forwarded by CloudCLI. Every JSON answer is its wire shape BARE, in snake_case. A
  // failure arrives as `carrierBulletins`' do: `{ error }` from the lane, `{ error, detail }` or `{ detail }` passed
  // through from shadow-connector. ONE write: `codexReview.curate`, a money path (the engine announces each committed
  // flip and bills re-price on it), pressed only by the operator. Ids are encoded here.
  provingViews: {
    bulletinCompare: {
      // → CompareCarrier[]
      carriers: (options: ApiRequestOptions = {}) => get('/api/proving-views/bulletin-compare/carriers', options),
      // → CompareRule[] (one bulletin's rules, in the engine's order)
      rules: (bulletinId: string, options: ApiRequestOptions = {}) =>
        get(`/api/proving-views/bulletin-compare/rules${query({ bulletin_id: bulletinId })}`, options),
      // The bulletin's PDF bytes, not JSON: the caller reads `.blob()`. Answered `no-store`.
      pdf: (bulletinId: string, options: ApiRequestOptions = {}) =>
        get(`/api/proving-views/bulletin-compare/pdf/${encodeURIComponent(bulletinId)}`, options),
    },
    codexReview: {
      // → CodexQueue
      queue: (options: ApiRequestOptions = {}) => get('/api/proving-views/codex-review/queue', options),
      // → CurateAnswer (404 `codex_curate_not_found`: no such rule; 422: a bad id or action)
      curate: (ruleId: string, action: CodexAction, options: ApiRequestOptions = {}) => {
        const body: CurateRequest = { rule_id: ruleId, action };
        return post('/api/proving-views/codex-review/curate', body, options);
      },
    },
    shadowScoreboard: {
      // → Scoreboard. The engine answers in 20 to 30 s, past the app's default ceiling, so the read waits as long as the lane's
      // own 90 s bound (shadow-scoreboard.routes.ts) rather than giving up while the answer is on its way.
      scoreboard: (options: ApiRequestOptions = {}) => get('/api/proving-views/shadow-scoreboard/scoreboard', { timeoutMs: 90_000, ...options }),
      // → ScoreboardJob (404: no shadow frozen for the job yet)
      job: (jobId: string, options: ApiRequestOptions = {}) =>
        get(`/api/proving-views/shadow-scoreboard/job/${encodeURIComponent(jobId)}`, options),
    },
  },

  // The upload-runs lane (the Uploads view of the Cerberus tab; wire shapes in `@/shared/upload-runs-types`): the upload agent's
  // runs — a window's overview, one run whole and its events — forwarded to shadow-connector by CloudCLI. READ-ONLY: every verb is
  // a GET, and nothing here starts, answers or stops a run. Every JSON answer is its wire shape BARE, in snake_case. A failure
  // arrives as `carrierBulletins`' do: `{ error: string }` from the lane, `{ detail: string }` passed through from shadow-connector
  // (404: no such run). The answer of each verb is named beside it. A session id is encoded here, so a caller passes it as it holds it.
  // The two URLs are for `EventSource`, which cannot send an Authorization header, so the token rides along as a query parameter, as
  // `searchConversationsUrl`'s does; `authenticateToken` reads it there, and the lane never forwards it upstream.
  uploadRuns: {
    // → UploadRunsOverview. `days` is the window (the lane takes 7, 30 or 90, and 30 when it is left out), `by` one `generated_by`
    // stamp, `account` one account id, and `tests` brings the dry runs in, which the overview leaves out otherwise.
    overview: (
      { days, by, tests, account }: { days?: UploadRunsWindowDays; by?: string; tests?: boolean; account?: string } = {},
      options: ApiRequestOptions = {},
    ) => get(`/api/upload-runs/overview${query({ days, by, tests: tests ? 1 : undefined, account })}`, options),
    // → UploadRunWhole (404: no such run)
    run: (sid: string, options: ApiRequestOptions = {}) => get(`/api/upload-runs/runs/${encodeURIComponent(sid)}`, options),
    // → UploadRunEventsPage. `after` is the last `seq` held (0 for the first page) and `limit` the page's size (500 when left out, at most 1000).
    events: (sid: string, { after, limit }: { after?: number; limit?: number } = {}, options: ApiRequestOptions = {}) =>
      get(`/api/upload-runs/runs/${encodeURIComponent(sid)}/events${query({ after, limit })}`, options),
    // The live run's own stream, for `EventSource`: its events AFTER `seq` `from`, as `bubble` events. `from` is the last `seq` the caller already
    // holds — the cursor `events` calls `after` — so pass that `seq` and never the next one wanted: the stream replays `seq > from`, and
    // `streamUrl(sid, last + 1)` would skip event `last + 1`. 0 replays all its ring still holds. The lane answers 410 for a run that is not live.
    streamUrl: (sid: string, from?: number) =>
      `/api/upload-runs/runs/${encodeURIComponent(sid)}/stream${query({ from, token: getStoredAuthToken() })}`,
    // The feed, for `EventSource`: an `UploadRunsFrame` each time a run opens, moves or ends and each time a walk of one writes progress.
    feedUrl: () => `/api/upload-runs/feed${query({ token: getStoredAuthToken() })}`,
  },

  // The scheduling-report lane (the Scheduling view of the Cerberus tab; wire shapes in `@/shared/scheduling-report-types`): each
  // visit booked, changed or cancelled — the form's session and the presses it made, with a verdict — forwarded to the :8004
  // backend by CloudCLI. READ-ONLY: every verb is a GET, and nothing here books, changes or cancels a visit. Every JSON answer is
  // its wire shape BARE, in snake_case. A failure arrives as `uploadRuns`' do: `{ error: string }` from the lane, `{ detail: string }`
  // passed through from the backend (404: no such entry). The answer of each verb is named beside it. An entry id is encoded here,
  // so a caller passes it as it holds it. The feed's URL is for `EventSource`, which cannot send an Authorization header, so the
  // token rides along as a query parameter, as `uploadRuns.feedUrl`'s does; the lane never forwards it upstream.
  schedulingReport: {
    // → SchedulingOverview. `days` is the window (the lane takes 7, 30 or 90, and 30 when it is left out), `by` one actor stamp
    // (`eis:<login>`), `account` one account id, and `machines` brings machine calls in, which the overview leaves out otherwise.
    overview: (
      { days, by, machines, account }: { days?: SchedulingWindowDays; by?: string; machines?: boolean; account?: string } = {},
      options: ApiRequestOptions = {},
    ) => get(`/api/scheduling-report/overview${query({ days, by, machines: machines ? 1 : undefined, account })}`, options),
    // → SchedulingEntryWhole (404: no such entry). `id` is a session id for a form entry, an act id for a direct one.
    entry: (id: string, options: ApiRequestOptions = {}) =>
      get(`/api/scheduling-report/entries/${encodeURIComponent(id)}`, options),
    // The feed, for `EventSource`: a `SchedulingFeedFrame` (`{ type: 'changed' }`) each time a visit write or a form's report is recorded.
    feedUrl: () => `/api/scheduling-report/feed${query({ token: getStoredAuthToken() })}`,
  },

  // The daybook-feedback lane (the Gina face of the Cerberus tab; wire shapes in `@/shared/daybook-feedback-types`): what Gina sent
  // from the Daybook's ? button, read through CloudCLI's allowlisted forwarder, and the three acts that decide a note. Reads are
  // GETs and answer their wire shape BARE. An act answers 201 `{ outcome }`; 409 `{ error: 'decided', outcome }` when the note already
  // holds a decision; 422 `{ error }` when the house refused it and made nothing; 502 `{ error, made }` when the verb ran and its record
  // did not land (pressing again records it). A fault of the lane itself is 503 `{ error }` (the Daybook, or its secret). The feed's URL is for
  // `EventSource`, which cannot send an Authorization header, so the token rides along as a query parameter; the lane never forwards it.
  daybookFeedback: {
    // → GinaNotesAnswer: the notes still waiting, or every note with what became of it; newest first, 200 at most.
    notes: (state: GinaNotesState, options: ApiRequestOptions = {}) =>
      get(`/api/daybook-feedback/notes${query({ state })}`, options),
    // → GinaNote (404: no such note).
    note: (id: number, options: ApiRequestOptions = {}) => get(`/api/daybook-feedback/notes/${encodeURIComponent(String(id))}`, options),
    // The feed, for `EventSource`: named events `note` (she sent one) and `decided` (one was decided), each carrying only the note's id.
    feedUrl: () => `/api/daybook-feedback/feed${query({ token: getStoredAuthToken() })}`,
    // The three acts → `{ outcome }` (see above). Bug files the ticket on Gina's board, Feature adds an idea under the epic, Set aside makes nothing.
    fileBug: (id: number, body: GinaBugBody, options: ApiRequestOptions = {}) =>
      post(`/api/daybook-feedback/notes/${encodeURIComponent(String(id))}/bug`, body, options),
    makeFeature: (id: number, body: GinaFeatureBody, options: ApiRequestOptions = {}) =>
      post(`/api/daybook-feedback/notes/${encodeURIComponent(String(id))}/feature`, body, options),
    setAside: (id: number, body: GinaAsideBody, options: ApiRequestOptions = {}) =>
      post(`/api/daybook-feedback/notes/${encodeURIComponent(String(id))}/aside`, body, options),
  },

  // The dispatcher lane (docs/MANUAL.md (dispatcher)): the plans in the dispatcher's own store, and the
  // verbs the plan cards, the arc header and In flight's queue press. The picture is `dispatcher status
  // --json` relayed whole, and the verbs are relayed to the dispatcher's own binary by argv, never by a shell.
  //
  // The verbs are read from the RAW response for one reason worth naming: the dispatcher prints its
  // refusals on STDOUT (`REFUSED schedule
  // <name>: is live — stop it first`, exit 2), not on stderr, so a 409 body carries the verdict
  // in `stdout` and the reader looks there first. Its successes are on stdout too (`UNSCHEDULED
  // <name>`), so the answer is the same field either way.
  dispatcher: {
    plans: () => get('/api/dispatcher/plans'),
    plan: (name: string) => get(`/api/dispatcher/plans/${encodeURIComponent(name)}`),
    stop: (name: string) => post(`/api/dispatcher/plans/${encodeURIComponent(name)}/stop`, {}),
    resume: (name: string) => post(`/api/dispatcher/plans/${encodeURIComponent(name)}/resume`, {}),
    // The card's Release on a plan held at the gate (`dispatcher resume <plan> --by release`): the plan takes its turn in
    // the queue, where `resume` (Start) is the override that goes past it.
    release: (name: string) => post(`/api/dispatcher/plans/${encodeURIComponent(name)}/release`, {}),
    park: (name: string) => post(`/api/dispatcher/plans/${encodeURIComponent(name)}/park`, {}),
    unpark: (name: string) => post(`/api/dispatcher/plans/${encodeURIComponent(name)}/unpark`, {}),
    // A plan out of the store for good (`dispatcher drop <plan>`): `DROPPED <name>`, or the
    // dispatcher's REFUSED line while a phase walks or a planner outing is live, as a 409.
    drop: (name: string) => post(`/api/dispatcher/plans/${encodeURIComponent(name)}/drop`, {}),
    // A plan's STALLED planner outing put back to work (`dispatcher planner-resume <plan>`): the
    // dispatcher reads which door from its own store — `cut`, `judge`, or a `tell` of `continue` — and
    // answers with that door's own sentence (`LAUNCHED cut <plan> — run …`, `QUEUED …` or `FAILED …`), or `REFUSED planner-resume …` as a 409.
    plannerResume: (name: string) => post(`/api/dispatcher/plans/${encodeURIComponent(name)}/planner-resume`, {}),
    // The operator's lift of the usage pacer's hold for ONE plan (`dispatcher override <plan> --by app:card`):
    // `OVERRIDDEN <plan> — …`, or the dispatcher's REFUSED line (a finished plan, one already past the pacer)
    // as a 409. `overrideOff` puts the hold back (`… --off`). The pacer's gate only — no model word moves.
    override: (name: string) => post(`/api/dispatcher/plans/${encodeURIComponent(name)}/override`, {}),
    overrideOff: (name: string) => post(`/api/dispatcher/plans/${encodeURIComponent(name)}/override-off`, {}),
    // A feature already cut into steps, none started, on Claude, built in ONE session instead (`dispatcher single <plan> --by app:card`):
    // `MOVED <plan> — …`, or the dispatcher's REFUSED line (a feature already building, one already in one session, one on DeepSeek) as a 409.
    single: (name: string) => post(`/api/dispatcher/plans/${encodeURIComponent(name)}/single`, {}),
    // The same lift for an EPIC's own queued outings (`dispatcher override <arc> --by app:card`) — its design before any plan of
    // it exists, its whole-arc cut, a tell, its judgment — and its undo. Never its plans' phases: each plan card lifts its own.
    // An epic's `Build in one session` (`dispatcher single <arc> --by app:card`): every feature the plan card's press would move, in one write.
    arcSingle: (name: string) => post(`/api/dispatcher/arcs/${encodeURIComponent(name)}/single`, {}),
    arcOverride: (name: string) => post(`/api/dispatcher/arcs/${encodeURIComponent(name)}/override`, {}),
    arcOverrideOff: (name: string) => post(`/api/dispatcher/arcs/${encodeURIComponent(name)}/override-off`, {}),
    // The operator's brake on ONE feature's designing and planning (`dispatcher pause-planning <plan> --by app:card`): the dispatcher
    // holds its designs, tells, cuts and judgments and ends the outing in flight, answering `PAUSED PLANNING <plan> — …`, or its
    // REFUSED line (a finished feature, a pause already standing) as a 409. `resumePlanning` lifts it and sends back what the brake
    // ended (`RESUMED PLANNING <plan> — …`). The walk is untouched: `stop` and `resume` stay the walk's.
    pausePlanning: (name: string) => post(`/api/dispatcher/plans/${encodeURIComponent(name)}/pause-planning`, {}),
    resumePlanning: (name: string) => post(`/api/dispatcher/plans/${encodeURIComponent(name)}/resume-planning`, {}),
    // The same two presses for an EPIC (`dispatcher pause-planning|resume-planning <arc>`) — its design and cut and every outing of its
    // features — pressed from the epic's Planning line, and by the name its planner entry carries for the loose line of an epic with no
    // feature yet.
    arcPausePlanning: (name: string) => post(`/api/dispatcher/arcs/${encodeURIComponent(name)}/pause-planning`, {}),
    arcResumePlanning: (name: string) => post(`/api/dispatcher/arcs/${encodeURIComponent(name)}/resume-planning`, {}),
    // "Accept when cut" on a DESIGNED plan (`dispatcher arm-accept <plan> --by app:card --design <stamp>`): the
    // stamp is the plan's `design_loaded_at` as the card drew it, so a press on a design that has since moved is
    // refused by the dispatcher. `disarmAccept` is its Cancel. The arc pair presses/cancels every designed (armed)
    // plan of the arc on each plan's own current design — no stamp travels.
    armAccept: (name: string, design: string) => post(`/api/dispatcher/plans/${encodeURIComponent(name)}/arm-accept`, { design }),
    disarmAccept: (name: string) => post(`/api/dispatcher/plans/${encodeURIComponent(name)}/disarm-accept`, {}),
    arcArmAccept: (name: string) => post(`/api/dispatcher/arcs/${encodeURIComponent(name)}/arm-accept`, {}),
    arcDisarmAccept: (name: string) => post(`/api/dispatcher/arcs/${encodeURIComponent(name)}/disarm-accept`, {}),
    // The operator's answer to a plan's prompt, from its card: the ask exactly as the card drew
    // it, the chosen label (or typed words) by question, and a Rework's notes by question. A
    // refusal is a RESULT (409), as for every verb.
    answer: (ask: DispatcherAsk, answers: Record<string, string>, notes?: Record<string, string>) =>
      post('/api/dispatcher/answer', { ask, answers, ...(notes ? { notes } : {}) }),
    // A plan's own DeepSeek / Claude word (`dispatcher model <plan> <word>`). The plan card's
    // control relays it; nothing is optimistic, and the next `dispatcher_state` frame reads the
    // word back. Restarts nothing — the word is read when a chain is LAUNCHED.
    model: (name: string, model: DispatcherModelChoice) => post(`/api/dispatcher/plans/${encodeURIComponent(name)}/model`, { model }),
    // The DISPATCH ARC deck's three presses (`dispatcher model|stop|resume <arc> …`), each
    // relayed to the arc's own door. Separate routes from the plan's because an arc is addressed by
    // its own door (`.arc`), never through a plan's.
    //
    // AN ARC HAS NO WALK OF ITS OWN: the dispatcher applies the PLAN verb to the arc's plans in one
    // step — `stop` over the arc's walking plans, `resume` over its stopped ones — so
    // the deck's press and one typed at a terminal are the same verb on the same set of plans. A
    // `/arcs/…` route for each is the whole reason the two surfaces cannot drift.
    arcModel: (name: string, model: DispatcherModelChoice) => post(`/api/dispatcher/arcs/${encodeURIComponent(name)}/model`, { model }),
    arcStop: (name: string) => post(`/api/dispatcher/arcs/${encodeURIComponent(name)}/stop`, {}),
    arcResume: (name: string) => post(`/api/dispatcher/arcs/${encodeURIComponent(name)}/resume`, {}),
    // An epic moved in the queue In flight runs top down (`dispatcher queue <arc> --before <arc> | --last`):
    // a drop on the queue's decks, named by a neighbour — `{ before }` or `{ last: true }` — never by an
    // index. A 409 carries the dispatcher's own refusal (an epic whose turn has ended is no longer in the
    // queue); nothing is optimistic, and the next `dispatcher_state` frame draws the order the store holds.
    arcQueue: (name: string, move: DispatcherQueueMove) =>
      post(`/api/dispatcher/arcs/${encodeURIComponent(name)}/queue`, move),
    // The epic dial's one word (`dispatcher epics <word>`): `pause` / `resume` (Pause all), or `run-planning` /
    // `hold-planning` (planning let through Pause all, and held again) — a BOARD verb that names no plan and no arc,
    // so its route has no name in it.
    epics: (word: DispatcherEpicsWord) => post('/api/dispatcher/epics', { word }),
    // The board's one Start (`dispatcher start`): every plan held for its first Start let go at once, the
    // queue and the dial then ordering them. A BOARD verb like `epics`, with no name and no body.
    start: () => post('/api/dispatcher/start', {}),
    // Hide and Show (`dispatcher hide <name>…`, `dispatcher unhide <name>…`): the operator's hold on a plan and the way
    // back. BOARD verbs like `epics` and `start` — the names travel in the body, plans' and epics' alike (an epic's
    // name acts on every open, or every hidden, plan of it) — and the dispatcher's sentence is the answer, a refusal
    // (a finished plan, a plan that is not hidden) a 409. Nothing is optimistic: the next frame reads the store back.
    hide: (names: readonly string[]) => post('/api/dispatcher/hide', { names }),
    unhide: (names: readonly string[]) => post('/api/dispatcher/unhide', { names }),
    // A stopped plan's Resume at a time — `offpeak`, an ISO instant with a zone, or `none` to cancel —
    // through the server's one reader of the three shapes.
    schedule: (name: string, when: string) => post(`/api/dispatcher/plans/${encodeURIComponent(name)}/schedule`, { when }),
    // The dispatcher's next DeepSeek off-peak moment (`{ at }`, epoch seconds, or null), relayed
    // from the dispatcher's own binary.
    offpeak: () => get('/api/dispatcher/plans/offpeak'),
  },

  // The roadmap lane (`server/modules/roadmap/`): the picture `dispatcher roadmap show --json` prints,
  // read whole, and the nine writes the Roadmap tab presses — one helper per route. Read RAW like the
  // dispatcher's verbs above, for the same reason: a write the dispatcher refuses answers 409 with its
  // own sentence in the body's `stdout` (and a body the lane's fence refuses answers 400 with the
  // sentence in `error`), so the reader looks at the body whatever the status. Nothing is optimistic:
  // the picture redraws from the `roadmap_state` frame a landed write pokes.
  roadmap: {
    picture: () => get('/api/roadmap'),
    // One feature's active regression cases, read when its dialog opens (`FeatureDialog`'s Cases
    // section, through `useFeatureCases`): `{ cases }`, or 400/502 with the reason in `error`.
    cases: (feature: string) => get(`/api/roadmap/cases?feature=${encodeURIComponent(feature)}`),
    add: (body: RoadmapWriteBody) => post('/api/roadmap/add', body),
    edit: (body: RoadmapWriteBody) => post('/api/roadmap/edit', body),
    move: (body: RoadmapWriteBody) => post('/api/roadmap/move', body),
    propose: (body: RoadmapWriteBody) => post('/api/roadmap/propose', body),
    unpropose: (body: RoadmapWriteBody) => post('/api/roadmap/unpropose', body),
    block: (body: RoadmapWriteBody) => post('/api/roadmap/block', body),
    unblock: (body: RoadmapWriteBody) => post('/api/roadmap/unblock', body),
    remove: (body: RoadmapWriteBody) => post('/api/roadmap/remove', body),
    // The design door, not a roadmap verb: it sends the feature to Eupalinos (`dispatcher design`).
    promote: (body: RoadmapWriteBody) => post('/api/roadmap/promote', body),
  },

  // The heal reflex, the runner's twin lane: the worker's own summary (the tab's whole poll),
  // one kind's rows WHEN the operator opens that kind — never inside the poll — and the two hands
  // that change something, a cycle's Start/Stop and the ignore table. Its switches ride under
  // `settings` beside `healMaster`, where every flag file on this host lives.
  heal: {
    summary: () => get('/api/heal/summary'),
    byKind: (kind: string) => get(`/api/heal/kind/${encodeURIComponent(kind)}`),
    // → HealSessionsAnswer (`@/modules/heal`): a second surface's read, never the poll's — the rows filed in a set of Claude sessions and
    // the heals that touched them, which Cerberus's Uploads view draws for its runs. `ids` are 1 to 200 lowercase session uuids; the
    // route answers 422 `{ error }` for any other list.
    sessions: (ids: readonly string[], options: ApiRequestOptions = {}) =>
      get(`/api/heal/sessions${query({ ids: ids.join(',') })}`, options),
    ignore: () => get('/api/heal/ignore'),
    addIgnore: (body: { tool: string; pattern: string; reason: string }) =>
      post('/api/heal/ignore', body),
    // A refusal is a 200 answer `{cycle, started: false, stage, why}`, never an error.
    cycleStart: () => post('/api/heal/cycle', {}),
    cycleStop: () => post('/api/heal/cycle/stop', {}),
  },

  // The launch table (`~/.claude/charters/launch.toml`) behind Settings → Agents → Edit Agent Chains, relayed
  // from the launch-table CLI: the census the window draws, one row's pins, and the table's defaults. Every
  // write answers with the census read back after it, so the window never holds a picture the table did not confirm.
  //
  // A write waits as long as the relay lets the CLI run (90 s: the lock, then the shims' regeneration),
  // plus a margin: at the browser's default 30 s a slow but healthy save would be called "not saved"
  // while the CLI went on to write it.
  agentLaunch: {
    census: () => get('/api/agent-launch'),
    saveRow: (name: string, change: AgentLaunchRowChange) =>
      put('/api/agent-launch/rows/' + encodeURIComponent(name), change, { timeoutMs: AGENT_LAUNCH_WRITE_TIMEOUT_MS }),
    saveDefaults: (change: AgentLaunchDefaultsChange) =>
      put('/api/agent-launch/defaults', change, { timeoutMs: AGENT_LAUNCH_WRITE_TIMEOUT_MS }),
    // A profile's name rides in the body, never in the path.
    saveProfile: (name: string, replace: boolean) =>
      put('/api/agent-launch/profiles', { name, replace }, { timeoutMs: AGENT_LAUNCH_WRITE_TIMEOUT_MS }),
    loadProfile: (name: string) =>
      post('/api/agent-launch/profiles/load', { name }, { timeoutMs: AGENT_LAUNCH_WRITE_TIMEOUT_MS }),
    deleteProfile: (name: string) =>
      post('/api/agent-launch/profiles/delete', { name }, { timeoutMs: AGENT_LAUNCH_WRITE_TIMEOUT_MS }),
  },

  // The R&D place (src/modules/rnd): the picture, and one dispatcher rnd verb per write. A refusal is the dispatcher's own sentence
  // in the body (stdout, or the relay's error), so the reader looks at the body whatever the status; the picture redraws from the
  // rnd_state frame a landed write pokes.
  rnd: {
    picture: () => get('/api/rnd'),
    settings: (body: { webSearch?: boolean; scoutsRun?: RndScoutsRun } & RndScheduleChange) => put('/api/rnd/settings', body),
    addSource: (body: { url: string; label?: string }) => post('/api/rnd/sources', body),
    removeSource: (body: { url: string }) => del('/api/rnd/sources', body),
    scout: () => post('/api/rnd/scout', {}),
    adopt: (name: string) => post('/api/rnd/candidates/' + encodeURIComponent(name) + '/adopt', {}),
    reject: (name: string, body: { why: string }) => post('/api/rnd/candidates/' + encodeURIComponent(name) + '/reject', body),
    reopen: (name: string) => post('/api/rnd/candidates/' + encodeURIComponent(name) + '/reopen', {}),
    spike: (name: string, body: { projectPath: string }) => post('/api/rnd/candidates/' + encodeURIComponent(name) + '/spike', body),
  },

  // The Test Suite face: the house's regression cases, from the relay's held reading of the cases door. Each answers its body,
  // or { error } with the server's sentence: 400 for a value outside its vocabulary, 404 for a case the list never printed,
  // 502 when the door did not answer. fresh asks the relay to read the door again first.
  testSuite: {
    summary: (fresh = false) => get(`/api/test-suite${query({ fresh: fresh ? 1 : undefined })}`),
    // query() drops an empty value, but an empty area= is the relay's word for the cases with no area, so it is added here.
    cases: (filters: SuiteQuery, offset: number, limit: number) => get(`/api/test-suite/cases${query({ ...filters, offset, limit })}${filters.area === '' ? '&area=' : ''}`),
    one: (suite: string, name: string) => get(`/api/test-suite/case${query({ suite, name })}`),
  },

  // Arete's station (src/modules/arete): the picture, and one dispatcher arete verb per write. A refusal is the dispatcher's own
  // sentence in the body; the picture redraws from the arete_state frame a landed write pokes.
  arete: {
    picture: () => get('/api/arete'),
    settings: (body: AreteSettingsChange) => put('/api/arete/settings', body),
    go: () => post('/api/arete/go', {}),
    stop: (body: { now?: boolean } = {}) => post('/api/arete/stop', body),
    judge: (ticketId: number) => post('/api/arete/tickets/' + ticketId + '/judge', {}),
  },

  // Her Housekeeping line, the same five doors on its own mount (dispatcher housekeeping), plus Bring back: one file a run
  // removed without a card, written back from git by its removal's id. The picture redraws from the housekeeping_state frame.
  housekeeping: {
    picture: () => get('/api/housekeeping'),
    settings: (body: AreteSettingsChange) => put('/api/housekeeping/settings', body),
    go: () => post('/api/housekeeping/go', {}),
    stop: (body: { now?: boolean } = {}) => post('/api/housekeeping/stop', body),
    judge: (ticketId: number) => post('/api/housekeeping/tickets/' + ticketId + '/judge', {}),
    restore: (removalId: number) => post('/api/housekeeping/removals/' + removalId + '/restore', {}),
  },

  // The API tab's Jev view: one reader answer per window, and the one thing the view can CHANGE —
  // the replay cache. Both go through the server's door, which runs `scripts/jev`; nothing in the
  // browser reads the ledger, the account file or the cache for itself. The window and the feed
  // length ride the query string, where the route holds each to a token shape before it can reach
  // an argument.
  jev: {
    summary: (range: JevRange, feed: number) => get(`/api/jev/summary?range=${range}&feed=${feed}`),
    clearCache: () => post('/api/jev/cache/clear', {}),
  },

  // The Kanban board (docs/MANUAL.md (kanban)). Boards are GLOBAL: the selected board is a server-side
  // setting, so switching projects never switches boards, and the only method here that names a
  // project is the first-mount lookup that adopts a board for the project the panel opened with.
  // Writes carry no actor — there is no per-user identity on this board yet, and the server
  // defaults every audit row to `'operator'`. `laneCards` takes a lane as a SET of statuses and
  // joins them for the wire, because which statuses compose a lane (To Do is `todo` plus
  // `questions` with autonomy off) is the panel's policy and only the panel's.
  kanban: {
    boards: () => get('/api/kanban/boards'),
    createBoard: (body: { name: string; projectId?: string | null; repos?: string[] }) => post('/api/kanban/boards', body),
    updateBoard: (id: string, body: Record<string, unknown>) =>
      patch(`/api/kanban/boards/${encodeURIComponent(id)}`, body),
    deleteBoard: (id: string) => del(`/api/kanban/boards/${encodeURIComponent(id)}`, {}),
    selectBoard: (id: string) => post(`/api/kanban/boards/${encodeURIComponent(id)}/select`, {}),
    lanes: (id: string) => get(`/api/kanban/boards/${encodeURIComponent(id)}/lanes`),
    // The header's five registers in one request — three of this board, two of the whole estate.
    vitals: (id: string) => get(`/api/kanban/boards/${encodeURIComponent(id)}/vitals`),

    // The lessons lane's REVIEW surface (docs/MANUAL.md (memory-intake); the store itself is
    // docs/MANUAL.md (kanban)'s). Every call here is a person's: STAGING a lesson is the agent's, over MCP,
    // and this app never writes one.
    //
    // `lessons` asks for `staged` and nothing else, at the route's own ceiling rather than its
    // default of a hundred — a review list that quietly stops at a hundred while the strip above it
    // counts the whole estate is two screens disagreeing about one number. `lesson` is the ONE route
    // here that carries a body: the list is lean by contract, so a row is read whole only when somebody opens it.
    //
    // Both reviews are read from the RAW response, for the reason `memory.approve` above is: a 422
    // is a VERDICT — the server's own sentence naming the state the lesson is actually in — and a
    // 404 is a lesson reviewed elsewhere and now nothing. Neither is a failed request a caller
    // should have to dig a status out of an exception for.
    lessons: () => get(`/api/kanban/lessons?status=staged&limit=${LESSON_LIST_LIMIT}`),
    lesson: (lessonId: string) => get(`/api/kanban/lessons/${encodeURIComponent(lessonId)}`),
    approveLesson: (lessonId: string) =>
      post(`/api/kanban/lessons/${encodeURIComponent(lessonId)}/approve`, {}),
    rejectLesson: (lessonId: string) =>
      post(`/api/kanban/lessons/${encodeURIComponent(lessonId)}/reject`, {}),
    laneCards: (id: string, statuses: string[], cursor?: string | null, limit = 50) =>
      get(`/api/kanban/boards/${encodeURIComponent(id)}/cards?status=${encodeURIComponent(statuses.join(','))}&limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`),
    createCard: (id: string, body: Record<string, unknown>) => post(`/api/kanban/boards/${encodeURIComponent(id)}/cards`, body),
    boardForProject: (projectId: string) => get(`/api/kanban/projects/${encodeURIComponent(projectId)}/board`),
    card: (id: string) => get(`/api/kanban/cards/${encodeURIComponent(id)}`),
    // The Bugs view's Dashboard face's one read: `board` is a board id or `all`; `days` the window. Answers `BugDashboardAnswer`.
    dashboard: (board: string, days: number) => get(`/api/kanban-dispatch/dashboard?board=${encodeURIComponent(board)}&days=${days}`),
    // The changelog as Markdown (`text/markdown`, one dated line per card), what the dashboard's Copy as Markdown copies.
    changelogMarkdown: (board: string) => get(`/api/kanban/changelog?board=${encodeURIComponent(board)}&format=md`),
    // The Proposed features face's one read: `board` a board id or `all`, `state` open or all. Answers `{ proposals: BugProposal[] }`.
    proposals: (board: string, state: 'open' | 'all') => get(`/api/kanban-dispatch/proposals?board=${encodeURIComponent(board)}&state=${state}`),
    // The four answers to a proposal. Each answers `{ line }`, or a 409 `{ error }` carrying the dispatcher's refusal.
    // An idea lands under an epic `{ arc }`, an epic proposal under a milestone `{ milestone }`.
    promoteProposal: (id: number, target: ProposalPromoteTarget) => post(`/api/kanban-dispatch/proposals/${id}/promote`, target),
    sendBackProposal: (id: number) => post(`/api/kanban-dispatch/proposals/${id}/send-back`, {}),
    dismissProposal: (id: number, reason: string) => post(`/api/kanban-dispatch/proposals/${id}/dismiss`, { reason }),
    setProposalPriority: (id: number, priority: KanbanPriority) => post(`/api/kanban-dispatch/proposals/${id}/priority`, { priority }),
    // The dashboard's three hunter presses. Each answers `{ line }`, or a 409 `{ error }` carrying the dispatcher's refusal.
    huntNight: () => post('/api/kanban-dispatch/hunts/night', {}),
    huntStop: () => post('/api/kanban-dispatch/hunts/stop', {}),
    huntReopen: (body: { hunt: string; project: string; unit: string }) => post('/api/kanban-dispatch/hunts/reopen', body),
    updateCard: (id: string, body: Record<string, unknown>) => patch(`/api/kanban/cards/${encodeURIComponent(id)}`, body),
    moveCard: (id: string, body: Record<string, unknown>) => post(`/api/kanban/cards/${encodeURIComponent(id)}/move`, body),
    archiveCard: (id: string) => post(`/api/kanban/cards/${encodeURIComponent(id)}/archive`, {}),
    addTag: (id: string, tag: string) => post(`/api/kanban/cards/${encodeURIComponent(id)}/tags`, { tag }),
    removeTag: (id: string, tag: string) => del(`/api/kanban/cards/${encodeURIComponent(id)}/tags/${encodeURIComponent(tag)}`),
    addQuestion: (id: string, body: Record<string, unknown>) => post(`/api/kanban/cards/${encodeURIComponent(id)}/questions`, body),
    answerQuestion: (id: string, body: Record<string, unknown>) => post(`/api/kanban/questions/${encodeURIComponent(id)}/answer`, body),
    fileIssue: (id: string, body: { text: string }) => post(`/api/kanban/cards/${encodeURIComponent(id)}/issues`, body),
    resolveIssue: (id: string, body: Record<string, unknown>) => post(`/api/kanban/issues/${encodeURIComponent(id)}/resolve`, body),
    addChecklistItem: (id: string, body: Record<string, unknown>) => post(`/api/kanban/cards/${encodeURIComponent(id)}/checklist`, body),
    updateChecklistItem: (id: string, body: Record<string, unknown>) => patch(`/api/kanban/checklist/${encodeURIComponent(id)}`, body),

    // A card's attachment BYTES: the upload, the fetch and the removal.
    //
    // The upload is multipart on the field `file` — the route is multer's, so it cannot go through
    // `post` (which JSON-encodes a body) and the browser has to set its own boundary.
    //
    // The fetch answers raw bytes behind the bearer token. There is no URL an `<img src>` could use
    // here: the token cannot travel in one, so a caller reads the blob and mints its own object
    // URL, exactly as chat's images do. It has no deadline, for `assets.file`'s reason — an eight
    // megabyte file over a slow link would otherwise be aborted mid-body and read as a broken file.
    //
    // The removal answers `{ ok: true }`, or the 404 of an attachment that is not on the card.
    uploadAttachment: (cardId: string, file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      return authenticatedFetch(`/api/kanban/cards/${encodeURIComponent(cardId)}/attachments`, {
        method: 'POST',
        headers: {}, // Let the browser set the multipart boundary.
        body: formData,
      });
    },
    attachmentBlob: (cardId: string, attachmentId: string, options: ApiRequestOptions = {}) =>
      get(`/api/kanban/cards/${encodeURIComponent(cardId)}/attachments/${encodeURIComponent(attachmentId)}`, {
        timeoutMs: NO_REQUEST_TIMEOUT,
        ...options,
      }),
    removeAttachment: (cardId: string, attachmentId: string) =>
      del(`/api/kanban/cards/${encodeURIComponent(cardId)}/attachments/${encodeURIComponent(attachmentId)}`),

    events: (query: string) => get(`/api/kanban/events${query}`),
  },

  // The application registry (docs/MANUAL.md (applications)): the rows the switcher's drawer lists, each a
  // `{host}`-templated url this reader resolves against their own hostname. `list` is read on
  // mount and on every drawer open rather than polled, because the
  // registry changes when the operator or a builder edits the file, and a row that appears a
  // minute after the edit is a row nobody is waiting for. The shapes are `@/shared/app-types`.
  apps: {
    list: () => get('/api/apps'),
    add: (body: { id?: string; name: string; url: string; description?: string; project?: string }) =>
      post('/api/apps', body),
    // Sets or clears a row's description and/or project. Only the keys given are sent, and the server
    // leaves an absent key's field alone: `{ project: '' }` unlinks, `{ description }` alone never
    // touches the project. Named `fields` because `patch` is this module's own request helper.
    update: (id: string, fields: { description?: string; project?: string }) =>
      patch(`/api/apps/${encodeURIComponent(id)}`, fields),
    move: (id: string, direction: 'up' | 'down') => post(`/api/apps/${encodeURIComponent(id)}/move`, { direction }),
    addDivider: (title: string) => post('/api/apps/dividers', { title }),
    renameDivider: (id: string, title: string) => patch(`/api/apps/dividers/${encodeURIComponent(id)}`, { title }),
    removeDivider: (id: string) => del(`/api/apps/dividers/${encodeURIComponent(id)}`),
    remove: (id: string) => del(`/api/apps/${encodeURIComponent(id)}`),
  },

  // The launcher souls a session started by hand with `plan-runner soul`, read off the launcher's own
  // state root. One plain read, for the seed the `soul_launch_state` frame cannot cover: the frame
  // is sent only on a CHANGE, so a page mounting while nothing moves has nothing to paint. `cpuRelease` is the
  // Override of ONE launch the runner is holding back because the box's CPU is full: it starts that agent now and
  // leaves the check on. It answers in the dispatcher verbs' own body (`stdout`), so `useVerbSend` relays it.
  dispatchSouls: {
    launches: () => get('/api/dispatch-souls/launches'),
    cpuRelease: (launchId: string) => post(`/api/dispatch-souls/launches/${encodeURIComponent(launchId)}/cpu-release`, {}),
  },

  // The estate map: every tracked file in the four crawled repos, with every index the crawler
  // assigned. Fetched once by the universe tab's `useUniverseMap`, and refetched only when a
  // `universe_map` frame carries a `mapId` the page does not already hold — the map is 1.4 MB, so
  // it is the one thing here that must never be polled. `get` hands back the raw Response, and the
  // hook parses the body, because nothing about the map belongs to this module's shape.
  universe: {
    map: () => get('/api/universe/map'),
  },

  // The cron registry the Schedules tab draws: every job the last sync wrote, and the one control
  // that makes the server re-read the box. `list` is a plain read of the tables — it never scans
  // anything — and `sync` runs a sync and answers with its report, whether that run succeeded or
  // not. The panel's hook POSTs the sync and then re-reads through `list`, which is why the two
  // paths are one entry here rather than a method on the panel.
  schedules: {
    list: () => get('/api/schedules'),
    sync: () => post('/api/schedules/sync'),
  },

  // The Rules place: the three written shelves, the store's rule rows, the hook manifest and which rule each
  // hook enforces. A written DELETE answers the shelf as
  // it now stands (409 RULE_CHANGED when the shelf moved under it); a retire answers 404 for a row that is no longer a rule.
  rules: {
    written: () => get('/api/rules/written'),
    removeWritten: (source: RuleSourceId, id: string) =>
      del('/api/rules/written/' + encodeURIComponent(source) + '/' + encodeURIComponent(id)),
    docstore: () => get('/api/rules/docstore'),
    docstoreRow: (token: string) => get('/api/rules/docstore/' + encodeURIComponent(token)),
    retire: (token: string) => del('/api/rules/docstore/' + encodeURIComponent(token)),
    hooks: () => get('/api/rules/hooks'),
    links: () => get('/api/rules/links'),
  },

  // The transcript of ONE subagent — an `Agent`-tool row addressed by the tool call that spawned it,
  // or a launcher soul addressed by its launch id — read on demand for the Subagents widget's
  // transcript view. Both methods resolve to a BARE `SubagentTranscriptResult`, so no hook and no
  // component knows that one route wraps its answer in the `{ success, data }` envelope and the
  // other answers raw. `get` hands back the raw Response (it is `authenticatedFetch`), so the body
  // is read and unwrapped here; a transcript that is not on disk yet is a `found: false` RESULT,
  // never a failed request.
  subagentTranscripts: {
    agent: async (sessionId: string, toolUseId: string): Promise<SubagentTranscriptResult> => {
      const path = `/api/providers/sessions/${encodeURIComponent(sessionId)}/subagents/${encodeURIComponent(toolUseId)}/transcript`;
      const body = await readApiJson<{ data: SubagentTranscriptResult }>(await get(path));
      return body.data;
    },
    soul: async (launchId: string): Promise<SubagentTranscriptResult> => readApiJson<SubagentTranscriptResult>(
      await get(`/api/dispatch-souls/launches/${encodeURIComponent(launchId)}/transcript`),
    ),
  },

  // The installed Claude CLI and the version each LIVE run is on (docs/MANUAL.md (cli-version)). It
  // answers 200 even when no version could be read — an unreadable binary is a fact in words,
  // so the caller reads the body's `installed`/`reason` rather than the status.
  cliVersion: () => get('/api/cli-version'),

  // The app's newest release, read by the server from GitHub once per host (server/modules/app-release).
  // A 503 means the server has not read it yet; the app_release_state frame brings it when it lands.
  appRelease: () => get('/api/app-release'),

  // The money left on this host's DeepSeek account (docs/MANUAL.md (deepseek-balance)). A different account
  // from the Claude accounts the door holds, and a different origin: the server reads it from the
  // vendor with the key it holds, so the key never reaches this side. Answers 200 always, for the
  // same reason `accounts.usage` does — no reading is a reading in words, never an error wall.
  deepseek: {
    balance: () => get('/api/deepseek/balance'),

    // What this host has spent on DeepSeek and who spent it, one window at a time
    // (docs/MANUAL.md (deepseek-balance)). The server answers by running the ledger reader as a command, so
    // the whole payload is one object and the tab reads it whole — every figure it draws is already
    // in the body, and no number is derived on this side. `feed` is the newest-first tail length.
    usage: (range: DeepseekRange, feed: number) => get(`/api/deepseek/usage?range=${range}&feed=${feed}`),
  },

  // Lean context: what the composer's chip draws for one provider and model (and, once the chat has an id, its freed figure) —
  // `{ available, why, running, freedTokens, keys }` (server/shared/lean-context-types.ts `LeanReading`). The server asks the local
  // service; nothing here polls, the chat hook asks on a chat, model or turn-end event.
  leanContext: {
    reading: ({ provider, model, sessionId }: { provider: string; model: string; sessionId?: string | null }) =>
      get(`/api/lean-context/reading${query({ provider, model, sessionId })}`),
  },
};

// ---------------------------

//----------------- ATTACHMENT UPLOAD ------------

/**
 * Uploads the files a composer holds to the global upload store (`api.assets.uploadFiles`) and answers their stored
 * descriptors, one per file in order. Throws the server's own sentence (a `ServerSentenceError`) when the upload is refused, a plain
 * Error when the refusal carried none, and "File upload returned an incomplete result" when the answer is not a list with exactly one
 * descriptor per file. Used by the chat
 * module's `useChatComposerState`, which sends the descriptors with the message, and by the companion's provider once
 * her typed send carries files.
 */
export async function uploadAttachmentFiles(files: File[]): Promise<unknown[]> {
  if (files.length === 0) {
    return [];
  }

  const formData = new FormData();
  files.forEach((file) => {
    formData.append('files', file);
  });

  const response = await api.assets.uploadFiles(formData);

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    if (body?.error) throw new ServerSentenceError(body.error);
    throw new Error('Failed to upload files');
  }

  const result = await response.json();
  if (!Array.isArray(result.attachments) || result.attachments.length !== files.length) {
    throw new Error('File upload returned an incomplete result');
  }
  return result.attachments;
}

// ---------------------------

//----------------- VOICE TRANSCRIPTION AND SPEECH ------------

/**
 * Serializes what decides the synthesized audio on the client's side, so callers can detect a change and drop cached audio:
 * the provider, and for 'openai' the browser's own OpenAI-compatible configuration. On 'gemini' the browser's configuration is
 * never reached, so editing it changes nothing; the account's Gemini speech model and voice live on the server and are not part
 * of it (a message read before changing them replays its old audio until the page reloads).
 */
export function voiceConfigSignature(provider: VoiceProvider): string {
  return JSON.stringify({ provider, config: provider === 'gemini' ? null : readVoiceConfig() });
}

/**
 * Transcribes recorded audio. It always goes through the CloudCLI voice route, whatever the account's read-aloud provider says: the
 * server hears the clip on the account's home server first and on Gemini only when the home server cannot, and answers the cleaned
 * `{ text }` (with a `notice` line when Gemini stood in). The browser's own endpoint is never reached and none of its `x-voice-*`
 * headers ride along: the home server and its key are the account's, kept on the server. Used by the chat composer's mic (`useVoiceInput`).
 */
export function transcribeVoice(blob: Blob, filename: string): Promise<Response> {
  const body = new FormData();
  body.append('audio', blob, filename);
  return api.voice.transcribe(body);
}

/**
 * Synthesizes speech for the given text. With the 'gemini' provider it always goes through the CloudCLI voice proxy, which
 * speaks it on the server's Gemini key in the account's speech model and voice, the text respelled there, and answers one
 * `audio/wav`: the browser's own endpoint is never reached and none of its `x-voice-*` headers ride along. With 'openai' it
 * uses the user's configured OpenAI-compatible endpoint when one is set (the text respelled first by the server's engine:
 * `synthesizeOnOwnEndpoint`, `src/shared/voiceDirect.ts`) and otherwise the proxy, which respells it itself. Callers pass the
 * account's provider from the chat module's `currentVoiceProvider`; used by the chat's read-aloud player (`voicePlayer`).
 */
export function synthesizeVoice(text: string, signal: AbortSignal, provider: VoiceProvider): Promise<Response> {
  if (provider === 'gemini') {
    return api.voice.tts(text, { signal });
  }

  const config = readVoiceConfig();

  if (config.baseUrl.trim()) {
    return synthesizeOnOwnEndpoint(text, config, signal, api.voice);
  }

  return api.voice.tts(text, { headers: voiceConfigHeaders(), signal });
}
