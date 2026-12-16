<!-- docstore export; edit rows with docstore write, never this file -->

## MAN-742 — self-hosted — the Qwen launch and the Lean launch through lean-context: env, MCP server, pre-flight and the store cleanup

`server/modules/self-hosted/`: the self-hosted model a Claude chat can run on (Qwen), and the lean-context service a Qwen chat can run through. Reached only through `index.ts`.

The Qwen row is named "Qwen4 (Local)" (`QWEN_COLAB_LABEL`, which also names the row in `QwenColabOfflineError`'s two lines: "Qwen4 (Local) isn't running — start it first (nothing answered at <url>)." and "Qwen4 (Local) isn't ready — <url> answered <status>…; try again shortly."), described "Self-hosted on this box"; the stored value stays `qwen-colab`. A model served from this box wears Solder, the fifth material, by its name: `modelMaterialOf` (`src/shared/modelLabels.ts`) answers `solder` when the name carries a word of `LOCAL_MODEL_NAMES` (today `qwen`). A new local model's word is added to `LOCAL_MODEL_NAMES` and nowhere else.

| file | holds |
|---|---|
| `qwen-colab-endpoint.ts` | the Qwen row's endpoint, model, window and thinking levels; `qwenColabLaunchEnv`; `readQwenColabServedWindow`; `assertQwenColabAnswers`; `QwenColabOfflineError` |
| `lean-context.ts` | the service's address and contract: `LEAN_CONTEXT_URL`, `leanBaseUrl`, `leanMcpServer`, `LEAN_MCP_SERVER_NAME`, `LEAN_TOOL_NAMES`, `isLeanLaunch`, `assertLeanAnswers`, `LeanContextOfflineError`, `deleteLeanStore` |
| `lean-store-cleanup.ts` | `startLeanStoreCleanup`: a deleted chat's store goes with it |

## The Lean launch
A Qwen chat whose row holds `sessions.lean_context = 1` (written on every send: the sessions.lean_context manual beside this one) launches through the lean-context service (`rust/lean-context`, unit `cloudcli-lean.service`, `127.0.0.1:8099`, manual MAN-744), which forwards to the Qwen endpoint with the chat's finished tool calls kept short.
| piece | value |
|---|---|
| `LEAN_CONTEXT_URL` | `process.env.LEAN_CONTEXT_URL`, default `http://127.0.0.1:8099`, trailing slashes cut; read once, at import |
| `leanBaseUrl(chatId)` | `LEAN_CONTEXT_URL + '/c/' + chatId`; throws for an id outside `^[A-Za-z0-9_-]{1,128}$`, which the service answers 400 |
| `qwenColabLaunchEnv(env, effort, { chatId })` | as without `lean`, except `ANTHROPIC_BASE_URL = leanBaseUrl(chatId)` and `ANTHROPIC_CUSTOM_HEADERS` gains the line `X-Lean-Upstream: <qwenColabBaseUrl()>` after the lines it held |
| `leanMcpServer(chatId)` | `{ type: 'http', url: leanBaseUrl(chatId) + '/mcp' }`, put in the launch's MCP map as `lean` by `applyLeanLaunch` (`claude-runtime.provider.js`) AFTER `applyCodeModeLaunch`, so a Code Mode chat carries it beside `cm`. A launch server: the tool-set sync's `setMcpServers` never replaces it |
| `LEAN_TOOL_NAMES` | `mcp__lean__fetch`, `mcp__lean__search`, joined to `allowedTools` by the same `applyLeanLaunch` |
| `isLeanLaunch(env)` | `ANTHROPIC_BASE_URL` starts with `LEAN_CONTEXT_URL + '/c/'` |
- `leanChatIdOf` runs in `resolveSdkOptions`, so a spawn and a join compute the same env; a flip changes `ANTHROPIC_BASE_URL`, and `chat-process.ts` relaunches the CLI at the next message.
- A Claude chat ignores the flag. Nothing here reads or writes the CLI's transcript: what the chat draws does not change.

## The pre-flight
- In the spawn path, under the same `!reattach` guard as the Qwen check and before it: `if (isLeanLaunch(env)) await assertLeanAnswers()`.
- `assertLeanAnswers()`: `GET <LEAN_CONTEXT_URL>/health` within 3 s, one try. Nothing answering throws `LeanContextOfflineError` with the chat's one plain line `Lean context isn't running — nothing answered at <url>`; an answer that is not OK throws it as `Lean context isn't ready — <url> answered <status>`.
- The runtime handles it as it handles `QwenColabOfflineError`: one warn line (`Not starting a process for session …`), the line as the chat's error, no stack. A Lean launch whose service does not answer is refused, never sent without Lean.

## The store cleanup
- `startLeanStoreCleanup()` subscribes to `onSessionsDeleted` (`database/repositories/session-deletion.ts`). `server/index.ts` starts it once at boot, right after Kaylee's module, whose deleted-chat feed rides the same announcement. Nothing polls or sweeps.
- Each deleted id runs `deleteLeanStore(id)` unawaited: the announcement is synchronous, inside the delete. A rejected promise is logged `[lean-context] The lean store of deleted chat <id> could not be deleted:` with the error.
- `deleteLeanStore(chatId)`: an id outside the pattern touches nothing. Otherwise `DELETE <LEAN_CONTEXT_URL>/c/<chatId>` (3 s): the service closes the store and removes its files, 204 also with no store; any other non-2xx answer throws. A refused or broken connection means no service runs and none holds the store, so it unlinks `~/.cloudcli/lean/<chatId>.sqlite`, `-wal` and `-shm` itself, a missing file being no error: only those three named files, never a directory. A service silent past 3 s is busy and still holds the files: the call rejects and leaves them to it, and the cleanup logs the rejection.

## The window
`qwenColabContextWindow()` feeds `CLAUDE_CODE_AUTO_COMPACT_WINDOW` (`qwenColabLaunchEnv`) and `SUMMARIZE_CALL_TOKENS` (half of it, `qwenColabSummarizeEnv`). In order: `QWEN_COLAB_CONTEXT_WINDOW` when it is a positive whole number (the override, read at each launch); else the window the endpoint last reported; else 131072.
- Measured with the tier (window of 2026-12-15): while `llama-chat-tier` is the one running (`sudo systemctl start llama-chat-tier`, 262,144 tokens, K/V on the SSD) `/v1/models` reports its `meta.n_ctx`, so the chat's window follows it with no env change; `sudo systemctl start llama-chat` returns the 131,072 window of b13084 (read back after the window: `n_ctx` 131072). Qwen4 on the tier read 82.7 / 80.6 / 76.2 t/s and wrote 12.2 / 10.8 / 9.9 t/s at 65,536 / 100,000 / 131,072 tokens; the manual MAN-434 holds the table.
- The served window: `readQwenColabServedWindow()` (exported through `index.ts`) does `GET <qwenColabBaseUrl()>/v1/models` within 3 s, one try, and keeps `data[0].meta.n_ctx` in a module-level value when it is a positive whole number. A failed, slow or odd answer keeps what was there and never throws or refuses a launch: the `/health` pre-flight still decides that.
- Once per launch, before the env it feeds is made: `resolveSdkOptions` (`claude-runtime.provider.js`) awaits it for a Qwen spawn (its `readsServedWindow` argument, which a join leaves off: the running CLI keeps its env) before `mapCliOptionsToSDK`, and `chooseQwen` (`compaction-summarizer.ts`) before `qwenColabSummarizeEnv()`. The env builders stay synchronous and read the kept value.

## Probing
Import `lean-context.ts` and `qwen-colab-endpoint.ts` directly through `cloudcli-tsx` (neither touches the database) to read a Lean env, the MCP server and the pre-flight's line. A live proof: `POST /api/providers/sessions`, a `chat.send` over `/ws` with `options: { model: 'qwen-colab', leanContext: true }`, then `/proc/<pid>/environ` of its CLI, or the refusal line when nothing answers on :8099; a chat deleted through `DELETE /api/providers/sessions/<id>?force=true` takes its touched store files with it.

governs: /home/lyphe/.claude/claudecodeui_lyphe/server/modules/self-hosted/

## MAN-743 — sessions.lean_context — the per-chat Lean flag: the column, who writes it on every send, who reads it at launch

`sessions.lean_context INTEGER NOT NULL DEFAULT 0` records whether a chat's Qwen launches go through the lean-context service (1) or straight to the endpoint (0), beside `model`, `effort` and `permission_mode`. why: the composer's Lean chip and the new-session switch are per chat, and the server decides each launch from the row.

## The column
- Added by `addSessionLeanContextColumn` (`database/migrations.ts`), run from `runMigrations` right after `addSessionSwappedCodeModeColumn`, through `addColumnToTableIfNotExists`. Nothing is backfilled: every chat that existed before reads 0.
- The same step runs `DELETE FROM user_preferences WHERE preference_key = 'plainMode'` (when that table exists): Lean took the Plain chip's place.
- A fork copies its source's flag (`createForkedSession`, beside `code_mode`; 0 when the source has no row): it resumes a transcript that may call the two lean tools.
- `SessionRow.lean_context: number`, read through `SESSION_ROW_COLUMNS` (`sessions.db.ts`). A column missing from that list reaches no row read: every launch then reads the chat as off.

## Written — `dispatchRun` (`websocket/services/chat-websocket.service.ts`)
| step | does |
|---|---|
| 1 | beside `setSessionModel` and `setSessionEffort`, when `clientOptions.leanContext` is a boolean; absent or any other type writes nothing |
| 2 | `providerModelsService.setSessionLeanContext(provider, sessionId, leanContext)`: a session id with no row yet → `null`, nothing written |
| 3 | `sessionsDb.setSessionLeanContext(sessionId, leanContext)`: `UPDATE sessions SET lean_context = ? WHERE session_id = ?` with 1 or 0 |
- The per-chat send options a page puts in `chat.send`'s `options`: `model`, `effort`, `permissionMode` and `leanContext` (boolean: the composer's Lean chip, or the new-session switch on a first send). Every send carries it, so the row holds the chip as it stood at the last send.

## Read
- `ProviderSessionModel.leanContext: boolean` (`server/shared/types.ts`): `readRecordedSessionSelection` reads `lean_context === 1`, and every answer of `resolveSessionModel` and `setSessionModel` (the active-model route) carries it beside `effort`; an answer with no session id carries `false`.
- The launch: `leanChatIdOf(sessionId, model)` (`claude-runtime.provider.js`, called in `resolveSdkOptions`) answers the chat id only for the Qwen row (`isQwenColabChat`) with `sessionsDb.getSessionById(sessionId)?.lean_context === 1`. A Claude chat ignores the flag. What a Lean launch carries: the self-hosted manual beside this one, The Lean launch.
- A flip relaunches the CLI at the next message: the launch's `ANTHROPIC_BASE_URL` changes, and `chat-process.ts` relaunches when it does.

governs: /home/lyphe/.claude/claudecodeui_lyphe/server/modules/database/repositories/sessions.db.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/providers/services/provider-models.service.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/websocket/services/chat-websocket.service.ts
