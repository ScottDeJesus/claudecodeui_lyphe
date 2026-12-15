// protects: /home/lyphe/.claude/hooks/dispatcher/cmd/lane_fingerprints.py, /home/lyphe/.claude/hooks/dispatcher/store_board.py, /home/lyphe/.claude/hooks/dispatcher/cmd/board_version.py, server/shared/dispatcher-store-watch.service.ts, server/shared/dispatcher-board-gate.service.ts
// writes: none
//
// The store watch pokes a lane only when that lane's own tables were written, and it takes its answer from one dispatcher verb,
// `lane-fingerprints`, that prints a stamp per lane (rnd = rnd_*, housekeeping = hunt_* and tickets/ticket_*, arete = tickets,
// ticket_judgments, cards, kanban boards and expense_*). A card_notes write — the note applier stamps about ten a minute while
// cards walk — changes nothing any of the three store-lane shows read, and re-ran all three on every board write before this.
// Built over a scratch dispatcher home (bug_house.mjs): one row into each of card_notes, rnd_candidates, hunt_nights, cards,
// tickets and expense_ranks, the verb read between; each row moves exactly the lanes whose show reads its table. Then the R&D, Optimizations and Housekeeping screens are walked at
// 1440x900 and 390x844: nothing a person sees changes. The live store is never named. No model call.

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { insertRow, laneHouse, LANES, makeStore, moved, readStamps, screensDraw } from "../lib/lane_stamps_house.mjs";

// table → the store lanes its row must move, and the ones it must not. What each show READS decides it (traced on the live store,
// 2026-12-15): arete show reads hunt_nights and hunt_sittings, housekeeping show reads cards.
const WRITES = [
  ["card_notes", [], ["rnd", "arete", "housekeeping"]],
  ["rnd_candidates", ["rnd"], ["arete", "housekeeping"]],
  ["hunt_nights", ["housekeeping", "arete"], ["rnd"]],
  ["cards", ["arete", "housekeeping"], ["rnd"]],
  ["expense_ranks", ["arete"], ["rnd", "housekeeping"]],
  ["tickets", ["arete", "housekeeping"], ["rnd"]],
];

runCase(async (t) => {
  const house = await laneHouse(t, "lane-stamps");
  await makeStore(house);
  let { stamps: now, ran } = await readStamps(house);
  if (now === null) return broken("`dispatcher lane-fingerprints` printed no lane's stamp (exit " + ran.code + "): " + (ran.out + ran.err).trim().split("\n").slice(-2).join(" ").slice(0, 300));
  const absent = LANES.filter((lane) => now[lane] === undefined);
  if (absent.length) return broken("the verb printed no stamp for " + absent.join(", ") + ": " + ran.out.trim().slice(0, 200));

  const said = [];
  for (const [table, must, never] of WRITES) {
    await insertRow(house, table);
    const next = await readStamps(house);
    if (next.stamps === null) return broken("after a " + table + " row the verb printed no stamps: " + (next.ran.out + next.ran.err).trim().slice(0, 200));
    const went = moved(now, next.stamps).filter((lane) => lane !== "board");
    const missed = must.filter((lane) => !went.includes(lane));
    const extra = went.filter((lane) => never.includes(lane));
    if (missed.length || extra.length) {
      return broken("a " + table + " row moved [" + (went.join(", ") || "no lane") + "]; " + (missed.length ? "it must move " + missed.join(", ") + "; " : "") + (extra.length ? "it must not move " + extra.join(", ") : ""));
    }
    said.push(table + "→[" + (went.join(",") || "none") + "]");
    now = next.stamps;
  }

  const bad = await screensDraw(["rnd", "rnd-arete", "rnd-housekeeping"]);
  if (bad?.cannotRun) return cannotRun(bad.cannotRun);
  if (bad) return broken("a lane screen did not draw: " + bad.broken);
  return held("each row moved only its lane's stamp (" + said.join(" ") + "); the three lane screens drew at 1440x900 and 390x844");
});
