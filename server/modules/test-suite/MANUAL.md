<!-- docstore export; edit rows with docstore write, never this file -->

## MAN-10544 — server/modules/test-suite — the test suite relay: the held cases reading, GET /api/test-suite, /cases and /case, and the test_suite_changed hint

**The test suite's relay.** `server/modules/test-suite/` serves the house's regression cases to the Test Suite screen: one held READING of the cases door, three GET routes over it, and the `test_suite_changed` hint. It decides no case's word: the door derives each word from its rows at every read (`hooks/cases/__init__.py`), and this module counts and filters the word it printed.

| file | holds |
|---|---|
| `index.ts` | the barrel: `createTestSuiteModule`, type `TestSuiteModule` |
| `test-suite.module.ts` | `createTestSuiteModule(storeWatch)` → `{ router, start, stop }`, the door commands and every constant |
| `test-suite.reading.ts` | `createSuiteReading(read)` → `{ current(), stale() }`: the one held reading |
| `test-suite.query.ts` | `summarize`, `readQuery`, `readPaging`, `page` |
| `test-suite.routes.ts` | `createTestSuiteRouter({ reading, show })` |

THE READING. `list --json` and `stats --days 30 --json` (`TEST_SUITE_DAYS`) run side by side through `readDispatcherJson` with `{ bin: casesBin(), timeoutMs: CASES_TIMEOUT_MS (60 s), env: sessionlessEnv(), door: 'cases' }` and are read by `readCasesList` (`server/shared/cases-door.ts`) and `readCasesStats` (`server/shared/cases-stats.ts`). A list that does not answer fails the reading; stats that do not answer (or do not read) are the part's own `{ ok: false, error }` with the door's sentence, and the list still stands. `at` is `Date.now()` once both settled.
WHEN IT IS TAKEN. Only when a route asks `current()` and the reading is stale or was never taken: never at boot, never on a clock, never on a poke. Staleness is counted in generations: each `stale()` starts one, a read belongs to the generation it STARTED in, so a write landing mid-read makes that answer stale on arrival. One read runs at a time (a caller finding an older generation's read out waits for its end, then reads); callers of the same generation join one read; a failed read holds nothing.

THE ROUTES (mounted at `/api/test-suite` behind `authenticateToken` in `server/index.ts`).
- `GET /[?fresh=1]` → `TestSuiteSummary` `{ at, total, suites[{ name, repo, counts, areas[{ name, counts }] }], stats }`, counts `{ cases, holding, broken, regressed, cant_run, not_run, draft }`. Suites in the list's first-named order, areas by name with the no-file area (null) last. `fresh=1` calls `stale()` first and tells no hint.
- `GET /cases` → `{ at, total, offset, rows }`. Query: `suite`, `area` (only beside suite; an empty `area=` is the cases with no area, the summary's null area), `word` (a case word, or `failing` = broken, regressed and can't run), `run` and `trigger` (the newest run's), `q` (≤ 200 chars, case-blind in name, sentence and the newest run's saw), `order` (`listed`, the door's own and the default, or `checked`: newest run first, never-run last), `offset` (≥ 0, default 0), `limit` (1–200, default 50). `total` counts the filtered rows before the cut.
- `GET /case?suite=S&name=N` → `CaseWhole` from `show N --suite S --json` (`SHOW_MAX_BUFFER` 4 MiB) through `readCaseWhole`, never held. A pair that is no row of the reading is 404 and runs nothing: only a name the door printed reaches an argv.
- Every route: 400 `{ error }` through kanban-dispatch's `sendBadRequest` naming the parameter for a value outside its vocabulary; 502 `{ error }` with the door's own sentence when the reading or the show did not answer.

THE HINT. `start()` attaches `storeWatch.attach('cases', …)`: the store watch pokes the `cases` lane on every write to `dispatcher.db` / `dispatcher.db-wal`, directly beside the board gate (MAN-9543, MAN-9845), and on a re-armed watch. The poke calls `reading.stale()` and `hint.tell()` on `createPacedHint({ kind: 'test_suite_changed', minGapMs: TEST_SUITE_HINT_GAP_MS (10 s), send: broadcastToAll })`: the first poke after a quiet gap sends at once, the rest of the gap's pokes one trailing frame. `stop()` detaches and stops the hint. The module arms no interval and no backstop; the hint's one pending send, which exists only after a write, is its only timer. `'test_suite_changed'` stands in `GatewayEventKind` and `ServerHintKind` (`server/shared/types.ts`) and in `ServerHintKind` (`src/shared/types.ts`, which has no `GatewayEventKind`).

MEASURED 2026-11-30 on the live host (5,924 cases): `list --json` 9.05 MB in about 1.2 s (`LIST_MAX_BUFFER` 64 MiB), `stats --days 30 --json` about 2.3 s (`STATS_MAX_BUFFER` 4 MiB), `show` about 0.25 s. A whole reading (both side by side) answered in 1.4–1.6 s; a held one in 3 ms.

governs: /home/lyphe/.claude/claudecodeui_lyphe/server/modules/test-suite/index.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/test-suite/test-suite.module.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/test-suite/test-suite.query.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/test-suite/test-suite.reading.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/test-suite/test-suite.routes.ts
