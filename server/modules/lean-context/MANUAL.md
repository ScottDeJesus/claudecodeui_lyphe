<!-- docstore export; edit rows with docstore write, never this file -->

## MAN-10805 — lean-context

Lean context for chats, CloudCLI's side: the two hooks the Claude runtime asks through its context (`context.lean`, MAN-10092), the delete ledger, and the operator's reading route. The service itself (`rust/lean-context`, the user unit `cloudcli-lean`) decides what a Lean chat's model is sent; this module reads the chat's word off its row, asks the service whether it is up, and tells the runtime. It never reads or writes a chat's transcript and holds no store.

| file | owns |
| --- | --- |
| `lean-context.lines.ts` | `DOWN_LINE`, `UPSTREAM_LINE` (a template with `<origin>`; `upstreamLineFor(origin)`), `REMOTE_LINE`, `MODEL_LINE` — the four sentences, word for word as the design writes them; exported from the barrel |
| `lean-context.config.ts` | `resolveServiceUrl(LEAN_CONTEXT_ADDR)` (default `127.0.0.1:18470`, the twin of the service's own; a value that is not a bare `host:port` is warned about and the default used), `CHAT_ID_PATTERN` |
| `lean-context.client.ts` | the one door to the service: `health()` (2 s), `stats(chatId)` (2 s; `LeanChatStats` = `{ keys, freedTokens, freedChars }`, `freedChars` null when the service sends no `freed_chars`), `deleteStore(chatId)` (5 s; `LeanDeleteOutcome`: `deleted` on a 200, `refused` on any other status, `unreachable` on no answer in time). Parses once; a down, slow or foreign answer is null (health, stats) or `unreachable` (delete), never a throw |
| `lean-context.ledger.ts` | `enqueue(ids)`, `drain()` over `leanStoreDeletesDb` |
| `lean-context.service.ts` | `launchFor`, `ready`, `reading` |
| `lean-context.routes.ts` | `GET /reading` — parse, call, answer |
| `lean-context.module.ts`, `index.ts` | `createLeanContextModule(app)`, called from `server/index.ts` beside `createCodeModeModule()`: `providerRuntimeService.useChatLean`, the `onSessionsDeleted` subscription, one drain at boot, the route mounted at `/api/lean-context` behind `authenticateToken`. The barrel also exports `createLeanServiceClient`, `resolveServiceUrl` and `LeanServiceClient`, which the Analytics Lean context reader (MAN-10819) uses |

The shapes are `ChatLeanLaunch`, `ChatLeanHooks` and `LeanReading` in `server/shared/lean-context-types.ts`. The runtime imports nothing from this module.

## Hooks

- `launchFor({ appSessionId, onNode })`: reads `sessions.lean` and `lean_drop_thinking`. `lean` not 1 (no row, NULL, 0) → `{ on: false }`; `onNode` → `{ on: false, refusal: REMOTE_LINE }`; else `{ on: true, serviceUrl, dropThinking }`. No service call: a launch only reads the row.
- `ready({ upstream })`: `GET /health` bounded at 2 s. No answer, a non-200, or an answer that is not the service's (`service: "lean-context"`, `upstreams` strings) → DOWN_LINE. `upstream` (trailing slash ignored on both sides) not among the answer's `upstreams` → UPSTREAM_LINE with the origin. Otherwise ok, and the delete ledger is drained (not awaited). The spawn asks it; a join never does.

## The delete ledger

`onSessionsDeleted` → each id into `lean_store_deletes` (`leanStoreDeletesDb.add`) → `drain()`: for each id, `DELETE <service>/c/<id>`; the row leaves the ledger only on a 200 (`deleteStore` answers `deleted`, `refused` or `unreachable`). An id that is not a chat-id shape never had a store and leaves without a call. A refusal (any other status) leaves that row and the pass goes on to the next; a delete the service did not answer in time ends the pass (it is down; the rest wait). One drain runs at a time; a call that lands during one makes it go round again, so a row added mid-drain is not missed. Drains run at a deletion, once at boot and after every ok `ready` — no timer, no sweep of stores that have no row. The service forgets a deleted chat's store for the life of its process, so a repeated delete is harmless.

## Route

`GET /api/lean-context/reading?provider=&model=&sessionId=` (the operator's token) → `{ available, why, running, freedTokens, keys }`. `provider` and `model` are required (400 otherwise). `available` = provider is `claude` and `leanModelAllowed(model)`; `why` = MODEL_LINE when not, else null. `running` = `/health` answered. `freedTokens` and `keys` from `/c/<sessionId>/stats` when a chat-id-shaped `sessionId` came and the service answered, else null. Client: `api.leanContext.reading` in `src/shared/api.ts`.

## Probing

`boot_probe_server` (MAN-492) with `LEAN_CONTEXT_ADDR` on a scratch port, and a scratch `lean-context` of its own: `LEAN_CONTEXT_ADDR`, `LEAN_CONTEXT_STORE_DIR` on a scratch folder. Never point a probe at `127.0.0.1:18470` (the operator's unit). Lean chats send on Opus or Fable only (the model gate), so a probe chat is launched in `.verify/lib/probe-project.mjs`'s project and keeps to one short turn.

governs: /home/lyphe/.claude/claudecodeui_lyphe/server/modules/database/repositories/lean-store-deletes.db.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/lean-context/, /home/lyphe/.claude/claudecodeui_lyphe/server/shared/lean-context-types.ts
