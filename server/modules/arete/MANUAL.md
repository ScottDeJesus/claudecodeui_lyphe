<!-- docstore export; edit rows with docstore write, never this file -->

## MAN-10457 — server/modules/arete — Arete's relay: GET /api/arete, the station's writes and the arete_state frame

**Arete's relay.** `server/modules/arete/` is the stateless relay behind Arete's station, the R&D relay's twin (MAN-10113): one read of the dispatcher's Arete document, the `arete_state` frame, and the station's writes, each ONE `dispatcher arete` verb. The dispatcher owns her config (charters/arete.toml), her runs, her tickets' standing, her proposals and every refusal; nothing here writes the store or decides a word. Mounted in `server/index.ts` as `app.use('/api/arete', authenticateToken, arete.router)`; `arete.start()` and `arete.stop()` run beside `rnd.start()`/`rnd.stop()`.

| file | holds |
|---|---|
| `arete.module.ts` | `createAreteModule(storeWatch)`: the lane, the broadcast, the journal door (`[Arete]`, each message once) |
| `arete-state.service.ts` | `readAreteState`: `arete show --json` (4 MiB buffer) checked field by field into `AretePicture` (keys of `dispatcher shapes arete`; a field it cannot read throws a sentence naming its path and the lane keeps its last picture); `suggestions.features`/`epics` read by kanban-dispatch's own `readProposals` (the `bug proposals --json` rows); `board {id, name, autonomy}` added from `kanbanBoardsService.detectorBoard('arete')` once the document has passed its check (a failing document makes no board; made on first use, as Cerberus's fix view does); `expense` read by `readExpense` (null before a run ranked a list; an entry's `standing` one of sound, ticket, owed, outside); `ground` still read, the file sweep's, kept for the housekeeping tab; `ARETE_REFUSAL_EXITS` [2] |
| `arete.routes.ts` | the routes: fence, compose argv, relay, poke |

THE LANE. `createPolledLane<AretePicture, AreteStateEvent>`: frame `{kind: 'arete_state', ...picture, at}`, `serialize` without `generated_at`, `backstopMs: null` — NO timer. It reads when the store watch fires its `arete` lane (`StoreWatchLane` 'arete', in `STORE_LANES` and `REARM_LANES`, `server/shared/dispatcher-store-watch.service.ts`: a store write the board gate lets through, a re-armed watch) and after every write route here that answered 200. `FIRST_READ_WAIT_MS` 5000; before the first reading GET answers 200 `{error: "Arete's picture has not been read yet"}`.

THE ROUTES. Every write runs over kanban-dispatch's relay (`relayJson`, `relayLine`, `bodyOf`, `routeId`, `sendBadRequest` from its barrel) with `ARETE_REFUSAL_EXITS`, flags as `--flag=value` (one argv element): 200 the verb's answer (`{line}` or its JSON object), 409 a refusal in the dispatcher's own sentence (`REFUSED arete …`), 502 a fault, 400 a fence that ran nothing. Fences only shape argv; every range and name is the verb's to refuse. `COMMAND_TIMEOUT_MS` 30 s (`arete go` kicks the daemon).

| route | body | dispatcher |
|---|---|---|
| GET / | | the lane's picture |
| PUT /settings | `{frequency?: off\|daily\|weekly\|monthly, day?: mon..sun \| 1-28, time?: HH:MM, minutes?, tickets?, judges?: whole numbers, projects?: string[] (at least one, the whole order she scouts), include?: string[] (empty clears)}`, at least one; each entry one line of at most 500 characters, non-empty, not beginning with a dash, holding no comma | `arete config [--frequency=…] [--day=…] [--time=…] [--minutes=N] [--tickets=N] [--judges=N] [--projects=a,b] [--include=g1,g2] --json` — answers her config as it now stands |
| POST /go | | `arete go` |
| POST /stop | `{now?: boolean}` | `arete stop [--now]` |
| POST /tickets/:id/judge | | `arete judge <id>` (id a plain positive decimal) |

THE CLIENT WIRE. `src/shared/arete-types.ts` (`AretePicture`, `AreteStateEvent`, `AreteSettingsChange`) and `api.arete` in `src/shared/api.ts`: `picture`, `settings`, `go`, `stop`, `judge`.

VERIFY: GET /api/arete answers the keys generated_at, settings, run, ground, expense, tickets, suggestions, board; `PUT /api/arete/settings {minutes: 5}` answers 409 `REFUSED arete config: minutes must be a whole number from 15 to 600, not 5`, the same line `dispatcher arete config --minutes=5 --json` prints (exit 2).

governs: /home/lyphe/.claude/claudecodeui_lyphe/server/modules/arete/arete.module.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/arete/arete.routes.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/arete/arete-state.service.ts
