import { sessionUserStateDb, sessionsDb } from '@/modules/database/index.js';
// Whether the finishing chat is on screen decides if its completion is stamped
// as read; presence has one store, and it lives in the notifications module.
import { isSessionOnScreen } from '@/modules/notifications/index.js';
import { joinOpenTabsToRun } from '@/modules/websocket/services/chat-session-audience.service.js';
import { ChatSessionWriter } from '@/modules/websocket/services/chat-session-writer.service.js';
import { broadcastSessionUpserted } from '@/modules/websocket/services/session-upsert-broadcast.service.js';
import type {
  LLMProvider,
  NormalizedMessage,
  RealtimeClientConnection,
} from '@/shared/types.js';

type ChatRunStatus = 'running' | 'completed';

/**
 * One live (or recently finished) provider run for a single app session.
 *
 * State notes — why each mutable field is essential:
 * - `providerSessionId`: the provider-native id captured mid-run. The abort
 *   handler needs it to address the provider runtime, and the DB mapping is
 *   written from it so history/resume work after the run.
 * - `status`: drives `chat_subscribed.isProcessing`, prevents double sends
 *   into the same session, and guards the synthetic-complete fallback in the
 *   chat handler (only emitted when a runtime died without completing).
 * - `lastSeq` / `events`: the per-run event log. Every live event gets a
 *   monotonically increasing `seq` and is buffered so a reconnecting client
 *   can replay exactly the events it missed via `chat.subscribe`.
 * - `cliVersion`: the CLI version this run's process reported at init — the
 *   stale comparison's only input. `null` until the init message arrives, and
 *   `null` for a provider that reports none; it is never filled in from the
 *   installed binary, which is a different process and may be a newer build.
 *   A run re-adopted after an API restart is stamped the moment it is adopted,
 *   from its host's own journal of what that CLI process said — the same fact,
 *   recorded by the process itself, so the retirement decision at the next
 *   message reads the version the process actually announced rather than a
 *   blank. It is NOT what makes an old host visible in the report: `running[]`
 *   holds runs while a turn is in flight, and a host adopted between turns is
 *   completed the moment it is registered (`readopt.ts`'s `turnCompleteSent`
 *   branch), so an idle stale host is listed by no report at all.
 * - `lastEventAt`: when this run last showed a sign of life. Starts at
 *   `startedAt` and moves with every recorded event, so "has this gone quiet?"
 *   is answerable from outside without the registry knowing who asks or what
 *   they do about the answer.
 */
type ChatRun = {
  appSessionId: string;
  provider: LLMProvider;
  providerSessionId: string | null;
  cliVersion: string | null;
  status: ChatRunStatus;
  lastSeq: number;
  events: NormalizedMessage[];
  writer: ChatSessionWriter;
  startedAt: number;
  lastEventAt: number;
  completedAt: number | null;
  /**
   * Set when this run's completion was already recorded by an earlier server: a re-adopted chat
   * whose turn had finished before the restart. Its `complete` closes the run and tells the
   * completion listeners, but stamps nothing — the turn is not new, so the chat is not unread.
   */
  completionAlreadyRecorded: boolean;
};

/**
 * How long a completed run stays available for replay. Covers the window
 * between a run finishing and the client refreshing history over REST (for
 * example when the browser tab was asleep while the run completed).
 */
const COMPLETED_RUN_RETENTION_MS = 5 * 60 * 1000;

/**
 * Upper bound on buffered events per run so a very long tool-heavy run cannot
 * grow memory unbounded. When exceeded, the oldest events are dropped —
 * a reconnecting client whose `lastSeq` predates the buffer falls back to a
 * REST history refresh, which is always the authoritative source.
 */
const MAX_BUFFERED_EVENTS_PER_RUN = 5000;

/**
 * Active and recently-completed runs keyed by app session id.
 *
 * This map is the single in-memory source of truth for "is something running
 * for this session" — the chat websocket handler, abort path, and subscribe
 * path all consult it instead of asking each provider runtime individually.
 */
const runs = new Map<string, ChatRun>();

function evictRunLater(appSessionId: string): void {
  const timer = setTimeout(() => {
    const run = runs.get(appSessionId);
    if (run && run.status === 'completed') {
      runs.delete(appSessionId);
    }
  }, COMPLETED_RUN_RETENTION_MS);

  // Never keep the process alive just to evict a buffered run.
  timer.unref?.();
}

/**
 * Decorates one outbound live event for a run and records it in the event log.
 *
 * Responsibilities:
 * 1. Remap `sessionId` (and `actualSessionId` on `complete`) to the stable
 *    app session id — provider-native ids never leave the backend.
 * 2. Assign the next `seq` so clients can detect/replay gaps.
 * 3. Buffer the event for `chat.subscribe` replay.
 * 4. Flip the run to `completed` when the terminal `complete` event passes by.
 */
function decorateAndRecordEvent(run: ChatRun, message: NormalizedMessage): NormalizedMessage | null {
  // Exactly-one-complete contract: when a run is aborted the chat handler
  // emits the terminal `complete` immediately, but the killed runtime may
  // still emit its own `complete` from its exit handler moments later.
  // Whichever arrives first wins; the duplicate is dropped here.
  if (message.kind === 'complete' && run.status === 'completed') {
    return null;
  }

  run.lastSeq += 1;
  // The silence clock, reset by every event the run produces: a watcher asking
  // how long this has been quiet measures from the last sign of life, not from
  // the start.
  run.lastEventAt = Date.now();

  const outbound: NormalizedMessage = {
    ...message,
    sessionId: run.appSessionId,
    seq: run.lastSeq,
  };

  if (message.kind === 'complete') {
    // The provider may report its own id here; the frontend only ever knows
    // the app id, so the "actual" id is by definition the app id as well.
    outbound.actualSessionId = run.appSessionId;
    run.status = 'completed';
    run.completedAt = Date.now();
    recordRunCompletion(run.appSessionId, (message as { aborted?: boolean }).aborted === true, !run.completionAlreadyRecorded);
    evictRunLater(run.appSessionId);
  }

  run.events.push(outbound);
  if (run.events.length > MAX_BUFFERED_EVENTS_PER_RUN) {
    run.events.splice(0, run.events.length - MAX_BUFFERED_EVENTS_PER_RUN);
  }

  // Told after the event is in the log, so a listener that reads the run finds it there. A completion reaches
  // here whether the runtime sent it or `completeRun`'s synthetic one did (`writer.sendComplete` decorates too).
  announceRunChanged(run.appSessionId, STATE_MOVING_EVENT_KINDS.has(message.kind));

  return outbound;
}

/**
 * A Claude chat whose row moves from one provider session to another has left the first behind for
 * good — an edited first prompt starts the conversation over (`resumeFromScratch`) — so the old
 * session is marked superseded BEFORE the mapping moves: kept on disk, deleted with the chat, and
 * refused by the indexer, which would otherwise list the abandoned original as a second sidebar
 * chat. Claude only: Codex records its own supersession when it rewinds. A move to the id the row
 * already holds (a compaction's swap writes its own record first) leaves nothing behind.
 */
function supersedeClaudeSessionLeftBehind(run: ChatRun, announcedProviderSessionId: string): void {
  if (run.provider !== 'claude') {
    return;
  }

  try {
    const row = sessionsDb.getSessionById(run.appSessionId);
    const left = row?.provider_session_id;
    if (!row || !left || left === announcedProviderSessionId) {
      return;
    }
    sessionsDb.markProviderSessionSuperseded({
      providerSessionId: left,
      provider: 'claude',
      sessionId: run.appSessionId,
      jsonlPath: row.jsonl_path,
    });
  } catch (error) {
    // Never a reason to keep the chat on the session it left: the mapping below still moves.
    const message = error instanceof Error ? error.message : String(error);
    console.error('[ChatRunRegistry] Failed to supersede the provider session a chat left', {
      appSessionId: run.appSessionId,
      providerSessionId: announcedProviderSessionId,
      error: message,
    });
  }
}

/**
 * Records the provider-native session id for a run and persists the
 * app-id-to-provider-id mapping so history fetches and future resumes can
 * address the provider transcript.
 *
 * Called from the gateway writer when the runtime either calls
 * `setSessionId(...)` or emits its `session_created` event — whichever
 * happens first wins; later calls with the same id are no-ops.
 */
function recordProviderSessionId(run: ChatRun, providerSessionId: string): void {
  if (!providerSessionId || run.providerSessionId === providerSessionId) {
    return;
  }

  run.providerSessionId = providerSessionId;

  supersedeClaudeSessionLeftBehind(run, providerSessionId);
  try {
    sessionsDb.assignProviderSessionId(run.appSessionId, providerSessionId);
    void broadcastSessionUpserted(run.appSessionId).catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[ChatRunRegistry] Failed to broadcast canonical session mapping', {
        appSessionId: run.appSessionId,
        providerSessionId,
        error: message,
      });
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[ChatRunRegistry] Failed to persist provider session id mapping', {
      appSessionId: run.appSessionId,
      providerSessionId,
      error: message,
    });
  }
}

/**
 * Stamps a finished run's session as completed — and as read in the same
 * statement when the chat was on screen while it finished — then tells every
 * client, so the sidebar's unread dot and ordering update without a reload.
 *
 * Called from `decorateAndRecordEvent` for the single terminal `complete` of
 * every run: natural, aborted, crashed or re-adopted. Failures are logged and
 * never thrown, because a bookkeeping write must not drop the frame that ends
 * the run.
 *
 * `stamp` is false for a completion an earlier server already recorded (a
 * re-adopted chat whose turn finished before the restart): the listeners still
 * hear the session is idle, but the completion stamp is not rewritten. Stamping
 * it again was what brought an unread dot back on every server restart, over a
 * read the reader had already made, for a turn with no new activity. The same
 * fact reaches each listener as `alreadyRecorded`, for one whose work follows a
 * turn that just ended and has none to do for a turn that ended before the restart.
 */
function recordRunCompletion(appSessionId: string, aborted: boolean, stamp: boolean): void {
  for (const listener of runCompletedListeners) {
    try {
      listener(appSessionId, { aborted, alreadyRecorded: !stamp });
    } catch (error) {
      console.error('[ChatRunRegistry] Run-completed listener failed', {
        appSessionId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  if (!stamp) {
    return;
  }
  try {
    sessionUserStateDb.markRunCompleted(appSessionId, isSessionOnScreen(appSessionId));

    void broadcastSessionUpserted(appSessionId).catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[ChatRunRegistry] Failed to broadcast session completion', {
        appSessionId,
        error: message,
      });
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[ChatRunRegistry] Failed to record session completion', {
      appSessionId,
      error: message,
    });
  }
}

type RunCompletedListener = (appSessionId: string, outcome: { aborted: boolean; alreadyRecorded: boolean }) => void;

/** Called once per run, as its terminal `complete` is recorded. */
const runCompletedListeners = new Set<RunCompletedListener>();

type RunChangedListener = (appSessionId: string, change: { states: boolean }) => void;

/** Called for a run's start and for every event the run records. */
const runChangedListeners = new Set<RunChangedListener>();

/**
 * The event kinds that move what a chat IS rather than what it is saying: the turn ending, and a permission asked,
 * answered or withdrawn (a chat waiting on his word is a different state from one working). Every other streamed
 * line is activity only.
 */
const STATE_MOVING_EVENT_KINDS: ReadonlySet<string> = new Set([
  'complete',
  'permission_request',
  'permission_resolved',
  'permission_cancelled',
]);

/** Tells each run-changed listener on its own try: one that throws is logged and the rest still hear it. */
function announceRunChanged(appSessionId: string, states: boolean): void {
  for (const listener of runChangedListeners) {
    try {
      listener(appSessionId, { states });
    } catch (error) {
      console.error('[ChatRunRegistry] Run-changed listener failed', {
        appSessionId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

/**
 * Registry of live provider runs keyed by the stable app session id.
 *
 * The registry is what makes the websocket protocol provider-independent:
 * every run gets a `ChatSessionWriter` that remaps provider-native session
 * ids to the app id, assigns `seq` numbers, and buffers events for replay —
 * regardless of which provider runtime produced them.
 */
export const chatRunRegistry = {
  /**
   * Subscribes to run completion; returns the unsubscribe. The queued-message dispatcher uses it
   * to send the next turn the moment a session goes idle rather than on its next poll, and the
   * chat-names module's naming pass (which skips `alreadyRecorded` completions: a re-adopted chat
   * whose turn ended before the restart has had no new turn).
   */
  onRunCompleted(listener: RunCompletedListener): () => void {
    runCompletedListeners.add(listener);
    return () => {
      runCompletedListeners.delete(listener);
    };
  },

  /**
   * Subscribes to a run changing; returns the unsubscribe. Heard once at a run's start (`states: true`) and once for
   * each event the run records — `states: true` for the `complete` and for a permission asked, answered or withdrawn,
   * `false` for every other streamed line. The station's hint coalesces these into the one frame that tells the page a
   * chat changed.
   */
  onRunChanged(listener: RunChangedListener): () => void {
    runChangedListeners.add(listener);
    return () => {
      runChangedListeners.delete(listener);
    };
  },

  /**
   * Starts tracking a run and returns it, or `null` when a run is already in
   * progress for the session (callers must reject the duplicate send).
   */
  startRun(input: {
    appSessionId: string;
    provider: LLMProvider;
    providerSessionId: string | null;
    /**
     * The socket that asked for this run, or `null` for one nobody asked for
     * — a scheduled message fires with no browser attached. A run with no
     * socket gets the tabs that have its session open through `joinOpenTabs`
     * once its `beforeRun` hook has run; a client that subscribes later
     * replays the run from the writer's buffer.
     */
    connection: RealtimeClientConnection | null;
    userId: string | number | null;
  }): ChatRun | null {
    const existing = runs.get(input.appSessionId);
    if (existing && existing.status === 'running') {
      return null;
    }

    const run: ChatRun = {
      appSessionId: input.appSessionId,
      provider: input.provider,
      providerSessionId: input.providerSessionId,
      cliVersion: null,
      status: 'running',
      lastSeq: 0,
      events: [],
      writer: null as unknown as ChatSessionWriter,
      startedAt: Date.now(),
      lastEventAt: Date.now(),
      completedAt: null,
      completionAlreadyRecorded: false,
    };

    run.writer = new ChatSessionWriter({
      connection: input.connection,
      userId: input.userId,
      provider: input.provider,
      providerSessionId: input.providerSessionId,
      onProviderSessionId: (providerSessionId) => {
        recordProviderSessionId(run, providerSessionId);
      },
      onCliVersion: (cliVersion) => {
        run.cliVersion = cliVersion;
      },
      decorateOutboundEvent: (message) => decorateAndRecordEvent(run, message),
    });

    runs.set(input.appSessionId, run);
    announceRunChanged(input.appSessionId, true);
    return run;
  },

  getRun(appSessionId: string): ChatRun | undefined {
    return runs.get(appSessionId);
  },

  isProcessing(appSessionId: string): boolean {
    return runs.get(appSessionId)?.status === 'running';
  },

  /**
   * Opens the run of a turn the Claude CLI began on its own (`ChatTurnHooks.openUnaskedTurn`) and joins every tab that
   * has the session open, as `dispatchRun` does for a run no socket asked for: from here the turn is a running run to
   * every reader of `isProcessing` — the subscribe ack, each tab's busy map, Stop, auto-close, scheduled sends. Null
   * when the session already has a running run. Written without `this`: it is handed over as a bare function.
   */
  openUnaskedRun(input: { appSessionId: string; provider: LLMProvider; userId: string | number | null }): ChatSessionWriter | null {
    const run = chatRunRegistry.startRun({
      appSessionId: input.appSessionId,
      provider: input.provider,
      providerSessionId: sessionsDb.getSessionById(input.appSessionId)?.provider_session_id ?? null,
      connection: null,
      userId: input.userId,
    });
    if (!run) return null;
    console.log(`[ChatRunRegistry] A turn the CLI started on its own opened a run for session ${input.appSessionId}`);
    joinOpenTabsToRun(run.writer, run.appSessionId, run.events);
    return run.writer;
  },

  listRunningRuns(): Array<{
    sessionId: string;
    provider: LLMProvider;
    startedAt: number;
    lastEventAt: number;
    lastSeq: number;
    cliVersion: string | null;
    userId: string | number | null;
  }> {
    return Array.from(runs.values())
      .filter((run) => run.status === 'running')
      .map((run) => ({
        sessionId: run.appSessionId,
        provider: run.provider,
        startedAt: run.startedAt,
        lastEventAt: run.lastEventAt,
        lastSeq: run.lastSeq,
        cliVersion: run.cliVersion,
        // Whose run this is, carried as the value the run started with: a
        // watcher notifying about it may fire long after the socket is gone.
        userId: run.writer.userId,
      }));
  },

  /**
   * Adds a websocket connection to a run's live audience.
   *
   * This is the generic replacement for the Claude-only writer reconnect:
   * after a page refresh the new socket subscribes and immediately starts
   * receiving the still-running stream, for every provider.
   *
   * Subscribing does not take the stream away from sockets that were already
   * watching — a session open in two places stays live in both, and the
   * refreshed tab's abandoned socket is dropped when the next event finds it
   * closed. Replay stays per-connection because each client sends its own
   * `lastSeq` with `chat.subscribe`.
   */
  attachConnection(appSessionId: string, connection: RealtimeClientConnection): boolean {
    const run = runs.get(appSessionId);
    if (!run) {
      return false;
    }

    run.writer.updateWebSocket(connection);
    return true;
  },

  /**
   * Joins the tabs that already have the run's session open to a run no socket asked for (see `joinOpenTabsToRun`): each
   * is told the session is processing, replayed what the run has written so far and added to its audience.
   *
   * Called by `dispatchRun` once the run's `beforeRun` hook has run and before the provider is asked, so a tab hears the
   * run from its first event. A run that is no longer running joins nobody: a re-adopted host whose turn had already ended
   * closes its run in that hook.
   */
  joinOpenTabs(run: ChatRun): void {
    if (run.status !== 'running') {
      return;
    }

    joinOpenTabsToRun(run.writer, run.appSessionId, run.events);
  },

  /**
   * Returns buffered events with `seq` greater than `afterSeq` for replay.
   *
   * An empty array with `run.lastSeq > afterSeq` not covered by the buffer
   * means the buffer was truncated; the client should refresh over REST.
   */
  replayEvents(appSessionId: string, afterSeq: number): NormalizedMessage[] {
    const run = runs.get(appSessionId);
    if (!run) {
      return [];
    }

    return run.events.filter((event) => typeof event.seq === 'number' && event.seq > afterSeq);
  },

  /**
   * Emits a synthetic terminal `complete` if (and only if) the run is still
   * marked running. Used when a provider runtime throws or resolves without
   * having produced its own terminal event, and by the abort path.
   */
  completeRun(appSessionId: string, opts: { exitCode: number; aborted?: boolean }): void {
    const run = runs.get(appSessionId);
    if (!run || run.status !== 'running') {
      return;
    }

    run.writer.sendComplete(opts);
  },

  /**
   * Safety-net variant of `completeRun` scoped to one specific run: a no-op
   * unless `run` is still the session's current, running run. A runtime
   * promise can resolve after its own `complete` already streamed AND a new
   * run has replaced it in the registry (a queued message sends within
   * milliseconds of the previous turn ending) — the session-keyed
   * `completeRun` would terminate that newer run.
   */
  completeRunIfCurrent(
    run: ChatRun,
    opts: { exitCode: number; aborted?: boolean; alreadyRecorded?: boolean },
  ): void {
    if (runs.get(run.appSessionId) !== run || run.status !== 'running') {
      return;
    }

    if (opts.alreadyRecorded) {
      run.completionAlreadyRecorded = true;
    }
    run.writer.sendComplete({ exitCode: opts.exitCode, aborted: opts.aborted });
  },

  /**
   * Test-only escape hatch: clears every tracked run.
   */
  clearAll(): void {
    runs.clear();
  },
};
