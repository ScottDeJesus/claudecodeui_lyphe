#!/usr/bin/env node
// Load environment variables before other imports execute.
import './load-env.js';
import fs, { promises as fsPromises } from 'fs';
import path from 'path';
import os from 'os';
import http from 'http';
import { setTimeout as delay } from 'node:timers/promises';

import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';

import { apiCompression } from '@/shared/api-compression.js';
import { startTranscriptEngine, transcriptEngineStatus } from '@/modules/transcript-engine/index.js';
import { AppError, findApplicationRoot, getModuleDirectory, IS_PLATFORM, terminalTextStyles } from '@/shared/utils.js';
import { createAppsModule } from '@/modules/apps/index.js';
import { createCodeModeModule } from '@/modules/code-mode/index.js';
import { createLeanContextModule } from '@/modules/lean-context/index.js';
import { createToolsetsModule } from '@/modules/toolsets/index.js';
import {
    closeSessionsWatcher,
    initializeSessionsWatcher,
    providerRuntimeService,
    readoptKeepaliveSessions,
    releaseKeepaliveOwnership,
    startSessionAutoClose,
    whenNodeSessionsReadopted,
    createRunningSessionsLane,
    providerModelsService,
    sessionsService,
    sessionHostLivenessSnapshot,
    registerPermissionGateway,
    defineSubagentTranscriptWatch,
    readClaudeTranscriptBySessionId,
    renewSavedLogin,
    launchAccountEnv,
} from '@/modules/providers/index.js';
import { chatRunRegistry, createWebSocketServer, startRunStallWatchdog } from '@/modules/websocket/index.js';
import { stopChatCompaction, withChatCompaction } from '@/modules/compaction/index.js';

import { getConnectableHost } from '../shared/networkHosts.js';

import { armHttpDrain, HTTP_DRAIN_BOUND_MS } from './http-drain.js';
import { handover, onRebootFailed, onTakeover, reportHold, requestReboot, signalReady, supervised } from './supervised-boot.js';
import { createGitModule } from './modules/git/index.js';
import {
    authenticateToken,
    authenticateWebSocket,
    authRoutes,
    validateApiKey,
} from './modules/auth/index.js';
import { taskmasterRoutes } from './modules/taskmaster/index.js';
import { commandsRoutes } from './modules/commands/index.js';
import { settingsRoutes } from './modules/settings/index.js';
import { createSystemModule } from './modules/system/index.js';
import { createAgentModule } from './modules/agent/index.js';
import projectModuleRoutes from './modules/projects/projects.routes.js';
import notificationRoutes from './modules/notifications/notifications.routes.js';
import { userRoutes, tellDraftsChanged } from './modules/user/index.js';
import {
    getPluginPort,
    pluginsRoutes,
    skipForPluginRpc,
    startEnabledPluginServers,
    stopAllPlugins,
} from './modules/plugins/index.js';
import providerRoutes from './modules/providers/provider.routes.js';
import { heldGeminiKeys, voiceRoutes } from './modules/voice/index.js';
import {
    closeScheduledMessageDispatcher,
    initializeScheduledMessageDispatcher,
    scheduledMessagesRoutes,
} from './modules/scheduled-messages/index.js';
import { createSchedulesModule } from './modules/schedules/index.js';
import { createRulesModule } from './modules/rules/index.js';
import browserUseRoutes from './modules/browser-use/browser-use.routes.js';
import { assetsRoutes } from './modules/assets/index.js';
import { createAccountsModule, startAccountsLanes } from './modules/accounts/index.js';
import { readClaudeActivity } from './modules/claude-activity/index.js';
import { createClaudeUpdatesModule } from './modules/claude-updates/index.js';
import { createRestartHoldRoutes, followChatRuns, restartHold } from './modules/restart-hold/index.js';
import { createCliVersionModule } from './modules/cli-version/index.js';
import { createAppReleaseModule } from './modules/app-release/index.js';
import { createBootReportModule } from './modules/boot-report/index.js';
import { createDeepseekModule } from './modules/deepseek/index.js';
import { createKanbanModule } from './modules/kanban/index.js';
import { createKanbanDispatchModule } from './modules/kanban-dispatch/index.js';
import { createKanbanIntakeRouter } from './modules/kanban-intake/index.js';
import { createMemoryIntakeModule, listMemoryCandidates } from './modules/memory-intake/index.js';
import { FOLLOWUP_TEXT_MAX, closeFollowupsForCompletions, createFollowupsModule, fileFollowupGapsForChat } from './modules/followups/index.js';
import { createSessionPanelModule } from './modules/session-panel/index.js';
import { createNotesModule } from './modules/notes/index.js';
import { createGeminiMeterModule } from './modules/gemini-meter/index.js';
import { createGeminiUsageModule } from './modules/gemini-usage/index.js';
import { createRoutesUsageModule } from './modules/routes-usage/index.js';
import { createCerberusModule, createDiagnosisMcpRouter } from './modules/cerberus/index.js';
import { createCompanionModule } from './modules/companion/index.js';
import { createChatNamer } from './modules/chat-names/index.js';
import { createDispatchSoulsModule } from './modules/dispatch-souls/index.js';
import { createHealModule } from './modules/heal/index.js';
import { createAnalyticsModule } from './modules/analytics/index.js';
import { createAgentLaunchModule } from './modules/agent-launch/index.js';
import { createJevModule } from './modules/jev/index.js';
import { createAffectedAreasModule } from './modules/affected-areas/index.js';
import { createCarrierBulletinsModule } from './modules/carrier-bulletins/index.js';
import { createProvingViewsModule } from './modules/proving-views/index.js';
import { createUploadRunsModule } from './modules/upload-runs/index.js';
import { createSchedulingReportModule } from './modules/scheduling-report/index.js';
import { createDaybookFeedbackModule } from './modules/daybook-feedback/index.js';
import { createDispatcherModule } from './modules/dispatcher/index.js';
import { sessionlessEnv } from './shared/child-env.js';
import { createLaneStampsReader } from './shared/dispatcher-lane-stamps.service.js';
import { createRoadmapFingerprintReader } from './shared/dispatcher-roadmap-fingerprint.service.js';
import { dispatcherBin } from './shared/dispatcher-command.js';
import { createDispatcherStoreWatch } from './shared/dispatcher-store-watch.service.js';
import { endOpenEventStreams } from './shared/shadow-connector-lane-stream.js';
import { createRoadmapModule } from './modules/roadmap/index.js';
import { createRndModule } from './modules/rnd/rnd.module.js';
import { createTestSuiteModule } from './modules/test-suite/index.js';
import { createAreteModule } from './modules/arete/arete.module.js';
import { createAutopilotRouter } from './modules/autopilot/index.js';
import { createUniverseModule } from './modules/universe/index.js';
import { fileTreeRoutes } from './modules/file-tree/index.js';
import { worktreesRoutes } from './modules/worktrees/index.js';
import browserUseMcpRoutes from './modules/browser-use/browser-use-mcp.routes.js';
import { browserUseService } from './modules/browser-use/browser-use.service.js';
import { initializeDatabase, sessionsDb } from './modules/database/index.js';
import { configureWebPush, createNtfyActionRoutes, startNotificationHistory } from './modules/notifications/index.js';

const __dirname = getModuleDirectory(import.meta.url);
// The server source runs from /server, while the compiled output runs from /dist-server/server.
// Resolving the app root once keeps every repo-level lookup below aligned across both layouts.
const APP_ROOT = findApplicationRoot(__dirname);
const installMode = fs.existsSync(path.join(APP_ROOT, '.git')) ? 'git' : 'npm';
// Version of the code that is actually running, captured once at process
// startup. This intentionally does NOT re-read package.json per request: after
// an update replaces the files on disk, package.json reflects the NEW version
// while this long-lived process still runs the OLD code. The frontend bundle is
// rebuilt on update, so a mismatch between this value and the frontend's
// build-time version means the server was updated but not restarted.
const RUNNING_VERSION = (() => {
    try {
        return JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'package.json'), 'utf8')).version || null;
    } catch {
        return null;
    }
})();
const systemRoutes = createSystemModule({
    appRoot: APP_ROOT,
    installMode,
    isPlatform: IS_PLATFORM,
});
console.log('SERVER_PORT from env:', process.env.SERVER_PORT);

const app = express();
const server = http.createServer(app);
// The one-shot runners below stay on the bare service: they have no chat to compact. Everything that
// carries chat traffic gets this wrapper, which also registers custom compaction's hooks with the service.
const chatRuntime = withChatCompaction(providerRuntimeService);
const queryClaude = providerRuntimeService.getRunner('claude');
const queryCursor = providerRuntimeService.getRunner('cursor');
const queryCodex = providerRuntimeService.getRunner('codex');
const queryOpenCode = providerRuntimeService.getRunner('opencode');
const gitRoutes = createGitModule({
    queryClaude,
    queryCursor,
});
const agentRoutes = createAgentModule({
    queryClaude,
    queryCursor,
    queryCodex,
    queryOpenCode,
});

// Single WebSocket server that handles chat, shell, and plugin proxy paths.
createWebSocketServer(server, {
    verifyClient: {
        isPlatform: IS_PLATFORM,
        authenticateWebSocket,
    },
    chat: {
        runtime: chatRuntime,
        whenHostsReadopted: whenHostsHeld,
        // The providers' doors, handed in: the websocket module importing the providers barrel closed a runtime import loop.
        models: providerModelsService,
        sessions: sessionsService,
        hostLivenessSnapshot: sessionHostLivenessSnapshot,
    },
    shell: {
        resolveProviderSessionId: (sessionId, provider) => {
            const dbSession = sessionsDb.getSessionById(sessionId);
            if (dbSession) {
                return dbSession.provider_session_id ?? null;
            }

            return null;
        },
    },
    getPluginPort,
});
// Armed before `listen`, so every request this process ever accepts is one the shutdown drain knows.
const drainHttpServer = armHttpDrain(server);

app.use('/api', apiCompression);
app.use(cors({ exposedHeaders: ['X-Refreshed-Token', 'X-Auth-Error'] }));
// Where a page that did not draw says why (the inline boot reporter in index.html). PUBLIC, and above the body parsers and the
// API-key check on purpose: that page holds no session and no key to show, and its own 16 kB parser stands in for the 50 MB one below.
app.use('/api/boot-report', createBootReportModule());
app.use(skipForPluginRpc(express.json({
    limit: '50mb',
    type: (req) => {
        // Skip multipart/form-data requests (for file uploads like images)
        const contentType = req.headers['content-type'] || '';
        if (contentType.includes('multipart/form-data')) {
            return false;
        }
        return contentType.includes('json');
    }
})));
// Plugin rpc bodies are forwarded as the client sent them, so neither parser may consume them (modules/plugins/plugin-rpc-path.ts).
app.use(skipForPluginRpc(express.urlencoded({ limit: '50mb', extended: true })));

// Public health check endpoint (no authentication required)
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        installMode,
        version: RUNNING_VERSION,
        transcriptEngine: transcriptEngineStatus()
    });
});

// Optional API key validation (if configured)
app.use('/api', validateApiKey);

// Authentication routes (public)
app.use('/api/auth', authRoutes);

// File Tree API Routes (protected)
app.use('/api/file-tree', authenticateToken, fileTreeRoutes);

// Projects API Routes (protected)
app.use('/api/projects', authenticateToken, projectModuleRoutes);

// Chat attachment upload/serving (global ~/.cloudcli/assets store, protected)
app.use('/api/assets', authenticateToken, assetsRoutes);

// Git API Routes (protected)
app.use('/api/git', authenticateToken, gitRoutes);

// Git worktree management (protected)
app.use('/api/worktrees', authenticateToken, worktreesRoutes);

// TaskMaster API Routes (protected)
app.use('/api/taskmaster', authenticateToken, taskmasterRoutes);

// Commands API Routes (protected)
app.use('/api/commands', authenticateToken, commandsRoutes);

// Settings API Routes (protected)
app.use('/api/settings', authenticateToken, settingsRoutes);

// The Claude Code and Agent SDK update report, the check behind it, and the two actions in front of
// the update pipeline (protected). Built once here rather than inline, for the dispatcher's reason
// below: its check is armed after `listen`, its reconciler is armed as a sole-server duty, and both
// are stopped on shutdown, so the module has to be something all three can name.
const claudeUpdates = createClaudeUpdatesModule({
    appRoot: APP_ROOT,
    supervised,
    // Read at the moment it is asked, never captured: the reconciler ticks from before the listen
    // callback runs, and a pass that acted before this process serves would act on a job it cannot
    // finish.
    isListening: () => server.listening,
    requestReboot,
    onRebootFailed,
    // The automatic install's gate: no Claude work in flight anywhere on this machine. Composed here
    // because the answer spans the run registry, the session hosts and the process list, none
    // of which the updates module may name.
    readClaudeActivity,
});
app.use('/api/system', authenticateToken, systemRoutes);
app.use('/api/claude-updates', authenticateToken, claudeUpdates.router);

// What the dev supervisor is told the server is busy with: a save under server/ waits for none (deploy/dev-supervisor/README.md).
// The chat runs feed it from the registry; Kaylee's turns, his words and the panel's press and voice tell it themselves.
app.use('/api/restart-hold', authenticateToken, createRestartHoldRoutes());
followChatRuns(chatRunRegistry);

// The Claude account lane and its usage meter (protected), mounted at `/api` so its paths land at
// `/api/accounts`, `/api/usage` and the door's `/api/accounts/use`, `/api/accounts/auto` and
// `/api/accounts/remove`.
//
// ⚠ THE GUARD IS APPLIED BY PREFIX, AND THAT IS A SECURITY PROPERTY RATHER THAN A STYLE CHOICE.
// Express routes are matched case-insensitively with an optional trailing slash, so a guard that
// compares `request.path` against a list of spellings guards the spellings it was taught and lets
// every other one through unauthenticated — measured 2026-09-18: `/api/accounts/`, `/api/ACCOUNTS`
// and `/api/accounts//` all answered 200 with no token, leaking the live accounts and able to
// move which account was in use. A prefix mount cannot have that gap: the
// guard is matched by the SAME matcher that admits the request to the router below, so any spelling
// Express routes is a spelling that has already passed the JWT check.
//
// ⚠ NOT `app.use('/api', authenticateToken, …)`: that would run the check in front of every mount
// declared BELOW this line too — `/api/kanban-intake` (a machine's own secret), `/api/ntfy/act`
// (signed buttons), `/api/agent` and `/api/browser-use-mcp` are public by design.
app.use('/api/accounts', authenticateToken);
app.use('/api/usage', authenticateToken);
app.use('/api', createAccountsModule(renewSavedLogin));

// The one reading the board cannot take for itself, built HERE because this is the one place that
// may reach across modules: the memory-intake lane owns how many candidates are waiting on a
// person, the board does not import the lane, and the lane knows nothing of a board.
//
// `memoryPending` is a REGISTER, not a page, so it asks the lane's read for no ceiling at all: the
// lane's list verb defaults to 100 rows, and a count taken off that page silently stops at 100 —
// measured on the probe, 105 pending candidates read as 100 while the queue held 105. The cap is
// the caller's to lift (the verb takes `limit`), and a count has no page to stop at. What remains
// is the lane's own read resolving a row's session id as it hands it back; that cost is the lane's
// shape, and a count verb of its own belongs in the lane's module, which this phase does not own.
const memoryPending = (): number =>
  listMemoryCandidates({ status: 'pending', limit: Number.MAX_SAFE_INTEGER }).length;
const kanbanReadings = { memoryPending };

// The Kanban board (protected). The guard rides the MOUNT rather than each route, so no file in
// the module imports `authenticateToken` and a sibling route package cannot forget it.
app.use('/api/kanban', authenticateToken, createKanbanModule(kanbanReadings));

// The memory-intake lane (protected), at ONE address and never on the board's router. Its proposals wait on a person's approval here,
// and nothing reaches a shelf or a project's memory directory until one is given.
app.use('/api/memory', authenticateToken, createMemoryIntakeModule());

// One account's cards (protected), at this ONE address and on no other router: the notes lane, whose
// four verbs are the whole of it. Every write here sends one `notes_changed` to the open sockets, and
// the frame names neither a note nor an account — a client that hears it reads its own list again.
const notes = createNotesModule();
app.use('/api/notes', authenticateToken, notes.userRouter);

// The SAME lane's second door, for the `notes` command a chat's CLI runs and nothing else — there is
// deliberately NO `authenticateToken`: the command holds no user token, and the operator's JWT never
// enters a CLI's environment. The router's own first middleware checks the credential derived from
// the chat (`chatCredential`, the one `toolset` sends), and the account is the chat's own owner; the
// verbs are list, show and add, the same `NotesService` calls the tab's routes make, with no edit and
// no delete. `/api/notes` above still refuses that credential.
app.use('/api/notes-cmd', notes.commandRouter);

// One chat's next steps and known gaps (protected), at this ONE address and on no other router: the
// followups lane. The widget beside the chat reads its own chat's items here and ticks or unticks one;
// every write sends one `followups_changed` naming the chat's app session id.
const followups = createFollowupsModule();
app.use('/api/followups', authenticateToken, followups.userRouter);

// The SAME lane's second door, for the `followups` command a chat's CLI runs and nothing else — NO
// `authenticateToken`, for the reason `/api/notes-cmd` above gives: the router's own first middleware
// checks the chat's credential, and the chat is the one that credential names. The verbs are list, add
// and done; `/api/followups` above still refuses that credential.
app.use('/api/followups-cmd', followups.commandRouter);

// The session panel's lane: the one place beside the talk a chat has to itself. The reader's door answers a chat's versions and
// each one whole; every write sends one `session_panel_changed` naming the chat's app session id.
const sessionPanel = createSessionPanelModule();
app.use('/api/session-panel', authenticateToken, sessionPanel.userRouter);
// The SAME lane's second door, for the `panel` command a chat's CLI runs and nothing else. NO `authenticateToken`: its own first
// middleware checks the chat's credential, and `/api/session-panel` above still refuses that credential.
app.use('/api/session-panel-cmd', sessionPanel.commandRouter);

// The fleet's health (protected), mounted at this ONE address. Its gateway — where each node's
// warden dials in — is a listener of its own on the tailnet, never a path on this server, so
// nothing a signed-in user holds opens it and `HOST` stays loopback. Built once here because its
// store and gateway start after `listen`, its self-checks are a sole-server duty, and shutdown has
// to stop all three.
const cerberus = createCerberusModule({ supervised, launchAccountEnv });
app.use('/api/cerberus', authenticateToken, cerberus.router);
// Cerberus's diagnoser in Code Mode reaches its six read-only tools here, through the house's `cm` server. Deliberately NO
// `authenticateToken`: the caller is a CLI child holding no user token. The router's own checks are the gate: loopback only,
// open only while that diagnosis runs, and only to the bearer secret minted for it (`diagnosis/diagnosis-mcp.ts`).
app.use('/internal/cerberus/diagnoses', createDiagnosisMcpRouter());

// The Kanban intake door, for eis_backend and nothing else: Restorly's "Something not working?" reports, filed from
// the owner's account, land as Backlog cards. Deliberately NO `authenticateToken` — the caller is a machine with no
// user token; the router's own first middleware checks `X-Kanban-Intake-Secret` against the value in eis_backend's
// env file, read at call time and never held in this server's environment (the sessions it spawns inherit that).
// Two verbs, `POST /cards` and `POST /cards/:cardId/attachments`, through the card and attachment services, every
// write stamped actor `restorly`.
app.use('/api/kanban-intake', createKanbanIntakeRouter());

// The applications this host serves, and the registry file the switcher's drawer reads (protected).
// The registry file is created at module creation, so it exists from the first boot.
app.use('/api/apps', authenticateToken, createAppsModule());

// The named MCP tool sets this box defines, and a chat's switch of them (protected). The module is
// built once here because creating it also registers the launch hook with the Claude runtime and
// creates the box's `toolsets.local.json`. A caller names a set; no route here takes a server config.
const toolsets = createToolsetsModule();
app.use('/api/toolsets', authenticateToken, toolsets.userRouter);

// The SAME module's second door, for the `toolset` command a chat's CLI runs and nothing else — there
// is deliberately NO `authenticateToken`: the command holds no user token, and the operator's JWT never
// enters a CLI's environment. The router's own first middleware checks a credential derived from the
// chat (`chatCredential`), so a chat can switch its own sets and no other chat's.
app.use('/api/toolsets-cmd', toolsets.commandRouter);

// Code Mode for chats: registers the launch hook that asks the house whether a chat works with one
// search and one script, and the hook that hands a Code Mode chat's changed servers to the house. No
// route; the switch is the house's (`code-mode set chats on|off`, the Settings card).
createCodeModeModule();

// Lean context for chats: registers its two hooks with the Claude runtime, subscribes to chat deletions (a deleted chat's store is
// removed from the service, from a ledger when the service is down) and mounts the reading route (protected).
createLeanContextModule(app);

// A turn the Claude CLI starts on its own (a finished background task waking it) opens a run like a message's, so the
// chat reads as working everywhere `chatRunRegistry.isProcessing` is asked, and its end clears it.
providerRuntimeService.useChatTurns({ openUnaskedTurn: chatRunRegistry.openUnaskedRun });

// Installed CLI version + what the live runs are on (protected)
app.use('/api/cli-version', authenticateToken, createCliVersionModule());

// The app's newest release, read from GitHub once per host and pushed as `app_release_state` (protected)
app.use('/api/app-release', authenticateToken, createAppReleaseModule());

// The money left on this host's DeepSeek account (protected) — an account of its own, read from
// the vendor directly with the key in this host's .env.
app.use('/api/deepseek', authenticateToken, createDeepseekModule());

// The dispatcher's plans — the lane behind the `dispatcher_state` frame, and the relay for the
// dispatcher's own stop/resume/park/unpark/schedule (protected). Built once here rather than inline:
// the lane behind its websocket frame is started after `listen` and stopped on shutdown, so the
// module has to be something both can name. The store watch is the one both dispatcher lanes read
// from — what pokes them when the store (or a file beside it) is written — so it is built here and
// handed to each. A write to the store's database is asked of the dispatcher's board counter before it
// pokes, so the watch is handed the way to ask: the dispatcher's own verb, run as the lanes run theirs.
const dispatcherStoreWatch = createDispatcherStoreWatch({
  logError: (message) => console.error(message),
  readLaneStamps: createLaneStampsReader({ bin: dispatcherBin(), env: sessionlessEnv() }),
  readRoadmapFingerprint: createRoadmapFingerprintReader({ bin: dispatcherBin(), env: sessionlessEnv() }),
});
// The follow-ups doors and the providers' permission registrar are handed in, not imported by the dispatcher module: each import
// closed a runtime import loop (through the followups service; through cerberus, kanban and the providers barrel).
const dispatcher = createDispatcherModule(dispatcherStoreWatch, {
  closeForCompletions: closeFollowupsForCompletions,
  fileGapsForChat: fileFollowupGapsForChat,
  textMax: FOLLOWUP_TEXT_MAX,
}, registerPermissionGateway);
app.use('/api/dispatcher', authenticateToken, dispatcher.router);

// The roadmap — the lane behind the `roadmap_state` frame, and the relay for the screen's nine
// writes (protected). Built once here for the dispatcher's reason: its lane starts after `listen`.
const roadmap = createRoadmapModule(dispatcherStoreWatch);
app.use('/api/roadmap', authenticateToken, roadmap.router);
// R&D — the roadmap lane's twin behind the `rnd_state` frame, and the relay for the place's writes (protected).
const rnd = createRndModule(dispatcherStoreWatch);
app.use('/api/rnd', authenticateToken, rnd.router);
// The test suite — the house's regression cases, read when a page asks for a reading the store watch's cases lane made stale,
// and the test_suite_changed hint (protected). Started after `listen` for the dispatcher's reason.
const testSuite = createTestSuiteModule(dispatcherStoreWatch);
app.use('/api/test-suite', authenticateToken, testSuite.router);

// Arete — R&D's twin: one module per line of hers (server/modules/arete/arete-lines.ts), each the relay for its station's
// writes (protected). Optimizations behind the `arete_state` frame; Housekeeping, the file sweep, behind `housekeeping_state`.
const arete = createAreteModule(dispatcherStoreWatch, 'arete');
app.use('/api/arete', authenticateToken, arete.router);
const housekeeping = createAreteModule(dispatcherStoreWatch, 'housekeeping');
app.use('/api/housekeeping', authenticateToken, housekeeping.router);
// Autopilot — the master switch and one switch per self-running routine, read and set through the house's `autopilot` door
// (protected); a write sends `autopilot_changed`.
app.use('/api/autopilot', authenticateToken, createAutopilotRouter());

// The board and the dispatcher, joined (protected): the board tells the dispatcher what a person did to a card of a
// self-running board (`dispatcher card told`), and applies the notes the dispatcher's card walks owe the board, poked by
// the same store watch that pokes the state lane. Its router relays the card-walk settings (`dispatcher card config`).
// Built here for the dispatcher's reason: it is started after `listen` and stopped on shutdown.
const kanbanDispatch = createKanbanDispatchModule(dispatcherStoreWatch);
app.use('/api/kanban-dispatch', authenticateToken, kanbanDispatch.router);

// The accounts' pushes, told by the same store watch: `accounts_changed` on a write to the door's
// account files, and the usage window's lane, which reads the vendor only while a tab watches it.
startAccountsLanes(dispatcherStoreWatch, (message) => console.error(message), renewSavedLogin);

// The heal reflex's ledger, the switches that steer it, and the door to a heal on demand
// (protected — this is the operator's own friction record, and this app is reachable from a LAN).
// Built inline, unlike the two above: what the lane arms as it is built — a watch on the ledger's
// directory and a paced hint whose one unref'd timer sends `heal_changed` through `broadcastToAll` —
// holds no process open, so there is nothing for `listen` or a shutdown to start or stop.
const heal = createHealModule();
app.use('/api/heal', authenticateToken, heal.router);

// The Analytics area: one reader per section, each asking the module that owns its numbers. Built
// inline: it arms no timer and opens no socket, so `listen` and a shutdown have nothing to start or stop.
const analytics = createAnalyticsModule();
app.use('/api/analytics', authenticateToken, analytics.router);

// The launch table — the model and effort every soul, the card sorter and the tweak builder launch at — and the doors that pin a
// row or move a default (protected: a save regenerates the shims every session reads). Built inline
// like the Analytics area, and for its reason: no timer, no socket. The server never opens the table;
// the routes run its own CLI and carry back the census it prints.
app.use('/api/agent-launch', authenticateToken, createAgentLaunchModule().router);

// Jev's spend, consumers and live feed — protected, the operator's usage record
const jev = createJevModule();
app.use('/api/jev', authenticateToken, jev.router);

// Tour affected areas — shadow-connector's `/api/affected-areas`, forwarded over loopback (protected).
// That surface is internal-caller gated (R-CAP-11) even from loopback; this lane is the one hop that
// holds its secret, read from shadow-connector's own env file at call time, so the browser never does.
const affectedAreas = createAffectedAreasModule();
app.use('/api/affected-areas', authenticateToken, affectedAreas.router);

// Carrier bulletins — shadow-connector's `/api/carrier-bulletins`, what Claude read of the SERVPRO bulletins
// and how the house settled it, forwarded over loopback (protected). The same one hop as the Tours lane,
// for the same reason: that surface is internal-caller gated (R-CAP-11) and the browser never holds the
// secret. Read-only — four GET routes, and an id is checked before a byte leaves.
const carrierBulletins = createCarrierBulletinsModule();
app.use('/api/carrier-bulletins', authenticateToken, carrierBulletins.router);

// The proving views — the Cerberus tab's Proving face: shadow-connector's bulletin compare, codex review queue and
// shadow scoreboard, three lanes on one mount, seven allowlisted rows. One write among them, the codex curation
// (a money path: the engine announces it and re-prices bills); the rest read.
const provingViews = createProvingViewsModule();
app.use('/api/proving-views', authenticateToken, provingViews.router);

// Gemini usage — shadow-connector's `/api/gemini-usage`, what Gemini cost the account by feature, budget, key and
// process, and the switch per feature, forwarded over loopback (protected). The same one hop as the Tours lane, for the
// same reason: that surface is internal-caller gated and the browser never holds the secret. Two rows: the read and the switch.
const geminiUsage = createGeminiUsageModule();
app.use('/api/gemini-usage', authenticateToken, geminiUsage.router);

// Google Routes usage — shadow-connector's `/api/routes-usage`, what Routes cost the account by day, caller and process,
// forwarded over loopback (protected), the gemini-usage lane's twin. One row: the read.
const routesUsage = createRoutesUsageModule();
app.use('/api/routes-usage', authenticateToken, routesUsage.router);

// Upload runs — shadow-connector's `/api/upload-agent-runs`, what each upload run did and the feed that tells
// of it as it happens, forwarded over loopback (protected). The same one hop as the two lanes above, for the
// same reason: that surface is internal-caller gated (R-CAP-11) and the browser never holds the secret.
// Read-only — five GET routes, an id is checked before a byte leaves, and two of them are event streams the
// lane relays as they arrive, closes when the browser goes and ends when this server retires (the shutdown
// below) — an EventSource's `?token=` is read by `authenticateToken` here and never forwarded.
const uploadRuns = createUploadRunsModule();
app.use('/api/upload-runs', authenticateToken, uploadRuns.router);

// Scheduling report — the eis backend's `/api/eis/internal/scheduling-report` (:8004, not shadow-connector's
// :8001), what each scheduling session and press did and the feed that says the record changed, forwarded over
// loopback (protected). The first lane that points at :8004: that surface sits behind the same internal secret,
// so a hop through :8001 would relay a third service for nothing. Read-only — three GET routes, an id is
// checked before a byte leaves, and the feed is relayed as it arrives and closes with the browser — an
// EventSource's `?token=` is read by `authenticateToken` here and never forwarded.
const schedulingReport = createSchedulingReportModule();
app.use('/api/scheduling-report', authenticateToken, schedulingReport.router);

// Daybook feedback — the Daybook's `/api/internal/feedback` (Gina's app, :8020), what she sent from it and the feed that
// says a note came or was decided, forwarded over loopback (protected); the same one hop as the lanes above, behind the
// house's internal secret the browser never holds. Three GET rows, an id is checked before a byte leaves, and the feed is
// relayed as it arrives and closes with the browser. In front of the rows, the three acts that decide a note (Bug, Feature,
// Set aside): each runs its verb and writes the decision back through the same forwarder.
const daybookFeedback = createDaybookFeedbackModule();
app.use('/api/daybook-feedback', authenticateToken, daybookFeedback.router);

// The launcher souls a session started by hand — the poll behind the `soul_launch_state` frame that
// pins each one in its own chat's rows (protected). Built out here for the same
// reason `dispatcher` is: its poll starts after `listen` and stops on shutdown.
const dispatchSouls = createDispatchSoulsModule({
    watchSubagentTranscripts: defineSubagentTranscriptWatch,
    readTranscript: readClaudeTranscriptBySessionId,
});
// The running sessions, sent as running_sessions_state whenever the answer changes; started after `listen` with the lanes below.
const runningSessions = createRunningSessionsLane();
app.use('/api/dispatch-souls', authenticateToken, dispatchSouls.router);

// Kaylee, the voice companion (protected): one conversation per account, beside every chat and tied to none.
// Built once here because her conversations are CLI processes this server must wind down first on shutdown,
// and she acts on chats through the same runtime gateway the chat socket uses, so an act of hers is the page's own.
// Built HERE, after the lanes above, because her reads go through the same readers the panels use, and those
// handles exist only on the module instances this file holds: the roadmap and dispatcher pictures, a card's
// text, the souls lane's launches, Cerberus's overview and the heal service, and the two doors her acts on his
// word, spoken or typed, go through (the dispatcher's `relay`, the souls lane's `resumeRun`). That is the house she is handed
// (`companion/house.ts`), the way she is handed the chat gateway. Nothing catches a request between her mount
// and the lanes', because she is mounted after them.
const companion = createCompanionModule({
  runtime: chatRuntime,
  house: {
    roadmap: roadmap.picture,
    dispatcher: dispatcher.picture,
    cardText: dispatcher.cardText,
    askOpen: dispatcher.askOpen,
    launches: dispatchSouls.launches,
    cerberus: cerberus.overview,
    heal: heal.service,
    relay: dispatcher.relay,
    resumeRun: dispatchSouls.resumeRun,
  },
  // A handover boot's sessions hold every push until the takeover: the retiring server may still be finishing her turn on the one conversation.
  awaitingTakeover: handover,
});
app.use('/api/companion', authenticateToken, companion.router);

// The estate map — every tracked file in the four crawled repos — and the watcher that rebuilds it
// when a repo's HEAD moves (protected; the map is the estate, and this app is reachable from a LAN).
// Built out here for the same reason again: its watcher starts after `listen` and stops on shutdown.
const universe = createUniverseModule();
app.use('/api/universe', authenticateToken, universe.router);

// The pass that gives a chat a name a person can say, riding every run's end (no route: the sidebar
// learns of a name from the same `session_upserted` frame every other change to a chat sends). Built
// out here for the same reason again: it subscribes after `listen` and is stopped on shutdown.
const chatNamer = createChatNamer();

app.use('/api/notifications', authenticateToken, notificationRoutes);
app.use('/api/ntfy/act', createNtfyActionRoutes({ runtime: chatRuntime })); // Public: ntfy buttons authenticate by signed token, not JWT.

// User API Routes (protected)
app.use('/api/user', authenticateToken, userRoutes);

// Plugins API Routes (protected)
app.use('/api/plugins', authenticateToken, pluginsRoutes);

// Browser MCP bridge API (local token protected)
app.use('/api/browser-use-mcp', browserUseMcpRoutes);

// Browser API Routes (protected)
app.use('/api/browser-use', authenticateToken, browserUseRoutes);

// Unified provider MCP routes (protected)
// Settles once this process holds the keepalive hosts: before `listen` on a plain boot, at the takeover
// on a handover boot (`soleServerDuties`).
let markRunsReadopted: () => void = () => {};
const whenRunsReadopted = new Promise<void>((resolve) => { markRunsReadopted = resolve; });
// The hosts a co-located node's warden holds come back when that warden's link does — after `listen`,
// which is when the gateway opens — so they are a second thing to wait for, resolved by the claim
// holder's link-up re-adoption (or at once when there is none to do).
let hostsReadopted = false;
void Promise.all([whenRunsReadopted, whenNodeSessionsReadopted()]).then(() => { hostsReadopted = true; });
// How long a retiring server lets a turn of Kaylee's finish before it stops her (operator ruling 2026-11-04: a restart that must happen
// mid-turn does not cut her off), and how long its exit may wait for her wind-down in all: the turn, the sentence still streaming when it ends
// (the HTTP drain's own bound), then her CLI's grace (5 s) with a second to spare.
// The supervisor's SIGKILL (`STOP_TIMEOUT_MS`, deploy/dev-supervisor/child.mjs, 75 s) covers COMPANION_STOP_BOUND_MS and the rest of the shutdown beside it.
const COMPANION_TURN_BOUND_MS = 60_000;
const COMPANION_STOP_BOUND_MS = COMPANION_TURN_BOUND_MS + HTTP_DRAIN_BOUND_MS + 6_000;
// The supervisor SIGKILLs a predecessor 75 s after its SIGTERM (`STOP_TIMEOUT_MS`, deploy/dev-supervisor/child.mjs), which
// follows this process's READY at once, and the re-adoption after the takeover measured under 0.4 s: past this, no takeover is
// coming. The window is that long because a predecessor lets a turn of Kaylee's finish before it exits (`COMPANION_TURN_BOUND_MS`),
// so the takeover can come up to ~70 s after READY; with no turn in flight it comes in about a second and the hold ends on it.
// A warden that has not linked by then is not coming soon either.
const RUNS_READOPTED_WAIT_MS = 76_000;
// A handover boot serves before its takeover — for as long as the predecessor drains (http-drain.ts) —
// and until then its run registry holds none of the keepalive runs (D-11): this read would tell every
// tab its live runs are idle, and the tab would drop their spinners and waiting marks. It waits for
// the re-adoption instead, and past the bound answers as it always did, so a takeover that never
// comes cannot hang the poll. The bound ends the hold for every poll after it too: a warden that is
// down would otherwise cost each poll the whole bound, for as long as it stays down.
app.use('/api/providers/sessions/running', (_req, _res, next) => {
    if (hostsReadopted) return next();
    // Once, never twice: a re-adoption landing after the bound must not run the route a second time.
    let released = false;
    const release = () => {
        if (released) return;
        released = true;
        clearTimeout(bound);
        next();
    };
    const bound = setTimeout(() => {
        hostsReadopted = true;
        release();
    }, RUNS_READOPTED_WAIT_MS);
    void Promise.all([whenRunsReadopted, whenNodeSessionsReadopted()]).then(release);
});
// What the `/ws` snapshot of which chats have a live session host waits behind: the same two events and the
// same bound as the hold above, so a handover boot never tells a page that no chat has a host while its
// predecessor drains — every live row would blink gray until the takeover's re-adoption. A function
// declaration so the gateway built near the top can name it; it reads the consts above only when called.
function whenHostsHeld(): Promise<void> {
    if (hostsReadopted) return Promise.resolve();
    return new Promise<void>((resolve) => {
        const bound = setTimeout(resolve, RUNS_READOPTED_WAIT_MS);
        void Promise.all([whenRunsReadopted, whenNodeSessionsReadopted()]).then(() => {
            clearTimeout(bound);
            resolve();
        });
    });
}
app.use('/api/providers', authenticateToken, providerRoutes);
app.use('/api/scheduled-messages', authenticateToken, scheduledMessagesRoutes);

// The cron registry the Schedules tab shows (protected): the sync's own table, plus the asking
// user's still-pending scheduled prompts read live. The guard rides THIS mount alone — never a
// prefix over `/api`, which would gate the intentionally public mounts declared below it.
app.use('/api/schedules', authenticateToken, createSchedulesModule());

// The Rules screen's lane (protected): the shelves' written rules, the doc store's rule rows and the hook manifest, read only
// but for the two removals. The guard rides this mount, as on schedules.
app.use('/api/rules', authenticateToken, createRulesModule());

// Agent API Routes (uses API key authentication)
app.use('/api/agent', agentRoutes);

app.use('/api/voice', authenticateToken, voiceRoutes);

// CloudCLI's own Gemini meter (protected): the signed-in account's spend on Google over a window and its switch per
// feature. The voice module hands in the keys an account holds, by digest and tail only.
const geminiMeter = createGeminiMeterModule({ heldKeysOf: heldGeminiKeys });
app.use('/api/gemini-meter', authenticateToken, geminiMeter.router);

// EVERY `/api` MOUNT IS ABOVE THIS LINE, so a request that reaches it named no lane at all: a route
// that has gone, or one that never existed. The SPA fallback at the bottom of this file would answer
// it with `index.html` and a 200, which reads to any caller as a route that exists and returned a
// page — so the "old lane is gone" check curls a 200 and learns nothing. It is a 404, in the API's
// own shape. Declared HERE, after the last mount and before the static files, because a prefix
// mounted earlier would swallow the routes declared after it.
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found', code: 'API_ROUTE_NOT_FOUND' });
});

// Serve public files (like api-docs.html)
app.use(express.static(path.join(APP_ROOT, 'public')));

// Static files served after API routes
// Add cache control: HTML files should not be cached, but assets can be cached
app.use(express.static(path.join(APP_ROOT, 'dist'), {
    setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
            // Prevent HTML caching to avoid service worker issues after builds
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
        } else if (filePath.match(/\.(js|css|woff2?|ttf|eot|svg|png|jpg|jpeg|gif|ico)$/)) {
            // Cache static assets for 1 year (they have hashed names)
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
    }
}));

// API Routes (protected)
// /api/config endpoint removed - no longer needed
// Frontend now uses window.location for WebSocket URLs

// Chat uploads live under /api/assets (server/modules/assets), which stores
// images and general files in the global ~/.cloudcli/assets folder.

// Serve React app for all other routes (excluding static files)
app.get('*', (req, res) => {
    // Skip requests for static assets (files with extensions)
    if (path.extname(req.path)) {
        return res.status(404).send('Not found');
    }

    // Only serve index.html for HTML routes, not for static assets
    // Static assets should already be handled by express.static middleware above
    const indexPath = path.join(APP_ROOT, 'dist', 'index.html');

    // Check if dist/index.html exists (production build available)
    if (fs.existsSync(indexPath)) {
        // Set no-cache headers for HTML to prevent service worker issues
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        res.sendFile(indexPath);
    } else {
        // In development, redirect to Vite dev server only if dist doesn't exist
        const redirectHost = getConnectableHost(req.hostname);
        res.redirect(`${req.protocol}://${redirectHost}:${VITE_PORT}`);
    }
});

/**
 * body-parser's own verdict on a request it refused, or null when this is not that kind of error.
 *
 * A body that cannot be parsed is the CLIENT's mistake, and the library says so in the error it
 * throws — `type: 'entity.parse.failed'` (or `'entity.too.large'` past the limit), with the status
 * the answer should carry. Without this the branch below reports every such request as a server fault
 * and dumps a raw stack per attempt (measured 2026-09-28: a truncated JSON body answered
 * `500 INTERNAL_ERROR` on both `/api/claude-updates` actions).
 */
function requestBodyRefusal(error: unknown): { status: number; message: string } | null {
  if (typeof error !== 'object' || error === null) return null;
  const shape = error as { type?: unknown; statusCode?: unknown };
  if (shape.type !== 'entity.parse.failed' && shape.type !== 'entity.too.large') return null;
  const status = typeof shape.statusCode === 'number' && shape.statusCode >= 400 ? shape.statusCode : 400;
  const message =
    shape.type === 'entity.too.large'
      ? 'the request body is larger than this server reads'
      : 'the request body is not valid JSON';
  return { status, message };
}

// global error middleware must be last
app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  const bodyRefusal = requestBodyRefusal(err);
  if (bodyRefusal !== null) {
    // One line, never the stack: nothing here is broken. `/api/claude-updates` answers every refusal
    // in its own shape (`{ error, message }`, the one its routes use), and a body the parser could not
    // read is the same kind of answer, so it keeps that shape there; every other route keeps the
    // app's envelope.
    console.warn(`[http] ${req.method} ${req.path} → ${bodyRefusal.status} (${bodyRefusal.message})`);
    return res.status(bodyRefusal.status).json(
      req.path.startsWith('/api/claude-updates')
        ? { error: 'bad-request', message: bodyRefusal.message }
        : { success: false, error: { code: 'BAD_REQUEST', message: bodyRefusal.message } },
    );
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
  }

  console.error(err);

  return res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    },
  });
});

const SERVER_PORT = Number.parseInt(process.env.SERVER_PORT || '3001', 10);
const HOST = process.env.HOST || '0.0.0.0';
const DISPLAY_HOST = getConnectableHost(HOST);
const VITE_PORT = process.env.VITE_PORT || 5173;
// `CLOUDCLI_LOCAL_SERVER_MARKER` points a PROBE server's marker at a scratch path. Without it a probe
// on another port overwrites the operator's marker at boot and deletes it at shutdown — its remover
// keys on its own pid, which the operator's backup never carries (measured 2026-09-18, three times).
const LOCAL_SERVER_MARKER_PATH =
    process.env.CLOUDCLI_LOCAL_SERVER_MARKER || path.join(os.homedir(), '.cloudcli', 'local-server.json');

function getErrorCode(error: unknown): string | undefined {
    if (typeof error !== 'object' || error === null || !('code' in error)) {
        return undefined;
    }
    return String(error.code);
}

function getErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

async function writeLocalServerMarker() {
    const marker = {
        pid: process.pid,
        host: HOST,
        port: Number.parseInt(String(SERVER_PORT), 10),
        url: `http://${DISPLAY_HOST}:${SERVER_PORT}`,
        installMode,
        appRoot: APP_ROOT,
        updatedAt: new Date().toISOString(),
    };

    await fsPromises.mkdir(path.dirname(LOCAL_SERVER_MARKER_PATH), { recursive: true });
    await fsPromises.writeFile(LOCAL_SERVER_MARKER_PATH, JSON.stringify(marker, null, 2), 'utf8');
}

async function removeLocalServerMarker() {
    try {
        const raw = await fsPromises.readFile(LOCAL_SERVER_MARKER_PATH, 'utf8');
        const marker = JSON.parse(raw);
        if (marker.pid && marker.pid !== process.pid) return;
    } catch (error) {
        if (getErrorCode(error) === 'ENOENT') return;
    }

    try {
        await fsPromises.unlink(LOCAL_SERVER_MARKER_PATH);
    } catch (error) {
        if (getErrorCode(error) !== 'ENOENT') {
            console.warn('[WARN] Could not remove local server marker:', getErrorMessage(error));
        }
    }
}

// Once, never twice: readoptKeepaliveSessions is not idempotent — a second pass re-connects the
// hosts it already holds and severs the sockets the first pass adopted.
let soleServerDutiesRan = false;

/** The duties only the sole server on the port may perform; a handover boot waits for takeover. */
async function soleServerDuties() {
    if (soleServerDutiesRan) return;
    soleServerDutiesRan = true;
    try { // D-11: a browser that subscribes before this ran reads a live keepalive session as idle
        const keepalive = await readoptKeepaliveSessions({ runtime: chatRuntime, supervised, models: providerModelsService });
        // "swept" here is DEAD HOST FILES, not the version sweep: an idle host retired by the boot's
        // version test logs its own `retiring idle host …` line and is not counted in this one.
        console.log(`[keepalive] re-adopted ${keepalive.readopted} host(s), swept ${keepalive.swept} dead host file(s)`);
    } catch (error) { console.error('[keepalive] re-adopt failed (continuing):', getErrorMessage(error)); }
    markRunsReadopted();
    // A chat that falls asleep unpinned is closed from here on, however its last host ended. Armed after the re-adoption
    // above and never before it: a host the boot retires, re-binds or finds gone is a reconcile, not a chat sleeping. A host
    // that loses its socket while this server shuts down is not heard either (`isApiExiting`, session-auto-close.service.ts).
    startSessionAutoClose();
    // Sends anything that came due while the server was not running, then keeps polling.
    initializeScheduledMessageDispatcher(chatRuntime, tellDraftsChanged);
    // Start server-side plugin processes for enabled plugins
    startEnabledPluginServers().catch(err => {
        console.error('[Plugins] Error during startup:', err.message);
    });
    // The Claude update pipeline's reconciler: the half of a job that belongs to whichever process
    // holds the port. Armed here rather than at module build because a job is only finished by a
    // serving API — `isListening()` is what a pass waits for — and here rather than in `listen`
    // because on a handover this is the line the takeover runs, which is the moment the job's answer
    // becomes knowable.
    claudeUpdates.startReconciler();
    // Center's own three checks and the store's daily prune: rows only the serving process may write.
    cerberus.soleDuties();
    // The words of his that her last process was given and never answered are said to her again. The predecessor of a
    // handover may be answering the same words until it is gone, and two processes must not both say them to her.
    companion.resendUnanswered();
}

// Stops the stall watchdog on shutdown. Assigned inside the `listen` callback that
// starts it, named out here because the shutdown path below has to reach it — the
// same reason `dispatcher` is built at module scope.
let stopRunStallWatchdog: (() => void) | null = null;

// Unsubscribes the notification history on shutdown. Assigned inside the `listen` callback that starts it,
// named out here for the same reason as the watchdog's.
let stopNotificationHistory: (() => void) | null = null;

// Initialize database and start server
async function startServer() {
    try {
        // The transcript engine's resident starts with the server, never on import of its door.
        startTranscriptEngine();

        // Initialize authentication database
        await initializeDatabase();

        // Configure Web Push (VAPID keys)
        configureWebPush();

        // Check if running in production mode (dist folder exists)
        const distIndexPath = path.join(APP_ROOT, 'dist', 'index.html');
        const isProduction = fs.existsSync(distIndexPath);

        // Log Claude implementation mode
        console.log(`${terminalTextStyles.info('[INFO]')} Using Claude Agents SDK for Claude integration`);
        console.log('');

        if (isProduction) {
            console.log(`${terminalTextStyles.info('[INFO]')} To run in production mode, go to http://${DISPLAY_HOST}:${SERVER_PORT}`);
        }

        console.log(`${terminalTextStyles.info('[INFO]')} To run in development mode with hot-module replacement, go to http://${DISPLAY_HOST}:${VITE_PORT}`);
   
        if (!handover) await soleServerDuties();
        else console.log('[keepalive] re-adoption deferred until the previous server exits (handover boot)');
        server.listen({ port: SERVER_PORT, host: HOST, reusePort: supervised }, async () => {
            // The fleet's health: the store, the center key and the warden gateway, opened here
            // because the gateway is a second listener and this boot has only now begun serving.
            // It runs BEFORE READY, because the supervisor retires the predecessor on READY: the
            // successor's gateway then binds beside the retiring one under `reusePort`, as center
            // D3 and D12 promised, and the gateway's address is never unbound across a handover.
            // Never rejects — a failure is logged and the API keeps serving. The race bounds the wait
            // for the gateway's bind: past 3 s READY goes out and only the old gap returns. What
            // `start()` does before the bind (store, key, seeds, registrations) is synchronous and
            // nothing cuts it, so a store that blocks there holds READY for as long as it blocks.
            await Promise.race([cerberus.start(), delay(3_000)]);
            signalReady();
            // The picture is told right after READY and on every change: the supervisor holds a save while it is busy.
            if (supervised) restartHold.tell(reportHold);
            const appInstallPath = APP_ROOT;
            await writeLocalServerMarker().catch((error) => {
                console.warn('[WARN] Could not write local server marker:', error.message);
            });

            console.log('');
            console.log(terminalTextStyles.dim('═'.repeat(63)));
            console.log(`  ${terminalTextStyles.bright('CloudCLI Server - Ready')}`);
            console.log(terminalTextStyles.dim('═'.repeat(63)));
            console.log('');
            console.log(`${terminalTextStyles.info('[INFO]')} Server URL:  ${terminalTextStyles.bright('http://' + DISPLAY_HOST + ':' + SERVER_PORT)}`);
            console.log(`${terminalTextStyles.info('[INFO]')} Installed at: ${terminalTextStyles.dim(appInstallPath)}`);
            console.log(`${terminalTextStyles.tip('[TIP]')}  Run "cloudcli status" for full configuration details`);
            console.log('');

            // Start watching the projects folder for changes
            await initializeSessionsWatcher();

            // The dispatcher's plans, read off its own command and broadcast after `listen`,
            // because the frames are for sockets this server is only now able to accept.
            // The store watch is armed first, so a write that lands while either lane takes its first
            // reading is a poke the lane remembers and not a change nobody saw.
            dispatcherStoreWatch.start();
            dispatcher.start();
            roadmap.start();
            rnd.start();
            testSuite.start();
            arete.start();
            housekeeping.start();
            kanbanDispatch.start();

            // The Claude update check: armed here rather than at module build, because its first
            // tick writes a file and asks the registry, and a boot that never got this far has no
            // business doing either.
            claudeUpdates.start();

            // The launcher souls, read off their own state root and broadcast the same way.
            dispatchSouls.start();

            // The running sessions, read again on each run change, watcher flush, launcher change and notification.
            runningSessions.start();

            // The estate's HEADs, watched so a commit is what announces the next map.
            universe.start();

            // Watch live runs for silence. Same placement and the same reason: the
            // notification it sends is about runs this server is now able to host.
            stopRunStallWatchdog = startRunStallWatchdog({ approvals: providerRuntimeService });

            // Keep what the house tells him: one row per notification the orchestrator is handed, written
            // at its listener seam before any push gate. Same placement: the events it hears are raised by
            // the runs and lanes this server is now able to host, and nothing polls for them.
            stopNotificationHistory = startNotificationHistory();

            // Name chats at their runs' ends. Same placement: a name is written, and announced to the
            // sockets this server is only now able to accept.
            chatNamer.start();
        });
        if (handover) {
            // Busy from READY until its duties are done: until they re-adopt the chat runs and re-say Kaylee's words this boot's
            // picture is empty, and a save asked about at that empty instant would restart it straight after its takeover.
            restartHold.takingOver(true);
            onTakeover(async () => {
                try { await soleServerDuties(); } finally { restartHold.takingOver(false); }
            });
        }

        // Clean up plugin processes on shutdown
        const shutdownRuntimeServices = async () => {
            // Her conversations are told first: each is a CLI process on the subscription, and a message that lands once
            // this has run is refused (a 503) rather than waking one nothing would end. A turn of hers in flight is let to
            // finish (COMPANION_TURN_BOUND_MS), and the sentences it speaks keep reaching the page over its open socket; the one
            // still streaming when the turn ends is let to finish too (HTTP_DRAIN_BOUND_MS). The rest of the shutdown runs BESIDE
            // that wait and not behind it; only the exit below waits for her (bounded).
            const herWindDown = companion.stop(COMPANION_TURN_BOUND_MS, HTTP_DRAIN_BOUND_MS).catch((err: unknown) => {
                console.error('[Companion] Error winding her conversations down during shutdown:', getErrorMessage(err));
            });
            // The auto-run rule, the running diagnoses, the self-checks, the prune and the gateway's
            // accepting stop before anything else: a tick, a fix or a new warden link on a process that
            // is leaving would only meet its successor's.
            cerberus.stop();
            // Stop accepting first and close idle sockets; websockets stay open until the exit (http-drain.ts).
            const drained = drainHttpServer();
            // An event stream (the upload runs' feed) never finishes by itself, so the drain would wait out its whole bound for
            // it, and the successor's takeover with it. Ended here, its browser dials the successor and the drain is over as
            // soon as the last response has closed.
            endOpenEventStreams();
            // Both start new work — a watcher-driven DB sync, a queued send — and the successor
            // already runs its own; neither may keep going on a process that is leaving.
            closeSessionsWatcher().catch((err: unknown) => {
                console.error('[Sessions] Error closing session watchers during shutdown:', getErrorMessage(err));
            });
            closeScheduledMessageDispatcher();
            // Custom compaction's idle deadlines and pending wakes start a summarizer verb and a seed append: a
            // process that is leaving must not begin one, nor leave a verb it started behind.
            stopChatCompaction();
            dispatcher.stop();
            roadmap.stop();
            rnd.stop();
            testSuite.stop();
            arete.stop();
            housekeeping.stop();
            kanbanDispatch.stop();
            dispatcherStoreWatch.stop();
            claudeUpdates.stop();
            dispatchSouls.stop();
            runningSessions.stop();
            universe.stop();
            stopRunStallWatchdog?.();
            stopNotificationHistory?.();
            // A pass in flight holds a Haiku child; it ends here, ahead of the exit that would orphan it.
            await chatNamer.stop();
            // Requests already running finish before anything they may still need is torn down, and
            // before the keepalive hosts are released: the successor takes them over only once this
            // process has exited, so a request here may still be starting a turn on one.
            await drained;
            try {
                await browserUseService.stopAllSessions();
            } catch (err) {
                console.error('[Browser] Error stopping sessions during shutdown:', getErrorMessage(err));
            }
            try {
                await stopAllPlugins();
            } catch (err) {
                console.error('[Plugins] Error stopping plugins during shutdown:', getErrorMessage(err));
            }
            // Everything else is stopped: only her turn, when one is still running, keeps this process (and so the successor's
            // takeover) waiting. Bounded: her turn bound, the sentence still streaming, then the CLI's grace (5 s) to end the process it was left with.
            await Promise.race([herWindDown, delay(COMPANION_STOP_BOUND_MS, undefined, { ref: false })]);
            try {
                releaseKeepaliveOwnership();
                await removeLocalServerMarker();
            } catch (err) {
                console.error('[Local Server] Error removing server marker during shutdown:', getErrorMessage(err));
            }
            process.exit(0);
        };
        process.on('SIGTERM', () => void shutdownRuntimeServices());
        process.on('SIGINT', () => void shutdownRuntimeServices());
    } catch (error) {
        console.error('[ERROR] Failed to start server:', error);
        process.exit(1);
    }
}

startServer();
