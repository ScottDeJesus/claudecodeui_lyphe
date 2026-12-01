export { WS_OPEN_STATE, connectedClients } from './services/websocket-state.service.js';
// Consumed by the companion module's store (every frame it emits reaches this account's pages and no
// one else's) and its alert feed (which asks whether any page of the account is there to hear it).
export { broadcastToAll, sendToUser, isUserConnected } from './services/websocket-state.service.js';
// Consumed by the companion module's tools: `stop_session` is the page's own stop and `answer_session`
// the page's own permission answer, so a stop or an answer from her is the same act as from the chat.
export { abortChatRun, answerChatPermission } from './services/chat-run-verbs.service.js';
// Consumed by the companion module's send verb: a brief sent to a chat that is working is folded into the turn running
// now (`send_to_session` and the draft card's Send steer), with its echo written onto that run's stream.
export { steerChatRun } from './services/chat-run-verbs.service.js';
export { createWebSocketServer } from './services/websocket-server.service.js';
// Consumed by the cerberus module's `warden-link.ts`: every warden socket is pinged every 30 s and a
// half-open one terminated, the same keep-alive the browser gateway's sockets get.
export { attachWebSocketHeartbeat } from './services/websocket-server.service.js';
export { chatRunRegistry } from './services/chat-run-registry.service.js';
// laneWatch: used by a module that tails something only while a socket watches it (the subagent transcript tail).
export { laneWatch } from './services/lane-watch.service.js';
// Consumed by the providers module's sessions watcher, which announces the
// sessions it (re)indexed from disk through the same builder the chat gateway
// uses, so both paths put the identical delta on the wire.
export { broadcastSessionUpserted, broadcastSessionUpsertedBatch } from './services/session-upsert-broadcast.service.js';
// onSessionUpserted: used by the companion module's station hint, which hears every session the broadcaster announces
// (a rename, a new chat, a re-index) and tells the station a chat changed.
export { onSessionUpserted } from './services/session-upsert-broadcast.service.js';
// broadcastSessionArchiveChanged: used by the providers module — the close and the reopen of a chat, and the sleep-time
// auto-close — so every open sidebar loses or regains the chat at once (an archived row sends no `session_upserted`).
export { broadcastSessionArchiveChanged } from './services/session-archive-broadcast.service.js';
// runDetachedChatTurn: used by the scheduled-messages dispatcher, the companion's send, auto-compaction and keepalive
// re-adoption to run a turn with no socket to report errors on; the tabs that have the session open join the run.
export { runDetachedChatTurn } from './services/chat-websocket.service.js';
// Started once by the server entrypoint after `listen`: the registry owns runs,
// so the check for one that has gone silent lives beside it.
export { startRunStallWatchdog } from './services/run-stall-watchdog.service.js';
export type { ProviderRuntimeGateway } from './services/chat-websocket.service.js';
export type { SessionChoiceRecorder } from './services/chat-websocket.service.js';
