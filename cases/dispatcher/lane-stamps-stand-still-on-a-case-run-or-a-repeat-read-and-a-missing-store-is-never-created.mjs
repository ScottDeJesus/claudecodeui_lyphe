// protects: /home/lyphe/.claude/hooks/dispatcher/cmd/lane_fingerprints.py, /home/lyphe/.claude/hooks/dispatcher/store_board.py, /home/lyphe/.claude/hooks/dispatcher/cmd/board_version.py, server/shared/dispatcher-store-watch.service.ts, server/shared/dispatcher-board-gate.service.ts
// writes: none
//
// A lane stamp is a gate, so it must be still when nothing a lane reads was written: two reads with no write between print the
// same stamps, and a case run (a case_runs row, an intents row — the rows that made the old board counter ignore them) moves no
// lane. A home whose store does not exist answers and never creates one (`board-version` keeps that rule; `store.connect` makes
// the home's directory and a question must not bring back a scratch home that was removed). Then the Optimizations screen is
// walked at 1440x900 and 390x844. Scratch home only; no model call.

import fs from "node:fs";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { insertRow, laneHouse, LANES, makeStore, moved, readStamps, screensDraw } from "../lib/lane_stamps_house.mjs";

const has = (stamps) => stamps !== null && LANES.every((lane) => stamps[lane] !== undefined);

runCase(async (t) => {
  const house = await laneHouse(t, "lane-stamps-still");

  const empty = await readStamps(house);
  if (empty.ran.code !== 0 || !has(empty.stamps)) return broken("with no store the verb did not answer rnd, arete and housekeeping stamps (exit " + empty.ran.code + "): " + (empty.ran.out + empty.ran.err).trim().split("\n").slice(-2).join(" ").slice(0, 300));
  if (fs.existsSync(house.db)) return broken("a read of a home with no store made " + house.db);

  await makeStore(house);
  const a = await readStamps(house);
  const b = await readStamps(house);
  if (!has(a.stamps) || !has(b.stamps)) return broken("a read of the made store answered no stamps: " + (a.ran.out + a.ran.err).trim().slice(0, 200));
  const drift = moved(a.stamps, b.stamps);
  if (drift.length) return broken("two reads with nothing written between moved [" + drift.join(", ") + "]");

  for (const table of ["case_runs", "intents"]) {
    await insertRow(house, table);
    const after = await readStamps(house);
    if (!has(after.stamps)) return broken("after a " + table + " row the verb answered no stamps: " + (after.ran.out + after.ran.err).trim().slice(0, 200));
    const went = moved(b.stamps, after.stamps);
    if (went.length) return broken("a " + table + " row (a case run's, not the board's) moved [" + went.join(", ") + "]");
  }

  const bad = await screensDraw(["rnd-arete"]);
  if (bad?.cannotRun) return cannotRun(bad.cannotRun);
  if (bad) return broken("the Optimizations screen did not draw: " + bad.broken);
  return held("no store answered without making one; two reads agreed; case_runs and intents rows moved no stamp; the Optimizations screen drew at 1440x900 and 390x844");
});
