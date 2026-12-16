// protects: src/modules/task-master/utils/taskSorting.ts, src/modules/task-master/utils/taskKanban.ts
// writes: none
//
// What a task is filed under when its status or priority is not written, the sorter and the kanban agree on it (card c-2696): a
// blank or missing status is pending (the Not started column; the sort ranks it with the pending tasks, before in-progress and
// done), and a missing priority is medium (ranked between low and high). A blank status is not an unknown status that falls to
// the far end.
//
// sortTasks runs in the page over the same tasks the built board draws (lib/task_board_filter.mjs), at 1440x900 and 390x844.
// Nothing is written.

import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { KANBAN, REPO, SIZES, SORTING, missingReact, openBoard, openPage, sizeName } from "../lib/task_board_filter.mjs";

const T = (id, title, extra) => ({ id, title, ...extra });
const TASKS = [
  T(1, "Alpha finished", { status: "done", priority: "high" }),
  T(2, "Bravo blank status", { status: "  ", priority: "low" }),
  T(3, "Charlie neither"),
  T(4, "Delta written pending", { status: "pending", priority: "medium" }),
  T(5, "Echo started", { status: "in-progress", priority: "high" }),
];
const PENDING = [2, 3, 4];

const key = (ids) => ids.slice().sort((a, b) => a - b).join(",");

/** The ids of a sorted list as groups, each group the next n of the list read as a set. */
function groups(ids, sizes) {
  const out = [];
  let at = 0;
  for (const n of sizes) {
    out.push(key(ids.slice(at, at + n)));
    at += n;
  }
  return out;
}

async function judge(run) {
  const out = [];
  const want = (label, order, ids, sizes, sets) => {
    const got = groups(ids, sizes).join(" | ");
    const wanted = sets.map(key).join(" | ");
    if (got !== wanted) out.push([SORTING, "sorting by " + label + " " + order + " gives #" + ids.join(", #") + "; want the groups " + wanted + " in that order"]);
  };
  want("status", "asc", await run.sorted("status", "asc"), [3, 1, 1], [PENDING, [5], [1]]);
  want("status", "desc", await run.sorted("status", "desc"), [1, 1, 3], [[1], [5], PENDING]);
  want("priority", "asc", await run.sorted("priority", "asc"), [1, 2, 2], [[2], [3, 4], [1, 5]]);
  want("priority", "desc", await run.sorted("priority", "desc"), [2, 2, 1], [[1, 5], [3, 4], [2]]);

  const { columns } = await run.read();
  const column = columns.find((c) => c.heading === "Not started");
  const held = column ? column.cards.map((c) => c.title).sort().join(" | ") : "(no Not started column)";
  if (held !== "Bravo blank status | Charlie neither | Delta written pending") out.push([KANBAN, "the Not started column holds '" + held + "', want the blank-status, the no-status and the written pending tasks"]);
  return out;
}

runCase(async (t) => {
  const gone = missingReact(false);
  if (gone) return cannotRun("React 18's UMD build is not at " + gone);
  for (const rel of [SORTING, KANBAN]) if (!fs.existsSync(path.join(REPO, rel))) return broken(rel + ": the file is gone");
  const seen = new Map();
  for (const size of SIZES) {
    const page = await openPage(t);
    const run = await openBoard(page, TASKS, size);
    for (const [place, msg] of run.fail ? [[SORTING, run.fail]] : await judge(run)) {
      const k = place + ": " + msg;
      seen.set(k, [...(seen.get(k) || []), sizeName(size)]);
    }
  }
  if (seen.size) return broken(fold(seen));
  return held("at 1440x900 and 390x844 a blank or missing status sorts and sits with pending, a missing priority sorts with medium, both ways");
});

/** Fold the findings of every size into one line each, naming the sizes that differ. */
function fold(seen) {
  return Array.from(seen).map(([f, s]) => (s.length === SIZES.length ? f : f + " (" + s.join(",") + ")")).join("; ");
}
