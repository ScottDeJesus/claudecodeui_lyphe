import { randomUUID } from 'node:crypto';

import type { WebSocket } from 'ws';

import { projectsDb, sessionUserStateDb, sessionsDb } from '@/modules/database/index.js';
// Presence is recorded here and read by the notification channels, so a push is
// never sent about the session the user is looking at right now.
import { clearPresence, markPresence } from '@/modules/notifications/index.js';
import type { providerModelsService, sessionHostLivenessSnapshot, sessionsService } from '@/modules/providers/index.js';
import { restartHold } from '@/modules/restart-hold/index.js';
import { chatRunRegistry } from '@/modules/websocket/services/chat-run-registry.service.js';
import { abortChatRun, answerChatPermission, steerChatTurn } from '@/modules/websocket/services/chat-run-verbs.service.js';
import {
  echoUserMessageOnRun,
  markSocketShowing,
  markSocketSubscribed,
} from '@/modules/websocket/services/chat-session-audience.service.js';
import { laneWatch } from '@/modules/websocket/services/lane-watch.service.js';
import { broadcastSessionUpserted } from '@/modules/websocket/services/session-upsert-broadcast.service.js';
import {
  connectedClients,
  registerSocketUser,
  WS_OPEN_STATE,
} from '@/modules/websocket/services/websocket-state.service.js';
import {
  filterAttachmentsToUploadStore,
  isImageAttachmentDescriptor,
  normalizeAttachmentDescriptors,
} from '@/shared/image-attachments.js';
import type { ChatAttachmentDescriptor } from '@/shared/image-attachments.js';
import type {
  AnyRecord,
  AuthenticatedWebSocketRequest,
  ChatProcessActivity,
  LLMProvider,
  ProviderPermissionDecision,
  ProviderRuntimeWriter,
} from '@/shared/types.js';
import { parseIncomingJsonObject } from '@/shared/utils.js';

/** Application boundary for dispatching provider runs and approvals. */
export type ProviderRuntimeGateway = {
  hasRuntime(provider: string): boolean;
  run(
    provider: LLMProvider,
    command: string,
    options: AnyRecord,
    writer: ProviderRuntimeWriter,
  ): Promise<unknown>;
  abort(provider: LLMProvider, sessionId: string): Promise<boolean>;
  /**
   * Folds `content` into the turn the session is running now; `'not_running'` when it has none to fold into. Consumed by
   * `steerChatRun` (the companion's send, which passes no `options`) and `steerChatTurn` (the composer's Steer, whose
   * `options` carry the `messageId` and the verified `images` and `files`).
   */
  steer(provider: LLMProvider, sessionId: string, content: string, options?: AnyRecord): Promise<'folded' | 'not_running'>;
  /** What the session's process is doing right now (`not live` when it has none). Consumed by `abortChatRun`, to reach a turn no run is registered for. */
  activity(provider: LLMProvider, sessionId: string): ChatProcessActivity;
  resolveToolApproval(requestId: string, payload: ProviderPermissionDecision): void;
  getPendingApprovalsForSession(sessionId: string): unknown[];
};

/** Consumed by `chat-run-verbs.service.ts`, whose verbs take the same dependencies as the handlers they were moved out of. */
export type ChatWebSocketDependencies = {
  /** Central dispatcher for every provider SDK/CLI runtime. */
  runtime: ProviderRuntimeGateway;
};

/**
 * What a LIVE socket needs beyond what a run needs (a detached turn is handed `ChatWebSocketDependencies`
 * alone): `whenHostsReadopted` settles once this process holds the keepalive session hosts, or a bound has
 * passed — the same hold the running-sessions read waits behind. The host-liveness snapshot waits for it: a
 * handover boot serves before its takeover, and a snapshot taken then would name no host while tmux holds them all.
 */
/**
 * The providers' doors a turn and a socket reach, handed in by the server entrypoint rather than imported: an import of the
 * providers barrel here closed a runtime import loop (providers -> websocket -> providers), so whichever side loaded first ran
 * the other's top-level code before its own exports existed.
 */
export type SessionChoiceRecorder = Pick<typeof providerModelsService, 'setSessionModel' | 'setSessionEffort' | 'setSessionPermissionMode' | 'setSessionLean'>;
/** The two Lean context options a `chat.send` or `chat.edit-send` may carry in `options`; a send with no boolean `lean` records neither. */
type LeanSendOptions = { lean?: boolean; leanDropThinking?: boolean };
type ChatEditDoors = Pick<typeof sessionsService, 'resolveEditAnchor' | 'providerRewindsForEdit' | 'rewindSessionForEdit'>;

/** What a turn needs beyond the runtime: where it records the model, effort, permission mode and Lean flag it runs with. */
export type DetachedTurnDependencies = ChatWebSocketDependencies & {
  models: SessionChoiceRecorder;
};

type ChatConnectionDependencies = DetachedTurnDependencies & {
  whenHostsReadopted: () => Promise<void>;
  /** The edit-send's rewind doors (`handleChatEditSend`). */
  sessions: ChatEditDoors;
  /** Which chats have a live session host, built at the moment it is sent. */
  hostLivenessSnapshot: typeof sessionHostLivenessSnapshot;
};

/**
 * Extracts the authenticated request user id in the formats currently produced
 * by platform and OSS auth code paths.
 */
function readRequestUserId(
  request: AuthenticatedWebSocketRequest | undefined
): string | number | null {
  const user = request?.user;
  if (!user) {
    return null;
  }

  if (typeof user.id === 'string' || typeof user.id === 'number') {
    return user.id;
  }

  if (typeof user.userId === 'string' || typeof user.userId === 'number') {
    return user.userId;
  }

  return null;
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WS_OPEN_STATE) {
    ws.send(JSON.stringify(payload));
  }
}

/**
 * Reports a protocol-level failure to the requesting client.
 *
 * Protocol errors deliberately use their own `kind` (instead of the provider
 * `error` message kind) so the frontend can distinguish "your request was
 * invalid" from "the model run produced an error" without inspecting text.
 */
function sendProtocolError(
  ws: WebSocket,
  code: string,
  error: string,
  sessionId?: string,
  /** Fields the client matches the error to its request by (a steer's `messageId`); they never replace the standard ones. */
  extra: AnyRecord = {},
): void {
  sendJson(ws, {
    ...extra,
    kind: 'protocol_error',
    code,
    error,
    sessionId: sessionId ?? null,
    timestamp: new Date().toISOString(),
  });
}

function readRequiredSessionId(data: AnyRecord): string | null {
  const sessionId = typeof data.sessionId === 'string' ? data.sessionId.trim() : '';
  return sessionId.length > 0 ? sessionId : null;
}

/**
 * Handles `chat.send`: resolves the session row (provider, project path, and
 * provider-native id all come from the database — never from the client),
 * registers the run, and dispatches to the provider runtime.
 */
async function handleChatSend(
  ws: WebSocket,
  userId: string | number | null,
  data: AnyRecord,
  dependencies: DetachedTurnDependencies
): Promise<void> {
  const resolved = resolveSendTarget(ws, data, dependencies, 'chat.send');
  if (!resolved) {
    return;
  }

  await dispatchRun(ws, userId, resolved.sessionId, resolved.session, data, dependencies);
}

type ResolvedSendTarget = {
  sessionId: string;
  session: NonNullable<ReturnType<typeof sessionsDb.getSessionById>>;
  provider: LLMProvider;
};

/**
 * Shared front half of `chat.send`, `chat.edit-send` and `chat.steer`: the session row and
 * provider come from the database, never from the client. `errorExtra` rides on every refusal,
 * so a frame the page matches to a message of its own (a steer's `messageId`) is answered under
 * that id whichever check refuses it.
 */
function resolveSendTarget(
  ws: WebSocket,
  data: AnyRecord,
  dependencies: ChatWebSocketDependencies,
  frameName: string,
  errorExtra: AnyRecord = {},
): ResolvedSendTarget | null {
  const sessionId = readRequiredSessionId(data);
  if (!sessionId) {
    sendProtocolError(ws, 'SESSION_ID_REQUIRED', `${frameName} requires a sessionId.`, undefined, errorExtra);
    return null;
  }

  const session = sessionsDb.getSessionById(sessionId);
  if (!session) {
    sendProtocolError(
      ws,
      'SESSION_NOT_FOUND',
      `Session "${sessionId}" was not found. Create it via POST /api/providers/sessions first.`,
      sessionId,
      errorExtra,
    );
    return null;
  }

  const provider = session.provider as LLMProvider;
  if (!dependencies.runtime.hasRuntime(provider)) {
    sendProtocolError(ws, 'UNSUPPORTED_PROVIDER', `Provider "${provider}" is not available.`, sessionId, errorExtra);
    return null;
  }

  return { sessionId, session, provider };
}

/**
 * The attachments a send names, from any of the option keys clients use, narrowed to files in the
 * upload store (only direct children of it may reach a provider or its file tools) and with
 * duplicates dropped. Shared by `chat.send` and `chat.steer`, so the two cannot disagree about
 * what an attachment is.
 */
function readVerifiedAttachments(clientOptions: AnyRecord): ChatAttachmentDescriptor[] {
  const attachmentCandidates = [
    ...normalizeAttachmentDescriptors(clientOptions.images),
    ...normalizeAttachmentDescriptors(clientOptions.files),
    ...normalizeAttachmentDescriptors(clientOptions.attachments),
  ];
  const verifiedAttachments = filterAttachmentsToUploadStore(attachmentCandidates);
  return verifiedAttachments.filter(
    (descriptor, index, all) => all.findIndex((candidate) => candidate.path === descriptor.path) === index,
  );
}

/**
 * Registers the run and hands the turn to the provider runtime.
 *
 * `extraRuntimeOptions` is how an edited message asks the provider to resume
 * partway instead of continuing from the tip; a normal send passes nothing.
 */
async function dispatchRun(
  ws: WebSocket | null,
  userId: string | number | null,
  sessionId: string,
  session: NonNullable<ReturnType<typeof sessionsDb.getSessionById>>,
  data: AnyRecord,
  dependencies: DetachedTurnDependencies,
  extraRuntimeOptions: AnyRecord = {},
  beforeRun?: (run: NonNullable<ReturnType<typeof chatRunRegistry.startRun>>) => void | Promise<void>,
): Promise<{ started: boolean; error: string | null }> {
  const provider = session.provider as LLMProvider;

  const run = chatRunRegistry.startRun({
    appSessionId: sessionId,
    provider,
    providerSessionId: session.provider_session_id,
    connection: ws,
    userId,
  });

  if (!run) {
    if (ws) {
      sendProtocolError(
        ws,
        'RUN_IN_PROGRESS',
        `Session "${sessionId}" already has a run in progress.`,
        sessionId
      );
    }
    return { started: false, error: 'A run is already in progress for this session.' };
  }

  const clientOptions = (data.options ?? {}) as AnyRecord;
  const command = typeof data.content === 'string' ? data.content : '';

  // Record what this turn runs with so reopening the session later restores the
  // same model and reasoning effort, and so the resume path has a
  // session-scoped model answer to use.
  if (typeof clientOptions.model === 'string' && clientOptions.model.trim()) {
    dependencies.models.setSessionModel(provider, sessionId, clientOptions.model);
  }
  if (typeof clientOptions.effort === 'string' && clientOptions.effort.trim()) {
    dependencies.models.setSessionEffort(provider, sessionId, clientOptions.effort);
  }
  // The permission mode rides beside them: a send the companion relays reads the chat's recorded
  // mode instead of launching in `default`, which on a live process would flip a bypass chat.
  if (typeof clientOptions.permissionMode === 'string' && clientOptions.permissionMode.trim()) {
    dependencies.models.setSessionPermissionMode(provider, sessionId, clientOptions.permissionMode);
  }
  // Lean context's two words ride beside them. A send that carries no boolean `lean` leaves the row as it is.
  const leanOptions: LeanSendOptions = clientOptions;
  if (typeof leanOptions.lean === 'boolean') {
    dependencies.models.setSessionLean(provider, sessionId, leanOptions.lean, leanOptions.leanDropThinking === true);
  }

  const uniqueAttachments = readVerifiedAttachments(clientOptions);

  // The provider runtimes receive the stable app session id. When their
  // CLI/SDK needs the provider-native id for resume, they resolve it from the
  // session row themselves (sessionsService.resolveProviderSessionId).
  // Brand-new sessions have no provider id yet, so the runtime starts fresh
  // and announces one, which the gateway writer captures and maps back to the
  // app session id.
  const runtimeOptions: AnyRecord = {
    ...clientOptions,
    ...extraRuntimeOptions,
    // Attachments are re-validated server-side: only direct children of the
    // global upload store may reach provider runtimes or their file tools.
    attachments: uniqueAttachments,
    images: uniqueAttachments.filter(isImageAttachmentDescriptor),
    files: uniqueAttachments.filter((descriptor) => !isImageAttachmentDescriptor(descriptor)),
    sessionId,
    cwd: clientOptions.cwd ?? session.project_path ?? undefined,
    projectPath: session.project_path ?? clientOptions.projectPath,
    // Set by a server caller (`runDetachedChatTurn`) or by nobody: a page's own `messageUuid` never reaches the runtime.
    messageUuid: typeof extraRuntimeOptions.messageUuid === 'string' ? extraRuntimeOptions.messageUuid : undefined,
    // Where the project's sessions run. Only the Claude runtime reads it (only Claude has a session
    // host), and it is the server's answer, never the client's: set after the client's options.
    node: session.project_path ? projectsDb.nodeForPath(session.project_path) : null,
  };

  let failure: string | null = null;
  try {
    // Runs only now that the session is reserved, because an edit rewinds the
    // conversation here and a rewind for a run that was never admitted cannot
    // be taken back. Inside the try so a rewind that throws still releases the
    // run instead of leaving the session processing forever.
    await beforeRun?.(run);
    // A run nobody asked for from a browser (no socket) reaches the tabs that already have its session open: after the
    // hook, so what the hook wrote is replayed to them, and before the provider, so they hear every event of it live.
    if (!ws) {
      chatRunRegistry.joinOpenTabs(run);
    }
    await dependencies.runtime.run(provider, command, runtimeOptions, run.writer);
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error);
    console.error(`[Chat] Provider runtime "${provider}" failed`, { sessionId, error: failure });
  } finally {
    // Safety net: a runtime that crashed (or resolved) without emitting its
    // terminal `complete` would otherwise leave the session stuck in
    // "processing" forever on every connected client. Scoped to THIS run —
    // a queued message can start the session's next run before this promise
    // settles, and the session-keyed completeRun would kill that new run.
    chatRunRegistry.completeRunIfCurrent(run, { exitCode: 1 });
  }

  return { started: true, error: failure };
}

/**
 * Handles `chat.edit-send`: replaces an already-sent message and everything
 * after it with a new turn.
 *
 * Nothing is deleted. The provider resumes the conversation partway and
 * appends the replacement, so the abandoned attempt stays in the transcript
 * file and is simply no longer part of the live conversation — the same shape
 * Claude Code's rewind and Codex's fork-with-cut-point produce.
 */
async function handleChatEditSend(
  ws: WebSocket,
  userId: string | number | null,
  data: AnyRecord,
  dependencies: ChatConnectionDependencies
): Promise<void> {
  const resolved = resolveSendTarget(ws, data, dependencies, 'chat.edit-send');
  if (!resolved) {
    return;
  }

  const { sessionId, session, provider } = resolved;
  const anchorId = typeof data.anchorId === 'string' ? data.anchorId.trim() : '';
  if (!anchorId) {
    sendProtocolError(ws, 'ANCHOR_REQUIRED', 'chat.edit-send requires the anchorId of the message being replaced.', sessionId);
    return;
  }

  let resumeThroughId: string | null;
  try {
    const anchor = await dependencies.sessions.resolveEditAnchor(sessionId, anchorId);
    if (!anchor) {
      sendProtocolError(
        ws,
        'EDIT_NOT_SUPPORTED',
        `Provider "${provider}" cannot replace an already-sent message.`,
        sessionId
      );
      return;
    }
    if (!anchor.found) {
      sendProtocolError(ws, 'ANCHOR_NOT_FOUND', 'That message is no longer in the transcript.', sessionId);
      return;
    }
    resumeThroughId = anchor.resumeThroughId;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    sendProtocolError(ws, 'ANCHOR_LOOKUP_FAILED', `Could not read the transcript: ${message}`, sessionId);
    return;
  }

  // Providers split here on what their runtime can do. Claude resumes its
  // transcript partway, so the anchor rides along as a run option. Codex
  // cannot — a thread only grows — so the conversation is rewound on disk and
  // the run that follows is an ordinary resume of whatever the session then
  // points at. Which of the two applies is decided here; the rewind itself
  // waits until the run has actually been admitted.
  const rewinds = dependencies.sessions.providerRewindsForEdit(sessionId);

  await dispatchRun(
    ws,
    userId,
    sessionId,
    session,
    data,
    dependencies,
    // `null` is meaningful: the edited turn was the first prompt, so the
    // conversation starts over instead of resuming.
    rewinds
      ? {}
      : { resumeAnchorId: resumeThroughId ?? undefined, resumeFromScratch: resumeThroughId === null },
    async (run) => {
      // Emitted through the run's writer so it is sequenced and replayed like
      // any other event — a second tab watching this session has to truncate
      // too.
      //
      // Before the rewind, not after it. A rewind that has to branch spawns a
      // process and waits on a JSON-RPC round trip, and holding the frame
      // until that came back left the message the user had just edited away
      // sitting on screen for about a second — the very flicker this feature
      // exists to avoid. Announcing first is safe because a rewind that fails
      // still ends the run, and the terminal `complete` makes every client
      // re-read the transcript, which puts back anything that turned out not
      // to have been replaced after all.
      run.writer.send({
        kind: 'history_truncated',
        provider,
        sessionId,
        anchorId,
      });

      if (rewinds) {
        try {
          await dependencies.sessions.rewindSessionForEdit(sessionId, resumeThroughId);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          sendProtocolError(ws, 'EDIT_REWIND_FAILED', `Could not rewind the conversation: ${message}`, sessionId);
          // Ends the run before the provider is asked to continue a
          // conversation that was not rewound after all.
          throw error;
        }
      }
    },
  );
}

// The id a steered message is tracked by becomes its transcript uuid, so it has to be one.
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Handles `chat.steer`: delivers a message into the session's running turn instead of starting a
 * new one. The model reads it at its next tool-call boundary and carries on; the provider echoes
 * it on the run's stream at that moment, which is how every attached tab learns it was read. The
 * sender gets `chat_steer_accepted` once the provider has taken it.
 *
 * Refused with `STEER_UNAVAILABLE` (naming the `messageId`) when no turn can take it: the run has
 * ended, its turn has already been reported complete, or the provider cannot write into a running
 * turn. The client then sends the message the ordinary way, so nothing typed is lost to the race.
 *
 * EVERY refusal names the `messageId`, whatever refuses it (a missing session, an empty message, a
 * throw): the page keeps a card for the message until one of the answers settles it, and a refusal
 * with no id would leave that card waiting on a message the server has already turned away.
 */
async function handleChatSteer(
  ws: WebSocket,
  data: AnyRecord,
  dependencies: ChatWebSocketDependencies
): Promise<void> {
  const requestedId = typeof data.messageId === 'string' ? data.messageId.trim() : '';
  const messageId = UUID_PATTERN.test(requestedId) ? requestedId : randomUUID();
  const resolved = resolveSendTarget(ws, data, dependencies, 'chat.steer', { messageId });
  if (!resolved) {
    return;
  }

  const { sessionId } = resolved;
  try {
    const content = typeof data.content === 'string' ? data.content : '';
    const attachments = readVerifiedAttachments((data.options ?? {}) as AnyRecord);

    if (!content.trim() && attachments.length === 0) {
      sendProtocolError(ws, 'MESSAGE_REQUIRED', 'chat.steer requires a message.', sessionId, { messageId });
      return;
    }

    const outcome = await steerChatTurn(sessionId, {
      content,
      messageId,
      images: attachments.filter(isImageAttachmentDescriptor),
      files: attachments.filter((descriptor) => !isImageAttachmentDescriptor(descriptor)),
    }, dependencies);

    if (outcome === 'not_running') {
      sendProtocolError(
        ws,
        'STEER_UNAVAILABLE',
        `Session "${sessionId}" has no running turn to send the message into.`,
        sessionId,
        { messageId },
      );
      return;
    }

    // Tells the sender the message is on its way into the turn. From here it is the run's: the echo
    // when Claude reads it, or the run ending without it.
    sendJson(ws, {
      kind: 'chat_steer_accepted',
      sessionId,
      messageId,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    // Left to the connection's own catch this would be an `INTERNAL_ERROR` that cannot name the message.
    const message = error instanceof Error ? error.message : String(error);
    console.error('[Chat] chat.steer failed', { sessionId, messageId, error: message });
    sendProtocolError(ws, 'INTERNAL_ERROR', message, sessionId, { messageId });
  }
}

/**
 * Handles `chat.abort`: cancels the run for one app session and emits the
 * terminal `complete` on its behalf (runtimes skip their own complete for
 * aborted runs, and the registry drops any duplicate).
 */
async function handleChatAbort(
  ws: WebSocket,
  data: AnyRecord,
  dependencies: ChatWebSocketDependencies
): Promise<void> {
  const sessionId = readRequiredSessionId(data);
  if (!sessionId) {
    sendProtocolError(ws, 'SESSION_ID_REQUIRED', 'chat.abort requires a sessionId.');
    return;
  }

  if ((await abortChatRun(sessionId, dependencies)) === 'not_running') {
    sendProtocolError(ws, 'NO_ACTIVE_RUN', `Session "${sessionId}" has no active run.`, sessionId);
  }
}

/**
 * Handles `chat.subscribe`: for each requested session, records it as open on
 * this socket (so a run that starts later joins this socket too), reports
 * whether a run is processing, re-attaches the live stream to this socket,
 * replays missed events (seq > lastSeq), and includes pending permission
 * requests.
 *
 * This single message replaces the old `check-session-status`,
 * `get-pending-permissions`, and Claude-only writer reconnect flows.
 */
function handleChatSubscribe(
  ws: WebSocket,
  data: AnyRecord,
  dependencies: ChatWebSocketDependencies
): void {
  const targets = Array.isArray(data.sessions) ? data.sessions : [];

  for (const target of targets) {
    if (!target || typeof target !== 'object') {
      continue;
    }

    const sessionId = typeof (target as AnyRecord).sessionId === 'string'
      ? ((target as AnyRecord).sessionId as string).trim()
      : '';
    if (!sessionId) {
      continue;
    }

    // Open on this socket from now, idle or not: a run that starts later with no socket (a scheduled message, a queued
    // follow-up) joins this socket at its first event (`dispatchRun`), which is what a tab idle on the session needs to show it live.
    markSocketSubscribed(ws, sessionId);

    const lastSeqRaw = (target as AnyRecord).lastSeq;
    let lastSeq = typeof lastSeqRaw === 'number' && Number.isFinite(lastSeqRaw)
      ? Math.max(0, Math.floor(lastSeqRaw))
      : 0;

    const run = chatRunRegistry.getRun(sessionId);
    if (run && lastSeq > run.lastSeq) lastSeq = 0; // D-5: a cursor ABOVE this run's seq is a previous run's — replay all. One-sided on purpose: a stale cursor below it is left to the REST refetch.
    const isProcessing = chatRunRegistry.isProcessing(sessionId);

    // Future live events for this run should land on the socket that asked —
    // this is what makes mid-stream page refreshes work for all providers.
    if (isProcessing) {
      chatRunRegistry.attachConnection(sessionId, ws);
    }

    // Pending approvals are tracked under the app session id inside the
    // Claude runtime, so they can be looked up directly.
    const pendingPermissions = dependencies.runtime.getPendingApprovalsForSession(sessionId);

    sendJson(ws, {
      kind: 'chat_subscribed',
      sessionId,
      isProcessing,
      lastSeq: run?.lastSeq ?? 0,
      pendingPermissions,
      timestamp: new Date().toISOString(),
    });

    // Replay only for RUNNING runs, strictly after the ack. Completed runs
    // are fully persisted to the provider transcript and served over REST —
    // replaying them (e.g. after a page reload where the client's lastSeq is
    // 0) would duplicate messages the history fetch already returned.
    if (isProcessing) {
      for (const event of chatRunRegistry.replayEvents(sessionId, lastSeq)) {
        sendJson(ws, event);
      }
    }
  }
}

/**
 * Handles `chat.permission-response`: forwards a tool-approval decision to the
 * pending approval resolver (Claude is the only provider with interactive
 * approvals today, but the message is intentionally provider-neutral).
 */
function handlePermissionResponse(data: AnyRecord, dependencies: ChatWebSocketDependencies): void {
  if (typeof data.requestId !== 'string' || data.requestId.length === 0) {
    return;
  }

  answerChatPermission(data.requestId, {
    allow: Boolean(data.allow),
    updatedInput: data.updatedInput,
    message: typeof data.message === 'string' ? data.message : undefined,
    rememberEntry: data.rememberEntry,
  }, dependencies);
}

/**
 * Handles `chat.presence`: records which session this socket is showing, whether its tab is in the
 * foreground and, from a station page, what its stage holds.
 *
 * The notification channels read it to stay quiet about a session the user is
 * already watching, and the companion reads it to tell Kaylee what is on his
 * screen. Presence is keyed by the connection, never by the user — a
 * laptop and a phone on the same account are two records, and one of them
 * switching sessions must not speak for the other. Leaving a session is this
 * same frame with `sessionId: null`; there is no `chat.unsubscribe`.
 *
 * `clientId` (a string of 1 to 200 characters) names the page, so the one that holds her floor can
 * be found; `focused` says the page's window has the keyboard; `view` is the station's focus, and
 * `markPresence` keeps it only when it is a whole one.
 */
function handleChatPresence(ws: WebSocket, userId: string | number | null, data: AnyRecord): void {
  const sessionId = typeof data.sessionId === 'string' && data.sessionId.length > 0 ? data.sessionId : null;
  const visible = data.visible === true;
  const clientId = typeof data.clientId === 'string' && data.clientId.length >= 1 && data.clientId.length <= 200 ? data.clientId : null;
  const focused = data.focused === true;
  const view = typeof data.view === 'object' && data.view !== null ? data.view : null;

  markPresence(ws, { userId, sessionId, visible, clientId, focused, view });

  // The chat view's own report also says which session this socket now has open, and so which it has left: a station
  // page's report (it carries a `view`) names its stage's chat, and a report with no session says nothing of either.
  if (sessionId !== null && view === null) {
    markSocketShowing(ws, sessionId);
  }

  // A visible report is also the moment the chat came on screen, which is what
  // clears an unread dot left by a run that finished while it was away.
  if (visible && sessionId !== null) {
    markReadIfCompleted(sessionId);
  }
}

/**
 * Marks a session read now that its chat is on screen, and tells every client
 * only when a row actually changed.
 *
 * The guard matters: a visible tab re-reports its presence every 30 s, and an
 * already-read session must not write or broadcast again. Failures are logged
 * and never thrown — a bookkeeping write must not cost the presence record
 * that the same frame just wrote.
 */
function markReadIfCompleted(sessionId: string): void {
  try {
    if (sessionUserStateDb.markReadIfCompleted(sessionId) === false) {
      return;
    }

    void broadcastSessionUpserted(sessionId).catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[Chat] Failed to broadcast session read', { sessionId, error: message });
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[Chat] Failed to mark session read', { sessionId, error: message });
  }
}

/**
 * Handles authenticated chat websocket messages used by the main chat panel.
 *
 * Inbound protocol (client to server):
 * - `chat.send`                { sessionId, content, options? }
 * - `chat.steer`               { sessionId, messageId, content, options? }
 * - `chat.abort`               { sessionId }
 * - `chat.subscribe`           { sessions: [{ sessionId, lastSeq? }] }
 * - `chat.permission-response` { requestId, allow, updatedInput?, message?, rememberEntry? }
 * - `chat.presence`            { sessionId, visible, clientId?, focused?, view? }
 * - `companion.sounding`       { press, voice } — her panel's press is open / her voice is sounding (restart hold)
 *
 * Outbound protocol (server to client): every frame is `kind`-based — either
 * a provider `NormalizedMessage` (with `seq`) or a gateway event
 * (`chat_subscribed`, `chat_steer_accepted`, `session_upserted`,
 * `loading_progress`, `protocol_error`).
 */
/**
 * Runs a turn for a session with no client attached.
 *
 * Used by scheduled messages, which fire from a timer, by the queued follow-up, the companion's send, auto-compaction
 * and keepalive re-adoption: there is no socket to report errors to. The run is registered exactly like an interactive
 * one, so every tab that has the session open is joined to it at its first event (`dispatchRun`), anyone who opens the
 * session while it is going subscribes and replays it from the start, and the session shows as busy everywhere in the
 * meantime.
 *
 * Resolves when the provider run settles. Returns false when the session has
 * gone away or is busy without `interruptActiveRun`, which the caller reports
 * on the schedule.
 */
export async function runDetachedChatTurn(
  input: {
    sessionId: string;
    userId: string | number | null;
    content: string;
    options?: AnyRecord;
    /**
     * Aborts a run already in progress instead of refusing to start. A
     * scheduled message sets this: the user picked the time knowing it might
     * land mid-run, so the timer outranks whatever is running.
     */
    interruptActiveRun?: boolean;
    /**
     * Says `content` is the user's own words and the caller writes no echo of them: they are written onto the run's stream
     * (`echoUserMessageOnRun`) so every open tab shows the message at the run's start. A scheduled message and a queued
     * follow-up set it; the companion writes an echo of its own, a compaction's `/compact` and a re-adoption's empty
     * prompt are no message of his.
     */
    echoUserMessage?: boolean;
    /** Runs after the run is registered, before the provider: re-adoption ends an already-completed turn here. */
    beforeRun?: (run: NonNullable<ReturnType<typeof chatRunRegistry.startRun>>) => void | Promise<void>;
    /**
     * The uuid to stamp on this turn's user message, which the Claude CLI keeps as the transcript row's own: the caller that
     * records the send (the companion's) can then name its row. A runtime option the SERVER sets: a `chat.send` from a page
     * cannot carry one (`dispatchRun` clears it from the client's options).
     */
    messageUuid?: string;
  },
  dependencies: DetachedTurnDependencies,
): Promise<{ started: boolean; error: string | null }> {
  const session = sessionsDb.getSessionById(input.sessionId);
  if (!session) {
    return { started: false, error: 'The session no longer exists.' };
  }

  const provider = session.provider as LLMProvider;
  if (!dependencies.runtime.hasRuntime(provider)) {
    return { started: false, error: `Provider "${provider}" is not available.` };
  }

  const activeRun = chatRunRegistry.getRun(input.sessionId);
  if (activeRun && activeRun.status === 'running') {
    if (!input.interruptActiveRun) {
      return { started: false, error: 'A run was already in progress for this session.' };
    }
    // The same stop as `chat.abort`: cancel the provider run and emit the
    // terminal `complete` on its behalf, so every watching client sees the
    // interrupted run end before this turn's stream begins. The interrupted
    // run's own dispatch settles later through completeRunIfCurrent, which is
    // scoped to that run and cannot touch the one started here.
    await abortChatRun(input.sessionId, dependencies);
  }

  // The echo is written first, so a caller's own hook sees the run with the message already on its stream.
  const beforeRun = input.echoUserMessage && input.content.trim()
    ? async (run: NonNullable<ReturnType<typeof chatRunRegistry.startRun>>) => {
        echoUserMessageOnRun(run.writer, { sessionId: input.sessionId, provider, content: input.content });
        await input.beforeRun?.(run);
      }
    : input.beforeRun;

  return dispatchRun(
    null,
    input.userId,
    input.sessionId,
    session,
    { sessionId: input.sessionId, content: input.content, options: input.options ?? {} },
    dependencies,
    { messageUuid: input.messageUuid }, beforeRun, // the one extra runtime option; the hook is dispatchRun's eighth argument
  );
}

export function handleChatConnection(
  ws: WebSocket,
  request: AuthenticatedWebSocketRequest,
  dependencies: ChatConnectionDependencies
): void {
  console.log('[INFO] Chat WebSocket connected');
  connectedClients.add(ws);
  // The one read of which chats have a live session host. It is HELD until the hosts are re-adopted (a
  // handover boot serves before its takeover) and is built at the moment it is sent, so whatever landed
  // while it waited is in it; the page ignores the pushes that reach it first, and a page that already
  // holds a set keeps it until this replaces it. A socket that closed while it waited is not written to.
  void dependencies.whenHostsReadopted().then(() => sendJson(ws, dependencies.hostLivenessSnapshot()));

  const userId = readRequestUserId(request);
  if (userId !== null) {
    // Which account this socket belongs to, so `sendToUser` reaches only that account's pages.
    registerSocketUser(ws, userId);
  }

  ws.on('message', async (rawMessage) => {
    try {
      const parsed = parseIncomingJsonObject(rawMessage);
      if (!parsed) {
        throw new Error('Invalid websocket payload');
      }

      const data = parsed as AnyRecord;
      const messageType = typeof data.type === 'string' ? data.type : '';

      switch (messageType) {
        case 'chat.edit-send':
          await handleChatEditSend(ws, userId, data, dependencies);
          return;
        case 'chat.send':
          await handleChatSend(ws, userId, data, dependencies);
          return;
        case 'chat.steer':
          await handleChatSteer(ws, data, dependencies);
          return;
        case 'chat.abort':
          await handleChatAbort(ws, data, dependencies);
          return;
        case 'chat.subscribe':
          handleChatSubscribe(ws, data, dependencies);
          return;
        case 'watch.start':
        case 'watch.stop':
          laneWatch.handle(ws, { type: messageType, lane: data.lane, key: data.key });
          return;
        case 'chat.permission-response':
          handlePermissionResponse(data, dependencies);
          return;
        case 'chat.presence':
          handleChatPresence(ws, userId, data);
          return;
        case 'companion.sounding':
          // Her panel says its press is open or her voice is sounding; the dev supervisor holds a restart while either is.
          restartHold.panelSounding(ws, { press: data.press === true, voice: data.voice === true });
          return;
        case 'chat.ping':
          // The browser cannot see protocol-level pings, so it proves a socket alive with this
          // frame before trusting it with a send (`WebSocketContext.tsx`).
          sendJson(ws, { kind: 'pong', timestamp: new Date().toISOString() });
          return;
        default:
          sendProtocolError(ws, 'UNKNOWN_MESSAGE_TYPE', `Unknown message type "${messageType}".`);
          return;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[ERROR] Chat WebSocket error:', message);
      sendProtocolError(ws, 'INTERNAL_ERROR', message);
    }
  });

  ws.on('close', () => {
    console.log('[INFO] Chat client disconnected');
    connectedClients.delete(ws);
    laneWatch.drop(ws);
    clearPresence(ws);
    restartHold.panelGone(ws);
  });
}
