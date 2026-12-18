<!-- docstore export; edit rows with docstore write, never this file -->

## MAN-8702 — settings

The `/api/settings` module: thin transport in `settings.routes.ts` over `settings.service.ts`, and beside them one small file per host-wide switch — a flag file read and written whole (the two DeepSeek switches, park-at-peak, the pacer's weekly stop, Dactyls, Custom compaction, main-session Dactyls, the heal reflex's four and JEV) — plus `dispatcher-kick.ts`, the one kick every switch write ends with (MAN-1497), and `claude-api-keys.ts`, the Claude API keys' relay over the `claude-api` door (MAN-8701), and `gemini-plan-cap.ts`, the Gemini budget's cap file — one dollar amount, no off state (MAN-8963), and `pipeline-crew.ts`, the crew switch's client of the dispatcher's `pipeline` verb, which keeps no flag of its own, and `single-session-switches.ts` with `single-session-patch.ts`, the Usage-saving mode's four flag files and their PUT (MAN-10815), and `code-mode.ts`, the Code Mode switches' client of the `code-mode` verb, which reads and writes no flag file of its own (MAN-10079). `settings.module.ts` wires the router, and `index.ts` is the barrel other modules reach it through.

governs: /home/lyphe/.claude/claudecodeui_lyphe/server/modules/settings/

## MAN-8701 — The Claude API keys routes — GET, PUT and DELETE /api/settings/claude-api, a key only ever on the door’s stdin

The three Settings routes that relay the Claude API keys' door — `GET`, `PUT` and `DELETE /api/settings/claude-api[/:slot]` — and the one module that speaks to `~/.claude/scripts/claude-api` (MAN-8625). The routes live in `settings.routes.ts` beside the host-wide switches; the bodies live in `claude-api-keys.ts`; `settings.service.ts` gains nothing (it is over its ceiling and takes call-in lines only).

**The door.** `CLAUDE_API_BIN` moves it for a probe; the default is `~/.claude/scripts/claude-api`, expanded with `expandHome` exactly as `dispatcher-kick.ts` resolves `DISPATCHER_BIN`. The child inherits this server's environment, so the scratch seams (`PLAN_RUNNER_CLAUDE_API_KEYS`, `PLAN_RUNNER_CLAUDE_API_HOME`, `DISPATCHER_HOME`) reach the same store the plan runner itself reads.

**The routes** — host-wide, and no `userId` is read: they steer the keys of one runner on this host, not a row anyone owns.

| route | answer |
| --- | --- |
| `GET /api/settings/claude-api` | the door's picture (`status --json`) relayed whole, or `{unreadable:true}` on any read failure |
| `PUT /api/settings/claude-api/:slot` | a fresh picture after SAVED; 422 `CLAUDE_API_KEY_REFUSED` with the door's own words; 502 `CLAUDE_API_DOOR_FAILED` with the door's one stderr line |
| `DELETE /api/settings/claude-api/:slot` | a fresh picture after REMOVED |

`unreadable` is never "not set": the card draws "unknown" and offers its retry (INV-8936), because a store this server could not see is not an empty one.

**The 400s, before any door is spawned** — a slot that is not `1` or `2` (`INVALID_CLAUDE_API_SLOT`), a `key` that is not a string (`INVALID_CLAUDE_API_KEY`), a `label` that is not a string (`INVALID_CLAUDE_API_LABEL`), a `creditUsd` that is not a finite non-negative number (`INVALID_CLAUDE_API_CREDIT`), and a `renewsDay` that is not a whole 1–31 or `null` (`INVALID_CLAUDE_API_RENEWS_DAY`). Everything that is a RULE stays in Python: the key's `sk-ant-api…` shape, the admin and OAuth refusals, a label shaped like a key, and settings for an empty slot. The door answers those with exit 2 and its own sentence, `REFUSED key <n>: <rule>`, which the route relays as the 422's `message` with the protocol word stripped.

**The write contract.** `set <slot>`; `--key-stdin` and the key written to the child's stdin exactly when the body carries one; `--label`, `--credit` and `--renews` when the body does. `renewsDay: null` is spelled `--renews none`; an omitted field is left out, so the slot keeps its stored value. DELETE runs `remove <slot>`. Both answer a fresh read, never an echo of the body. A door failure past the write (a save whose wall could not be lifted is `WallsStand`) is exit 1 and a 502 by class, never a SAVED.

**The key.** It is in the request body, on the child's stdin, and nowhere else: not argv, not the environment, not a log, not an error, not an answer. This module logs nothing at all; the body is never echoed in an error; and EVERY string it relays — the whole picture, a refusal, an error — passes a key-shaped redaction (`sk-ant-…` → `[key]`) as a second seam, so a stand-in door that echoed its stdin still puts no key in an answer.

**The kick.** A SAVED or REMOVED write ends in `void kickDispatcher()` (MAN-1497 §"THE KICK"): a save clears that payer's walls, and the dispatcher's release asks whether another payer now carries the plan (`account_release.py`). A FAILED write kicks too: the door writes the slot and key before it lifts their walls, so a failed lift (`WallsStand`, exit 1) has already landed the save and may have freed a plan. Only a REFUSED answer — which wrote nothing — kicks nothing.

**Shown by** (a scratch store, never the live one): `. scripts/apps-probe-env.sh; D=$(mktemp -d); PLAN_RUNNER_CLAUDE_API_KEYS=$D/keys.json PLAN_RUNNER_CLAUDE_API_HOME=$D/home DISPATCHER_HOME=$D/state/dispatcher boot_probe_server`, then with `mint_token`: GET both slots unset; PUT slot 1 with a made-up `sk-ant-api03…` key, a label and a renewal day → 200, slot 1 set, no key in the body; PUT slot 1 with `sk-ant-admin01…` → 422 with the door's words; PUT slot 3 → 400; DELETE slot 1 → slot 1 unset; `grep -c` of the made-up key over `$APPS_LOG` → 0. A second probe with `CLAUDE_API_BIN` at a recording stand-in shows the argv (`set 1 --key-stdin --label … --credit … --renews …`), the key's byte count on stdin and its absence from argv, and a 400 answering with no door spawned.

governs: /home/lyphe/.claude/claudecodeui_lyphe/server/modules/settings/claude-api-keys.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/settings/settings.routes.ts

## MAN-8963 — The Gemini plan cap — GET and PUT /api/settings/gemini-plan-cap, the one file the backend's gate reads

`server/modules/settings/gemini-plan-cap.ts` reads and writes the Gemini budget's cap: ONE dollar amount that every plan's (or chain's) Gemini spend is held to. The backend's gate reads the file at every Gemini call (`core/gemini_budget/ledger.py:cap_usd`, MAN-8959), so a PUT reaches the next call with nothing restarted on either side. Not a row in `auth.db`: the enforcer is a separate service with no database and no HTTP in its way.

## The file
| fact | value |
|---|---|
| default path | `/opt/shadow-connector/state/gemini_plan_cap.flag` |
| path seam | `GEMINI_PLAN_CAP_FILE`, read at every call (`capPath()` is a function); used when set and not blank (Python's `strip()` set, as `ledger._path_from_env`); made absolute with `path.resolve(expandHome(..))` |
| default cap | `GEMINI_PLAN_CAP_DEFAULT = 5` (= `ledger.DEFAULT_CAP_USD`) |
| reader / writer | `readFlagText` / `writeFlag` from `heal-switch.ts` (MAN-630): one bound, one BOM rule, one scratch-file-and-rename for every flag file here |
| written line | `${usd}\n`; `7.5` → `7.5\n`, `0` → `0\n`, `1e21` → `1e+21\n` |

## Reading — `getGeminiPlanCapState()`
THERE IS NO OFF STATE: no `null`, never "no ceiling" (cf. the heal cap, MAN-630). Every reading it cannot trust is `{usd: 5}`.

| file reads as | answer |
|---|---|
| absent, unreadable, longer than 256 bytes, empty, not a decimal (`DOLLARS`), negative, not finite | `{usd: 5}` |
| `0`, `-0` | `{usd: 0}`: a real cap, and a tight one — every call has already met it |
| a decimal of 0 or more (one leading BOM off, Python's `strip()`, ASCII digits) | that figure |

Empty is tested by hand before `Number()`: `Number('')` is 0, and an empty file reading as zero would refuse every Gemini call where the backend reads the default.

The grammar is written twice, here and in `ledger.cap_usd`, and answers the same number for the same bytes. 2026-10-22: 30 byte shapes (BOMs, NEL and C0 separators, invalid UTF-8, trailing NUL, the 256/257-byte bound, `1e999`, `-0`, `.5`, `5.`, `1_000`, `nan`, file absent), 0 disagreements. A FIFO at the path is equal too: it reads the default, `5`, at once (INV-9509).

## Routes
`GET`/`PUT /api/settings/gemini-plan-cap` in `settings.routes.ts`, host-wide: no `userId` is read, unauthenticated is 401 (the `/api/settings` mount).

| verb | body | answer |
|---|---|---|
| `GET` | none | `{usd}` |
| `PUT` | `{"usd": number}`, finite and 0 or more | `{usd}` READ BACK off the file, never the input |
| `PUT` | anything else: `"5"`, negative, `null`, `true`, absent | 400 `INVALID_GEMINI_PLAN_CAP`, `usd must be a dollar amount of 0 or more`; the file is untouched |

- `settings.service.ts` `getGeminiPlanCap` / `setGeminiPlanCap` delegate verbatim to `getGeminiPlanCapState` / `setGeminiPlanCapState` (the service file is over its ceiling and takes call-in lines only).
- No `dispatcher kick` on a write (cf. MAN-1497 §"THE KICK"): nothing queues on the cap; the gate re-reads the file itself.
- A blank or negative is a 400 and not a coercion: there is no "no ceiling" for either to mean. `"5"` is a dollar amount nobody typed as one.

## Shown by
Probe server over a scratch file (`GEMINI_PLAN_CAP_FILE` under `mktemp -d`), never the real cap file: `PUT {"usd":7.5}` → `{"usd":7.5}` and the file holds `7.5\n`; `PUT` of `-1`, `"5"`, `{}`, `null`, `true` → 400 `INVALID_GEMINI_PLAN_CAP`; `PUT 0` → `0\n`; `GET` with no file → `{"usd":5}`.

governs: /home/lyphe/.claude/claudecodeui_lyphe/server/modules/settings/gemini-plan-cap.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/settings/settings.routes.ts

## MAN-10631 — The crew switch — GET and PUT /api/settings/pipeline-crew

`GET` and `PUT /api/settings/pipeline-crew`: who picks the crew of a phase, the dispatcher's own switch relayed. `pipeline-crew.ts` runs `dispatcher pipeline switch [word] --json` and `dispatcher pipeline picks --json` through `runDispatcherVerb('pipeline', '', …)` (imported through the dispatcher module's barrel; `'pipeline'` is a member of `DispatcherVerb`, `server/shared/types.ts`) and keeps nothing (INV-5703). `settings.service.ts` `getPipelineCrew` / `setPipelineCrew` call it; the routes sit after the cpu-limit pair, host-wide (no `userId`).

| | |
|---|---|
| answer (both verbs) | `{ by: 'odysseus' | 'script', picks: { recorded, same } | null }` |
| PUT body | `{ by }`, one of the two words |
| `by` | the word the dispatcher reads back after the write, never the input |
| `picks` | `launches` and `same` summed over the `projects` of `pipeline picks --json`; `null` when the read fails (logged `[settings] pipeline crew: the picks count was not read`) or a project is not in shape — the switch still answers |
| flag path | the switch's own `flag` is dropped; no answer carries it |

| failure | status | code |
|---|---|---|
| PUT `by` not one of the two words (dispatcher not asked) | 400 | `INVALID_PIPELINE_CREW` |
| switch refused, timed out (15 s), not JSON, or no crew word | 502 | `PIPELINE_CREW_UNANSWERED`, message carries the dispatcher's first line |

Client: `api.settings.pipelineCrew()` / `savePipelineCrew({ by })`; the row is MAN-10624.

governs: /home/lyphe/.claude/claudecodeui_lyphe/server/modules/settings/pipeline-crew.ts

## MAN-10815 — Single-session switches — the four flag files, GET and PUT /api/settings/single-session, the client store

Usage-saving mode (single session) switches: four host flag files, `GET`/`PUT /api/settings/single-session`, one client store. Screens: MAN-10814. House side reads them in `plan_runner/single/switch.py` (MAN-10808) through `plan_runner.state.reads_on`.

## flag files (`server/modules/settings/single-session-switches.ts`)
| key | file | live field | meaning |
|---|---|---|---|
| `master` | `single_session.flag` | none | the mode; off ⇒ no scope counts |
| `cards` | `single_session_cards.flag` | `cardsLive` | bug and change cards walk as one session |
| `inline` | `single_session_inline.flag` | `inlineLive` | inline builds run as one session |
| `auto` | `single_session_auto.flag` | `autoLive` | model picked from the file count the design names |

- Folder: `SINGLE_SESSION_FLAG_DIR` read at call time, else `~/.claude/state`. `SINGLE_SESSION_SCOPES[key].filePath` is a function for that reason.
- `<scope>Live = master && scope`, derived server-side once.
- `readSingleSessionSwitches()` reads all four together → `{ master, cards, inline, auto, cardsLive, inlineLive, autoLive }`; `writeSingleSessionSwitch(key, enabled)` writes one. Both go only through `readFlagFile` / `writeFlagFile` (`deepseek-flash-switch.ts`).
- No write kicks the dispatcher: the files are read when a design's cut is owed and when a chain is prepared.

## routes (`settings.routes.ts` → `settings.service.ts` `getSingleSession` / `setSingleSession`)
- `GET /api/settings/single-session` → the read above.
- `PUT /api/settings/single-session` body: any of `master`, `cards`, `inline`, `auto`, each boolean. Logic in `single-session-patch.ts` `applySingleSessionPatch(input, store)`.
  - A non-boolean field or a body naming none: `400 INVALID_SINGLE_SESSION_SWITCH_STATE`, before any write (`cards must be a boolean`, `master, cards, inline, auto must be a boolean`).
  - A failed write puts back every file the request moved.
  - The answer is read back from disk.

## client
| name | file | role |
|---|---|---|
| `api.settings.singleSession()`, `saveSingleSession(patch)` | `src/shared/api.ts` | GET, PUT sending only the named switches |
| `SingleSessionSwitchState` | `src/shared/types.ts` | the answer's type |
| `singleSessionSwitchesStore.ts` | `src/shared/hooks/` | the one module state, with the Jev store's contract (MAN-631) |
| `useSingleSessionSwitches.ts` | `src/shared/hooks/` | the hook the Settings group draws from |

The gate ceiling is not a fifth switch: it has its own file, routes and row (MAN-10823); nor is the epic width, the number of one epic's one-session features that may build at once (MAN-10825).

governs: /home/lyphe/.claude/claudecodeui_lyphe/server/modules/settings/single-session-patch.ts, /home/lyphe/.claude/claudecodeui_lyphe/server/modules/settings/single-session-switches.ts, /home/lyphe/.claude/claudecodeui_lyphe/src/shared/hooks/singleSessionSwitchesStore.ts, /home/lyphe/.claude/claudecodeui_lyphe/src/shared/hooks/useSingleSessionSwitches.ts

## MAN-10823 — Single-session ceiling — the file, GET and PUT /api/settings/single-session-ceiling, the client row

The single-session ceiling: the operator's one wall clock on a gate, off by default. The house reads it in `single/switch.py` `ceiling_hours()` (MAN-10808) when each gate starts (clock: MAN-10822); CloudCLI reads and writes the same file.

## file
- `single_session_ceiling.flag` in the switches' folder (`SINGLE_SESSION_FLAG_DIR`, else `~/.claude/state`), read at call time.
- ONE grammar on both sides: the file's first word is the hours while on (digits, a decimal part read); `off`, any other word, an empty file, a file over 64 bytes (`FLAG_MAX_BYTES`) or no file is off; `0` is off.
- Save writes whole hours or `off`; off keeps no hours.

## routes (`settings.routes.ts` → `settings.service.ts` `getSingleSessionCeiling` / `setSingleSessionCeiling` → `single-session-ceiling.ts` `getSingleSessionCeilingState` / `setSingleSessionCeilingState`)
- `GET /api/settings/single-session-ceiling` → `{ hours: number | null }`.
- `PUT /api/settings/single-session-ceiling` body `{ hours }`: a whole number 1 to 720, or `null` for off. Anything else: `400 INVALID_SINGLE_SESSION_CEILING` (`hours must be a whole number from 1 to 720, or null for off`), nothing written. The answer is read back from the file.
- No write kicks anything; the existing `/single-session` answer is unchanged (MAN-10815).

## client
| name | file | role |
|---|---|---|
| `api.settings.singleSessionCeiling()`, `saveSingleSessionCeiling({hours})` | `src/shared/api.ts` | GET, PUT |
| `useSingleSessionCeiling` | `src/modules/settings/hooks/useSingleSessionCeiling.ts` | `reading`, `unreadable`, `saving`, `notSaved`, `save(hours \| null)`, `refresh`; exports `CEILING_DEFAULT_HOURS` 72, `CEILING_HOURS_MIN` 1, `CEILING_HOURS_MAX` 720; a body with no `hours` key is "could not ask", never off |
| `SingleSessionCeilingRow` | `.../agents-settings/sections/content/SingleSessionCeilingRow.tsx` | the last row of `SingleSessionContent`'s card; `data-single-session-ceiling` = `unknown` \| `off` \| `on`; switch on saves 72, off saves `null`; hours field id `single-session-ceiling-hours` |
- Strings: `agents.singleSession.ceiling.{label,description,field,unreadable}` in en, es, ko `settings.json`.

governs: /home/lyphe/.claude/claudecodeui_lyphe/server/modules/settings/single-session-ceiling.ts, /home/lyphe/.claude/claudecodeui_lyphe/src/modules/settings/hooks/useSingleSessionCeiling.ts, /home/lyphe/.claude/claudecodeui_lyphe/src/modules/settings/tabs/agents-settings/sections/content/SingleSessionCeilingRow.tsx

## MAN-10825 — Single-session epic width — the file, GET and PUT /api/settings/single-session-epic-width, the client row

`server/modules/settings/single-session-epic-width.ts`, `src/modules/settings/hooks/useSingleSessionEpicWidth.ts`, `.../sections/content/SingleSessionEpicWidthRow.tsx`: how many of ONE epic's one-session features may build at once. The dispatcher reads it in `plan_runner/single/switch.py` `epic_width()` at every start it takes up (`epic_single.hold`); CloudCLI reads and writes the same file. The gate ceiling beside it is MAN-10823.

## file
- `single_session_epic_width.flag` in the switches' folder (`SINGLE_SESSION_FLAG_DIR`, else `~/.claude/state`), read at call time.
- ONE grammar on both sides: the file's first word is a whole number from 1 to 8 (`EPIC_WIDTH_MIN`, `EPIC_WIDTH_MAX`); any other word, an empty file, a file over 64 bytes, a number out of range or no file is 1 (`EPIC_WIDTH_DEFAULT`).

## routes (`settings.routes.ts` → `settings.service.ts` `getSingleSessionEpicWidth` / `setSingleSessionEpicWidth` → `single-session-epic-width.ts`)
- `GET /api/settings/single-session-epic-width` → `{ width: number }` (1 to 8; the default 1 while the file says nothing).
- `PUT /api/settings/single-session-epic-width` body `{ width }`: a whole number 1 to 8. Anything else: `400 INVALID_SINGLE_SESSION_EPIC_WIDTH` (`width must be a whole number from 1 to 8`), nothing written. The answer is read back from the file. A write that landed kicks the dispatcher (`kickDispatcher`), since a raised width frees features the walk is holding; a lower width only holds the next start, and a session already building keeps going.

## client
| name | file | role |
|---|---|---|
| `api.settings.singleSessionEpicWidth()`, `saveSingleSessionEpicWidth({width})` | `src/shared/api.ts` | GET, PUT |
| `useSingleSessionEpicWidth` | `src/modules/settings/hooks/useSingleSessionEpicWidth.ts` | `reading`, `unreadable`, `saving`, `notSaved`, `save(width)`, `refresh`; exports `EPIC_WIDTH_MIN` 1, `EPIC_WIDTH_MAX` 8; a body with no `width` is "could not ask", never 1 |
| `SingleSessionEpicWidthRow` | `.../agents-settings/sections/content/SingleSessionEpicWidthRow.tsx` | the row above the ceiling in `SingleSessionContent`'s card (the master does not hold it); `data-single-session-epic-width` = `unknown` or the width; number field id `single-session-epic-width`, saves when left |
- Strings: `agents.singleSession.epicWidth.{label,description,field,unreadable}` in en, es, ko `settings.json`.

governs: /home/lyphe/.claude/claudecodeui_lyphe/server/modules/settings/single-session-epic-width.ts, /home/lyphe/.claude/claudecodeui_lyphe/src/modules/settings/hooks/useSingleSessionEpicWidth.ts, /home/lyphe/.claude/claudecodeui_lyphe/src/modules/settings/tabs/agents-settings/sections/content/SingleSessionEpicWidthRow.tsx
