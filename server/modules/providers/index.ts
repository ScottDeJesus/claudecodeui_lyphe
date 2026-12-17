export { sessionSynchronizerService } from './services/session-synchronizer.service.js';
export { providerSkillsService } from './services/skills.service.js';
export { providerMcpService } from './services/mcp.service.js';
export { providerRuntimeService } from './services/provider-runtime.service.js';

// providerModelsService: used by Commands to list models and resolve the active session model.
export { providerModelsService } from './services/provider-models.service.js';
export { providerTokenUsageService } from './services/provider-token-usage.service.js';

// readClaudeCommandCatalog: used by Commands to list the command set the installed Claude CLI
// advertises to every SDK client, for the chat palette's Claude Code group.
export { readClaudeCommandCatalog } from './list/claude/claude-command-catalog.js';

// readClaudeModelsDefinition: used by the companion module's picture to label her model picker from the installed
// Claude CLI's own catalog ("Sonnet 5.5"), so a label names the generation the CLI runs and goes stale with no release.
export { readClaudeModelsDefinition } from './list/claude/claude-model-catalog.js';

// CLAUDE_MODEL_VALUE_BY_ALIAS, ClaudeModelAlias, readAccountDefaultModelAlias: used by the companion module's
// `send_to_session` / `create_session`: their `model` offers the house's model names (the table's keys) and carries the value
// a chat runs on (the table's value); left out for a new chat, the chat runs on the account's default model.
export { CLAUDE_MODEL_VALUE_BY_ALIAS, leanModelAllowed, leanServesModel } from './list/claude/claude-model-options.js';
export type { ClaudeModelAlias } from './list/claude/claude-model-options.js';
export { readAccountDefaultModelAlias } from './list/claude/claude-account-default-model.js';

// buildClaudeToolPermissionEntry: used by the companion module's `answer_session`, which answers "always" with the
// entry the runtime's grammar matcher accepts for the ask — the same string the chat page's "Allow and remember" writes.
export { buildClaudeToolPermissionEntry } from './list/claude/claude-tool-permission-entry.js';

// MCP_ELICITATION_TOOL_NAME: used by the companion module's ask lanes (`answer_session`, `pending_ask`, the station's asks). An MCP
// server's request for input waits in the pending list under this name, but it is a form for him to fill in the chat and no tool
// permission to allow, so those lanes must tell it from one.
export { MCP_ELICITATION_TOOL_NAME } from './list/claude/claude-elicitation.js';

// launchAccountEnv: used by the Cerberus diagnosis agent and its summary audit, whose own CLI starts
// ride the account the house chose exactly as a chat's process does.
export { launchAccountEnv } from './list/claude/claude-launch-account.js';

// renewSavedLogin: used by the accounts module's usage meter, which reads usage with the pass in the saved login's
// credentials file and calls this when that pass has expired — only a CLI run on the login renews it, and no chat here
// rides it. The verb starts `claude auth status` on the file and answers whether the pass is live afterwards.
export { renewSavedLogin } from './list/claude/claude-login-renewal.js';

// diagnoseProjectFolder: used by the projects module's list to mark a project whose folder is gone,
// with the same test the Claude run's pre-flight refuses a start by — one folder test, not two.
export { diagnoseProjectFolder } from './list/claude/claude-project-folder.js';

// sessionsService: used by the websocket module's chat gateway to resolve an
// edited message's resume point, which only the providers module can read.
export { sessionsService } from './services/sessions.service.js';

// buildCloudCliSessionName: used by the chat-names module, which reads a label still equal to a new chat's starting name
// (its first message's first four words, or "Untitled Session") as a placeholder to be named, not a label to keep or replace.
export { buildCloudCliSessionName } from './services/sessions.service.js';

// sessionUserStateService: used by the companion module's `pin_session`, which pins a chat through the very write the sidebar's
// Pin item makes (`PUT /sessions/:sessionId/pinned`), so a pin from her and one from his hand leave the same mark.
export { sessionUserStateService } from './services/session-user-state.service.js';

export { initializeSessionsWatcher } from './services/sessions-watcher.service.js';

// createRunningSessionsLane: used by server/index.ts, which starts it after `listen` and stops it on shutdown; it sends
// `running_sessions_state` to every open socket whenever the running-sessions answer changes.
export { createRunningSessionsLane } from './services/running-sessions.lane.js';
export { closeSessionsWatcher } from './services/sessions-watcher.service.js';

// onSessionsFlushed: used by the deepseek module, whose usage hint tells every tab that a transcript moved
// (the DeepSeek ledger's own hook decides which transcripts it counts; Node does not filter).
export { onSessionsFlushed } from './services/sessions-watcher.service.js';

// subscribeTranscriptFeed: the transcript feed's door — every add, change and unlink of a provider transcript the sessions
// watcher sees, with its size and the size known before it. The session index is its first subscriber.
export { subscribeTranscriptFeed } from './services/transcript-feed.service.js';
export type { TranscriptFileEvent, TranscriptFeedListener } from './services/transcript-feed.service.js';

// readoptKeepaliveSessions: used by server/index.ts to give every CLI that outlived
// the API its registry run back, before the server starts listening (D-11).
export { readoptKeepaliveSessions, releaseKeepaliveOwnership } from './list/claude/session-host/index.js';

// whenNodeSessionsReadopted: used by server/index.ts beside the boot re-adoption, so the running-sessions
// read waits for a co-located node's hosts to be handed back (they can only be once its warden links).
export { whenNodeSessionsReadopted } from './list/claude/session-host/index.js';

// busyReason, listLiveHosts: used by the claude-activity module to ask every live Claude session host
// the one question the idle sweep asks — is a turn or background work in flight? — and to know which
// `claude` processes on the box are a host's own CLI.
export { busyReason, listLiveHosts } from './list/claude/session-host/index.js';

// listColocatedNodeHosts, refreshColocatedNodeHosts: used by the same module for the hosts a co-located
// node's warden holds — their CLIs are this machine's `claude` processes too.
export { listColocatedNodeHosts, refreshColocatedNodeHosts } from './list/claude/session-host/index.js';
// isRemoteNode: used by tool sets, so the view and the switch judge a chat's node by the launch's own rule.
export { isRemoteNode } from './list/claude/session-host/index.js';
export type { LiveHost } from './list/claude/session-host/index.js';

// sessionHostLivenessSnapshot: used by the websocket module's chat gateway, which sends it to every socket as it
// connects — the chats that have a live session host — so a page starts from the truth and the pushed changes
// (host-liveness.ts) keep it there.
export { sessionHostLivenessSnapshot } from './list/claude/session-host/index.js';

// onHostLivenessChanged: used by the companion module's station hint, which hears a chat gain or lose its last live host
// (the `live` and `asleep` pushes, never the snapshot) and tells the station a chat changed.
export { onHostLivenessChanged } from './list/claude/session-host/index.js';

// startSessionAutoClose: used by server/index.ts, which arms it once the boot's re-adoption has handed every surviving host back —
// from then on a chat that falls asleep unpinned, not working and not waiting on him is closed.
export { startSessionAutoClose } from './services/session-auto-close.service.js';

// readClaudeTranscriptBySessionId: used by the dispatch-souls module to read a launched soul's own
// Claude transcript from the session id its launch recorded. A soul has no app session row, so its
// provider session id is the only handle on the file, and this module is the one that knows where
// Claude keeps it.
export { readClaudeTranscriptBySessionId } from './list/claude/claude-transcript-activity.js';

// registerPermissionGateway: used by the dispatcher module so a phone's tap on a plan's prompt goes
// through the same doors a tool approval uses (an answer, a recall). It lists NOTHING: a plan's prompt
// is pending in no chat, so no chat lists it and no sidebar dot marks it.
export { registerPermissionGateway } from './provider.registry.js';

// defineSubagentTranscriptWatch: used by the dispatch-souls module, which hands in where a launch's record directory is,
// so the `subagent_transcript` lane tails a soul's transcript as it tails an agent's.
export { defineSubagentTranscriptWatch } from './services/subagent-transcript-watch.service.js';
