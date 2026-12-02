<!-- docstore export; edit rows with docstore write, never this file -->

## MAN-727 — websocket

The server-side WebSocket gateway: chat streaming on `/ws`, interactive terminals on `/shell` and plugin passthrough on `/plugin-ws/:pluginName` — small services behind a barrel index, exporting the shared ws server, the client registry and the session_upserted broadcasters.

governs: /home/lyphe/.claude/claudecodeui_lyphe/server/modules/websocket/

## MAN-709 — WebSocket Module
section: README/000

This module owns the server-side WebSocket gateway used by:

1. Chat streaming (`/ws`)
2. Interactive terminal sessions (`/shell`)
3. Plugin WebSocket passthrough (`/plugin-ws/:pluginName`)

It is intentionally structured as **small services** plus a **barrel export** in `index.ts`.

## MAN-710 — Public API
section: README/001 Public API

`server/modules/websocket/index.ts` exports:

1. `createWebSocketServer(server, dependencies)`
Creates and wires the shared `ws` server.
2. `connectedClients` and `WS_OPEN_STATE`
Shared chat client registry and open-state constant used by other modules.
3. `chatRunRegistry`
Live-run registry; the providers module's `sessionsService` reads it for `listRunningSessions`. `chatRunRegistry.onRunChanged(listener)` is its listener set for a run changing (MAN-712) and answers the unsubscribe; the companion module's station hint hears it (MAN-9257).
4. `broadcastSessionUpserted`, `broadcastSessionUpsertedBatch` and `onSessionUpserted`
The `session_upserted` delta builders; the providers module's sessions watcher fans its re-indexed rows out through them. `onSessionUpserted(listener)` subscribes to them and answers the unsubscribe: the listener is called with the app session id once per `session_upserted` event that goes out (a rename, a new chat, a re-index), each on its own try (one that throws is logged and the rest still hear it). A listener set and nothing else. Consumed by the companion module's station hint (MAN-9257).
5. `runDetachedChatTurn` (and the `ProviderRuntimeGateway` type)
Runs one chat turn with no socket attached. Its dependencies are `DetachedTurnDependencies`: the gateway's plus `models` (a `SessionChoiceRecorder`), which every caller passes. Callers: the scheduled-messages dispatcher (a scheduled message, the queued follow-up), the companion's send, auto-compaction, and keepalive re-adoption (`session-host/readopt-host.ts`, where the boot and a node's link-up both end), which gives each CLI that outlived the API its run back (`beforeRun` exists for that caller — it settles a run whose turn already finished before the provider is asked for anything). All compose it rather than re-implementing the dispatch, which is what keeps the session row lookup, the busy check and the run-completion safety net in one place. A run with no socket joins every tab that has its session open before the provider is asked (MAN-311). `echoUserMessage` writes the caller's content onto the run's stream as a user echo; the dispatcher sets it for a scheduled message and for a queued follow-up without attachments.
6. `sendToUser(userId, payload)`, `broadcastToAll(payload)` and `isUserConnected(userId)`
Per-account reach into the open `/ws` sockets (`websocket-state.service.ts`). `sendToUser` puts one JSON frame on every open socket of that account and no other's; `isUserConnected` answers whether any is open. Ids compare as strings, so a number id and a string id are the same account. `broadcastToAll` is the door for a frame that names no account: one serialisation, sent to every open socket; a send that throws is logged and skipped (MAN-723). Consumed by the companion module's store (her frames) and alert feed (nothing to say to an absent page).
7. `abortChatRun(sessionId, dependencies)` and `answerChatPermission(requestId, decision, dependencies)`
The page's own stop and tool-approval answer as callable verbs (`chat-run-verbs.service.ts`), so a stop or an answer from the companion's `stop_session` / `answer_session` is the same act as from the chat. `abortChatRun` answers `'stopped'` or `'not_running'` and ends only the run it read (`completeRunIfCurrent`), never a successor started meanwhile. With no running run it asks the runtime whether the chat's process is mid-turn (a missed steer's turn, a background task's wake-up: turns no run is registered for) and stops that (`abortUnregisteredTurn`); a chat busy only with background work is `'not_running'`. `steerChatRun(sessionId, content, echo, dependencies)` folds a message into the run's turn and writes `echo` onto that run's writer after a fold (MAN-9068). `answerChatPermission` answers `void`: an unknown or already-settled `requestId` is silent, so a caller that must report success reads `getPendingApprovalsForSession` first.
8. `laneWatch`
Lanes a socket watches by key (`define`, `handle`, `drop`, `sockets`); the providers module's subagent transcript tail defines one (MAN-10291).
9. `startRunStallWatchdog({ approvals })`
Starts the sweep that turns a silent run into one `session.stuck` notification, and returns the function that stops it. Takes `{ approvals }`, the providers' runtime service (`getPendingApprovalsForSession`), handed in by `server/index.ts`. Called once by `server/index.ts` inside the `listen` callback and stopped on shutdown, for the same reason the plan runner is: the notification is about runs this process is only now able to host. It lives in this module because the registry it reads owns runs — no provider knows it exists. What counts as silence, and which runs are deliberately never announced, is [docs/MANUAL.md (notifications)](../../../docs/MANUAL.md) §"A silent run is noticed from outside".

governs: /home/lyphe/.claude/claudecodeui_lyphe/server/index.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/websocket/index.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/websocket/services/chat-run-verbs.service.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/websocket/services/websocket-state.service.ts

## MAN-711 — Why Dependency Injection Is Used
section: README/002 Why Dependency Injection Is Used

The module receives runtime-specific functions from `server/index.ts` instead of importing legacy runtime files directly.

Benefits:

1. Keeps module boundaries clean (`server/modules/*` architecture rule).
2. Makes each service easier to test in isolation.
3. Keeps WebSocket transport concerns separate from provider runtime concerns.

governs: /home/lyphe/.claude/claudecodeui_lyphe/server/index.ts

## MAN-712 — Service Map
section: README/003 Service Map

| File | Responsibility |
|---|---|
| `services/websocket-server.service.ts` | Creates `WebSocketServer`, binds `verifyClient`, routes connection by pathname |
| `services/websocket-auth.service.ts` | Authenticates upgrade requests and attaches `request.user` |
| `services/chat-websocket.service.ts` | Handles the `/ws` chat protocol (`chat.send` / `chat.edit-send` / `chat.steer` / `chat.abort` / `chat.subscribe` / `chat.permission-response` / `chat.presence` / `chat.ping`). `chat.abort` and `chat.permission-response` parse the frame and call `abortChatRun` / `answerChatPermission`; a detached turn that interrupts the run in its way calls `abortChatRun` too. `chat.steer` reads the verified attachments with the same `readVerifiedAttachments` a send uses and calls `steerChatTurn`. `handleChatConnection` registers the socket's account (`registerSocketUser`) whenever the upgrade request names one. `chat.presence` is `{ sessionId, visible, clientId?, focused?, view? }`: `handleChatPresence` reads `clientId` as a string of 1 to 200 characters, `focused` as a boolean and hands `view` (the station's focus) to `markPresence`, which keeps it only when whole (MAN-9057). A visible `chat.presence` also marks that session read when it was unread, and broadcasts `session_upserted` only when a row changed. A socket that connects is sent one `session_host_liveness` snapshot (`sessionHostLivenessSnapshot()`, built when sent) after `whenHostsReadopted` resolves; `handleChatConnection` takes that wait as `ChatConnectionDependencies`, a run's exported `ChatWebSocketDependencies` plus it (session-host MAN-8122) |
| `services/chat-run-verbs.service.ts` | `abortChatRun(sessionId, dependencies)` → `'stopped'` / `'not_running'`, ends only the run it read via `completeRunIfCurrent` (no running run: a process mid-turn is stopped through the runtime); `answerChatPermission(requestId, decision, dependencies)` → `void`; `steerChatRun(sessionId, content, echo, dependencies)` → `'folded'` / `'not_running'` (the companion's door: it draws its own echo row); `steerChatTurn(sessionId, { content, messageId, images, files }, dependencies)` → `'folded'` / `'not_running'` (the composer's `chat.steer`: it writes nothing to the run's stream, because the CLI's echo of the message under `messageId` is the live row, MAN-9068). Callers: the `/ws` handlers and the companion module |
| `services/chat-session-audience.service.ts` | Which gateway sockets have a chat session open (`sessionsOpenBySocket`, a `WeakMap`): `markSocketSubscribed` (`chat.subscribe` adds), `markSocketShowing` (a chat view's `chat.presence` replaces), `joinOpenTabsToRun` (called through `chatRunRegistry.joinOpenTabs` by `dispatchRun` for a run with no socket, after its `beforeRun` hook and while the run still runs: every open tab of the session is sent the `chat_subscribed` ack with `isProcessing: true` and the events written so far, then joins the run's audience), and `echoUserMessageOnRun` (the user's words written onto a detached run's stream, for `runDetachedChatTurn`'s `echoUserMessage`) |
| `services/chat-run-registry.service.ts` | Tracks live provider runs per app session id: seq numbering, event replay buffer, provider-id mapping, completion state, and `lastEventAt` — the silence clock every recorded event resets. On the terminal `complete` it stamps `last_completed_at` once per run end (and `last_read_at` with it when the chat is on screen), then broadcasts `session_upserted` — except for a re-adopted run whose last turn end its host journal shows was already recorded (`completeRunIfCurrent(..., { alreadyRecorded: true })`, decided in `session-host/readopt-host.ts`), which closes without stamping. `onRunChanged(listener)` hands each listener `(appSessionId, { states })` at a run's start (`states: true`) and after each event the run records (`true` for `complete`, `permission_request`, `permission_resolved` and `permission_cancelled`, `false` for the rest): the station's hint coalesces them (MAN-9257). `onRunCompleted(listener)` hands each listener `(appSessionId, { aborted, alreadyRecorded })`, `alreadyRecorded` true for exactly the run that closes without stamping: the dispatcher and `focus-feed` read `aborted`, `node-readopt` the session id alone; the chat namer (MAN-9067) skips both |
| `services/chat-session-writer.service.ts` | Gateway writer handed to provider runtimes: remaps provider session ids to app ids, swallows `session_created`, assigns `seq` |
| `services/lane-watch.service.ts` | `laneWatch`: the `watch.start` / `watch.stop` lanes, kept per socket and dropped on close (MAN-10291) |
| `services/run-stall-watchdog.service.ts` | Polls the registry's running runs and announces one that has gone quiet past the threshold. A poller rather than a timer per run, so a run that ended cannot leak one |
| `services/shell-websocket.service.ts` | Handles `/shell` PTY lifecycle, reconnect buffering, auth URL detection |
| `services/plugin-websocket-proxy.service.ts` | Bridges client socket to plugin socket |
| `services/websocket-writer.service.ts` | Adapts raw WebSocket to writer interface (`send`, `setSessionId`, `getSessionId`) for non-chat writer consumers |
| `services/websocket-state.service.ts` | Holds shared chat client set and open-state constant, plus the socket-to-account map (`registerSocketUser`) behind `sendToUser` and `isUserConnected`; `broadcastToAll` sends one frame to every open socket |

governs: /home/lyphe/.claude/claudecodeui_lyphe/server/modules/websocket/services/chat-run-registry.service.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/websocket/services/chat-run-verbs.service.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/websocket/services/chat-session-audience.service.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/websocket/services/chat-session-writer.service.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/websocket/services/chat-websocket.service.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/websocket/services/plugin-websocket-proxy.service.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/websocket/services/run-stall-watchdog.service.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/websocket/services/shell-websocket.service.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/websocket/services/websocket-auth.service.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/websocket/services/websocket-server.service.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/websocket/services/websocket-state.service.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/websocket/services/websocket-writer.service.ts

## MAN-713 — High-Level Architecture
section: README/004 High-Level Architecture

```mermaid
flowchart LR
  A[HTTP Server] --> B[createWebSocketServer]
  B --> C[verifyWebSocketClient]
  B --> D{Pathname}
  D -->|/ws| E[handleChatConnection]
  D -->|/shell| F[handleShellConnection]
  D -->|/plugin-ws/:name| G[handlePluginWsProxy]
  D -->|other| H[close()]

  E --> I[connectedClients Set]
  E --> J[chatRunRegistry + ChatSessionWriter]
  F --> K[ptySessionsMap]
  G --> L[Upstream Plugin ws://127.0.0.1:port/ws]

  I --> M[projects.service loading_progress]
  I --> N[sessions-watcher.service session_upserted]
```

## MAN-714 — Connection Handshake + Routing
section: README/005 Connection Handshake + Routing

```mermaid
sequenceDiagram
  participant Client
  participant WSS as WebSocketServer
  participant Auth as verifyWebSocketClient
  participant Router as connection router
  participant Chat as /ws handler
  participant Shell as /shell handler
  participant Proxy as /plugin-ws handler

  Client->>WSS: Upgrade Request
  WSS->>Auth: verifyClient(info)
  alt Platform mode
    Auth->>Auth: authenticateWebSocket(null)
    Auth->>Auth: attach request.user
  else OSS mode
    Auth->>Auth: read token from ?token or Authorization
    Auth->>Auth: authenticateWebSocket(token)
    Auth->>Auth: attach request.user
  end

  alt Auth failed
    Auth-->>WSS: false (reject handshake)
  else Auth ok
    Auth-->>WSS: true
    WSS->>Router: on("connection", ws, request)
    alt pathname == /ws
      Router->>Chat: handleChatConnection(ws, request, deps.chat)
    else pathname == /shell
      Router->>Shell: handleShellConnection(ws, deps.shell)
    else pathname startsWith /plugin-ws/
      Router->>Proxy: handlePluginWsProxy(ws, pathname, getPluginPort)
    else unknown
      Router->>Router: ws.close()
    end
  end
```

## MAN-715 — `/ws` Chat Flow
section: README/006 `/ws` Chat Flow

When a chat socket connects:

1. Add socket to `connectedClients`.
2. Parse each incoming message with `parseIncomingJsonObject`.
3. Dispatch by `data.type` (seven message types, none provider-specific).
4. On close, remove socket from `connectedClients` and drop this socket's presence record.

## MAN-716 — Session identity model
section: README/006 `/ws` Chat Flow/007 Session identity model

The frontend only ever knows the **app session id** (allocated by
`POST /api/providers/sessions` or discovered via the session index). The
provider-native id (JSONL file name, CLI resume id) stays inside the backend:

1. `chat.send` resolves the app id to `{ provider, project_path }` from the sessions DB and passes the **app session id** to the provider runtime.
2. The provider runtime resolves the provider-native id from the sessions DB itself (`sessionsService.resolveProviderSessionId`) at the exact points its CLI/SDK needs it (resume flags, provider-owned databases). Runtimes key their process maps by the app session id, so abort and pending-approval lookups use app ids too.
3. The `ChatSessionWriter` remaps every outbound event back to the app id, and turns `session_created` announcements into a DB mapping update instead of forwarding them.

## MAN-717 — Chat Message Dispatch
section: README/006 `/ws` Chat Flow/008 Chat Message Dispatch

```mermaid
flowchart TD
  A[Incoming WS message] --> B[parseIncomingJsonObject]
  B -->|invalid| C[send kind:protocol_error]
  B -->|ok| D{data.type}

  D -->|chat.send| E[resolve session row -> startRun -> providerRuntimeService.run]
  D -->|chat.edit-send| J[history_truncated -> rewind at anchor -> dispatch]
  D -->|chat.abort| F[abortChatRun - runtime abort then completeRunIfCurrent]
  D -->|chat.subscribe| G[chat_subscribed ack + attach socket + replay events seq > lastSeq]
  D -->|chat.permission-response| H[answerChatPermission - resolveToolApproval]
  D -->|chat.presence| K[markPresence for this socket]
  D -->|other| I[send kind:protocol_error]
```

## MAN-718 — Chat Notes
section: README/006 `/ws` Chat Flow/009 Chat Notes

1. **Unified envelope**: every server-to-client frame carries a `kind` — either a provider `NormalizedMessage` kind or a gateway kind (`chat_subscribed`, `session_upserted`, `loading_progress`, `protocol_error`). There is no second `type`-based protocol.
2. **Unified terminal lifecycle**: every provider run ends with exactly one `complete` message built by `createCompleteMessage()` (`server/shared/utils.ts`): `{ kind: "complete", sessionId, actualSessionId, exitCode, success, aborted }`. The chat handler emits a synthetic `complete` for runs that crash or get aborted, and the run registry drops duplicate completes.
3. **Per-run event log**: every live event gets a monotonically increasing `seq`. `chat.subscribe { sessions: [{ sessionId, lastSeq }] }` re-attaches the live stream to the requesting socket (any provider, not just Claude) and replays events with `seq > lastSeq`. If the buffer no longer covers `lastSeq`, the client refreshes over REST.
4. `chat_subscribed` includes `isProcessing` (replaces `check-session-status`) and `pendingPermissions` (replaces `get-pending-permissions`).

governs: /home/lyphe/.claude/claudecodeui_lyphe/server/shared/utils.ts

## MAN-719 — `/shell` Terminal Flow
section: README/010 `/shell` Terminal Flow

The shell handler manages persistent PTY sessions keyed by:

`<projectPath>_<sessionIdOrDefault>[_cmd_<hash>]`

`<hash>` is the first 16 hex characters of SHA-256 over the whole `initialCommand`; the suffix is present only for a plain-shell command.
Two different commands never share a key, so a reconnect only reattaches to a PTY running the same command.

## MAN-720 — Shell Lifecycle
section: README/010 `/shell` Terminal Flow/011 Shell Lifecycle

```mermaid
stateDiagram-v2
  [*] --> WaitingInit
  WaitingInit --> ValidateInit: message.type == init
  ValidateInit --> ReconnectExisting: session key exists and not login reset
  ValidateInit --> SpawnNewPTY: valid path + valid sessionId
  ValidateInit --> EmitError: invalid payload/path/sessionId

  ReconnectExisting --> Running: attach ws, replay buffer
  SpawnNewPTY --> Running: pty.spawn + wire onData/onExit

  Running --> Running: input -> pty.write
  Running --> Running: resize -> pty.resize
  Running --> Running: onData -> buffer + output + auth_url detection
  Running --> Exited: onExit
  Running --> Detached: ws close

  Detached --> Running: reconnect before timeout
  Detached --> Killed: timeout reached -> pty.kill
  Exited --> [*]
  Killed --> [*]
  EmitError --> WaitingInit
```

## MAN-721 — Shell Behaviors in Detail
section: README/010 `/shell` Terminal Flow/012 Shell Behaviors in Detail

1. `init`:
Reads `projectPath`, `sessionId`, `provider`, `hasSession`, `initialCommand`, `isPlainShell`.
2. Login reset:
For login-like commands, existing keyed PTY session is killed and recreated.
3. Validation:
Path must exist and be a directory; `sessionId` must match safe pattern.
4. Command build:
Provider-specific command construction with resume semantics.
5. PTY output buffering:
Stores up to 5000 chunks for replay on reconnect.
6. URL detection:
Strips ANSI, accumulates text buffer, extracts URLs, emits `auth_url` once per normalized URL, supports `autoOpen`.
7. Close behavior:
Socket disconnect does not instantly kill PTY; session is kept alive and terminated on timeout.

## MAN-722 — `/plugin-ws/:pluginName` Proxy Flow
section: README/013 `/plugin-ws/:pluginName` Proxy Flow

```mermaid
sequenceDiagram
  participant Client
  participant Proxy as handlePluginWsProxy
  participant PM as getPluginPort
  participant Upstream as Plugin WS

  Client->>Proxy: Connect /plugin-ws/:name
  Proxy->>Proxy: Validate pluginName regex
  alt Invalid name
    Proxy-->>Client: close(4400, "Invalid plugin name")
  else Valid
    Proxy->>PM: getPluginPort(name)
    alt Plugin not running
      Proxy-->>Client: close(4404, "Plugin not running")
    else Port found
      Proxy->>Upstream: new WebSocket(ws://127.0.0.1:port/ws)
      Client-->>Upstream: relay messages bidirectionally
      Upstream-->>Client: relay messages bidirectionally
      Upstream-->>Client: close propagation
      Client-->>Upstream: close propagation
      Upstream-->>Client: close(4502, "Upstream error") on upstream error
    end
  end
```

## MAN-723 — Shared Client Registry and Broadcasts
section: README/014 Shared Client Registry and Broadcasts

Only chat sockets (`/ws`) are tracked in `connectedClients`.

Which account each socket belongs to lives beside it in `websocket-state.service.ts`: a module-private `WeakMap` written by `registerSocketUser`, which `handleChatConnection` calls once per connection when the upgrade request names its user. A closed socket leaves `connectedClients` and takes its entry with it. Two readers, both exported through `modules/websocket/index.js`:

- `sendToUser(userId, payload)` serializes the payload first, once, whoever is connected, then sends it to each OPEN socket of that account; each `send` is guarded on its own, so one throwing page never costs the others their frame. A payload JSON cannot carry (BigInt, a cycle, or one that stringifies to nothing) is logged with the account id and sent nowhere; it is never thrown into the caller, whose write is already committed.
- `isUserConnected(userId)` is true while any open socket of that account exists.

Ids are stored and compared as strings. A socket whose request names no user is registered to no one and receives no `sendToUser` frame.

`broadcastToAll(payload)`, exported the same way, is the door for a frame that names no account: it serializes the payload once and sends it to every OPEN socket in `connectedClients`, whoever's page it is. A send that throws is logged and skipped, so every other socket still gets its frame; a payload JSON cannot carry is logged and sent nowhere, never thrown into a caller whose write already landed. Its riders are the paced hints of MAN-453 (`createPacedHint`, `server/shared/paced-hint.service.ts`, told by a `createFileLane` on a directory, `server/shared/file-lane.service.ts`): `modules/jev/jev.module.ts` sends `jev_changed` when the Jev ledger (`JEV_LEDGER_PATH`, default `~/.claude/state/jev_ledger.jsonl`) is appended to, at most once per 10 s; `modules/heal/heal.module.ts` sends `heal_changed` when the heal ledger (`HEAL_LEDGER_PATH`, default `~/.claude/state/heal_reflex/friction.db`) or its WAL CHANGES, at most once per 60 s; a reader's open creates and removes the WAL and writes only `-shm`, so a read raises none. The older broadcasters below still walk `connectedClients` with their own loops.

That shared set is consumed by:

1. `modules/projects/services/projects-with-sessions-fetch.service.ts`
Broadcasts `kind: loading_progress` while project snapshots are being built.
2. `modules/providers/services/sessions-watcher.service.ts`
Broadcasts per-session `kind: session_upserted` deltas when provider session artifacts change (no full project snapshots).
3. `modules/dispatcher/dispatcher.module.ts`
Broadcasts `kind: dispatcher_state` when the plan store's document changes, reaching this set through `modules/websocket/index.js` rather than a deep import.
4. `modules/dispatch-souls/dispatch-souls.module.ts`
Broadcasts `kind: soul_launch_state` when a hand-launched soul's directory changes, the same `modules/websocket/index.js` way.
5. `modules/universe/universe.module.ts`
Broadcasts `kind: universe_map` when a tracked repo's HEAD moves, and `kind: universe_activity` — the coalesced journal-and-transcript feed, at most ten frames a second and none while the estate is quiet — from the two taps in the same module ([docs/architecture/MANUAL.md (01-websocket-transport)](../../../docs/architecture/MANUAL.md) §"Fan-out: who receives what").
6. `modules/websocket/services/chat-run-registry.service.ts`
Broadcasts per-session `kind: session_upserted` when a run ends — once per run,
from the terminal `complete` — so the sidebar re-reads the row whose
`last_completed_at` (and `last_read_at`, when the chat was on screen) it just
stamped. The chat websocket broadcasts the same delta from its `chat.presence`
handler when a visible report marks an unread session read; an already-read
session broadcasts nothing, so a tab's 30 s heartbeat writes and sends nothing.

`markReadIfCompleted` in `chat-websocket.service.ts` reads `last_completed_at`
and `last_read_at` through the one unread expression
(`SESSION_UNREAD_SQL`), never by re-deriving the comparison here.

7. `modules/notes/notes.service.ts`
Broadcasts `kind: notes_changed` after a note is created, replaced or deleted, reaching this set through `modules/websocket/index.js`. The frame names no note and no account (MAN-7517).
8. `modules/providers/services/simple-list.service.ts`
Broadcasts `kind: simple_list_changed` after a simple-list folder is made, renamed, folded or deleted, or a chat or folder is moved, reaching this set through `modules/websocket/index.js`. The frame names no folder and no chat (MAN-7519).
9. `modules/providers/list/claude/session-host/host-liveness.ts`
Broadcasts `kind: session_host_liveness` when a chat gains its first or loses its last session host, reaching this set through `modules/websocket/index.js`; `handleChatConnection` also sends the same kind, as a snapshot, to each socket that joins the set, once the keepalive hosts are re-adopted (`whenHostsReadopted`). The ids ride a `sessionIds` array, never a `sessionId` key (session-host, MAN-695).

This design centralizes cross-module realtime fanout without requiring route-local references to WebSocket internals.

governs: /home/lyphe/.claude/claudecodeui_lyphe/server/modules/websocket/services/websocket-state.service.ts

## MAN-724 — Writer Adapter (`WebSocketWriter`)
section: README/015 Writer Adapter (`WebSocketWriter`)

`WebSocketWriter` normalizes chat transport behavior to match existing writer-style interfaces used elsewhere.

Methods:

1. `send(data)`
JSON-serializes and sends only if socket is open.
2. `setSessionId(sessionId)` / `getSessionId()`
Supports provider session bookkeeping and resume flows.
3. `updateWebSocket(newRawWs)`
Allows active session stream redirection on reconnect.

## MAN-725 — Error Handling and Close Codes
section: README/016 Error Handling and Close Codes

Current explicit close codes in this module:

1. `4400`: Invalid plugin name
2. `4404`: Plugin not running
3. `4502`: Upstream plugin WebSocket error

Other errors:

1. Chat handler catches and emits `{ kind: "protocol_error", code, error }`.
2. Shell handler catches and writes terminal-visible error output.
3. Unknown websocket paths are closed immediately.

## MAN-726 — Extending This Module
section: README/017 Extending This Module

To add a new websocket route:

1. Add a new handler service under `services/`.
2. Extend `WebSocketServerDependencies` in `websocket-server.service.ts` if needed.
3. Add a new pathname branch in the router.
4. Wire dependency injection from `server/index.ts`.
5. Keep `index.ts` as barrel-only export surface.

governs: /home/lyphe/.claude/claudecodeui_lyphe/server/index.ts

## MAN-10291 — Lane watches — watch.start / watch.stop, the tab-side view count, useLaneWatch

Server lanes a browser watches by key: `laneWatch` (`server/modules/websocket/services/lane-watch.service.ts`), exported from `server/modules/websocket/index.ts`; the client side is `useLaneWatch(lane, key, wanted)` (`src/shared/hooks/useLaneWatch.ts`).

## Frames
| frame | direction | fields | effect |
|---|---|---|---|
| `watch.start` | client → server | `lane`, `key` (string ≤512 chars, or null) | adds the socket to the lane's key; the lane's `first` hook runs when the key gains its first watcher |
| `watch.stop` | client → server | `lane`, `key` | the socket leaves the key; `last` runs when the key loses its last watcher; a stop for a key the socket does not watch is ignored |

## Rules
- RULE: a lane nobody `define`d, and a key that is not a non-empty string ≤512 chars or null, is ignored — no `protocol_error`. why: the frame is the browser's; unknown lanes must not grow the maps.
- RULE: a repeated `watch.start` from one socket for one key is the same watch, and one `watch.stop` ends it. why: every view re-sends its start on a reconnect and a flushed outbox can repeat one; counting them at the server would hold a watch until the socket closed. Views are counted in the tab instead (Client, below).
- `drop(ws)` ends every watch the socket held; the gateway calls it from the socket's close handler.
- `sockets(lane, key)` is the owner's recipient list for a frame.
- `define(lane, { first?, last? })` names a lane and its hooks; a second `define` replaces the hooks.
- `handle(ws, frame)` returns false for any other `type`, which stays the gateway's (`chat-websocket.service.ts` routes `watch.start` / `watch.stop` to it).

## Client
`useLaneWatch` counts the mounted views of the tab that want each lane and key (`holdersByWatch`, module level). The first view sends `watch.start`, and every view sends it again on `websocket_reconnected` (a new socket has no watches; the server dedupes them). Only the last view to stop wanting the key, change it or unmount sends `watch.stop`, so closing one of two views of a key (a chat's pinned row and a card drawer's step) leaves the other watched. The lane's frames are heard through `useServerFrame`.

## Lanes
| lane | owner | frame | key |
|---|---|---|---|
| `subagent_transcript` | `subagent-transcript-watch.service.ts`, defined in `dispatch-souls.module.ts` | `subagent_transcript_changed` | See MAN-6226 |

## `createFileLane` `matches`
`server/shared/file-lane.service.ts` takes an optional `matches(name)`, tested when `names` misses, for a directory whose files are named by an id the key does not carry (an agent's own `*.jsonl`).

governs: /home/lyphe/.claude/claudecodeui_lyphe/server/modules/providers/services/subagent-transcript-watch.service.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/websocket/services/lane-watch.service.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/shared/file-lane.service.ts, /home/lyphe/.claude/claudecodeui_lyphe/src/shared/hooks/useLaneWatch.ts
