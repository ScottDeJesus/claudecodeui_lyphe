// A task whose status is not one of the seven kanban columns (TaskMaster's status is an open string: "completed",
// "in_progress", a typo, a status a newer TaskMaster invented) is shown on the board, not dropped (card c-2695). The columns
// buildKanbanColumns builds hold every task once, each unknown status has a column headed with that raw status in the drawn
// board, the card's badge (taskStatusLabel) reads the raw status and never "Not started", the seven known columns keep their
// words, and sorting by status still puts an unknown status last (taskSorting.ts, a look-alike that already held).
//
// The board is built from disk and drawn with React 18.3.1's UMD build on a fresh page of the checks browser under a made-up
// origin (lib/task_board_content.mjs), at 1440x900 and 390x844. Nothing is written.
//
// protects: src/modules/task-master/utils/taskKanban.ts, src/modules/task-master/TaskBoardContent.tsx, src/modules/task-master/utils/taskSorting.ts
// writes: none

import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { CONTENT, KANBAN, REPO, SIZES, SORTING, drawBoard, missingReact, openPage, sizeName } from "../lib/task_board_content.mjs";

const T = (id, status, title) => (status === undefined ? { id, title } : { id, status, title });
const TASKS = [
  T(1, "pending", "Alpha waiting job"),
  T(2, "completed", "Bravo finished elsewhere"),
  T(3, "in_progress", "Charlie started elsewhere"),
  T(4, "done", "Delta shipped job"),
  T(5, undefined, "Echo unset job"),
  T(6, "completed", "Foxtrot also finished elsewhere"),
];
const UNKNOWN = { completed: [2, 6], in_progress: [3] };
const KNOWN_WORDS = ["Not started", "Being worked on", "Done"];
const title = (id) => TASKS.find((x) => x.id === id).title;

/** [place, message] pairs for one size. */
function judge(drawn) {
  if (drawn.fail) return [[KANBAN, drawn.fail]];
  const out = [];
  const { cols, drawn: board, sorted } = drawn;

  // buildKanbanColumns: every task in exactly one column.
  const seen = new Map();
  for (const c of cols) for (const id of c.ids) seen.set(id, (seen.get(id) || 0) + 1);
  const lost = TASKS.filter((x) => !seen.has(String(x.id))).map((x) => "#" + x.id + " (" + (x.status ?? "no status") + ")");
  const twice = TASKS.filter((x) => seen.get(String(x.id)) > 1).map((x) => "#" + x.id);
  if (lost.length) out.push([KANBAN, "buildKanbanColumns puts " + lost.join(", ") + " in no column"]);
  if (twice.length) out.push([KANBAN, "buildKanbanColumns puts " + twice.join(", ") + " in more than one column"]);
  for (const [status, ids] of Object.entries(UNKNOWN)) {
    const col = cols.find((c) => c.title === status || c.status === status);
    if (!col) {
      out.push([KANBAN, "buildKanbanColumns builds no column for status '" + status + "'"]);
      continue;
    }
    if (col.title !== status) out.push([KANBAN, "the '" + status + "' column is titled '" + col.title + "', want the raw status"]);
    if (col.ids.slice().sort().join() !== ids.map(String).join()) out.push([KANBAN, "the '" + status + "' column holds #" + col.ids.join(", #") + ", want #" + ids.join(", #")]);
  }

  // TaskBoardContent: what the board draws.
  const cards = board.flatMap((c) => c.cards.map((card) => ({ ...card, heading: c.heading })));
  for (const x of TASKS) {
    const n = cards.filter((c) => c.title === x.title).length;
    if (n !== 1) out.push([CONTENT, "the board draws '" + x.title + "' " + n + " times, want 1"]);
  }
  for (const [status, ids] of Object.entries(UNKNOWN)) {
    const col = board.find((c) => c.heading === status);
    if (!col) {
      out.push([CONTENT, "the board has no column headed '" + status + "' (headings: " + board.map((c) => c.heading).join(" | ") + ")"]);
      continue;
    }
    if (col.count !== String(ids.length) || col.cards.length !== ids.length) out.push([CONTENT, "the '" + status + "' column shows count " + col.count + " and " + col.cards.length + " cards, want " + ids.length]);
    for (const id of ids) if (!col.cards.some((c) => c.title === title(id))) out.push([CONTENT, "the '" + status + "' column does not draw '" + title(id) + "'"]);
  }
  for (const word of KNOWN_WORDS) if (!board.some((c) => c.heading === word)) out.push([CONTENT, "the known column '" + word + "' is gone from the board"]);

  // taskStatusLabel: the badge on a card.
  for (const [status, ids] of Object.entries(UNKNOWN)) {
    for (const id of ids) {
      const card = cards.find((c) => c.title === title(id));
      if (card && !card.badge.endsWith(status)) out.push([KANBAN, "taskStatusLabel: the card '" + card.title + "' (status " + status + ") has a badge reading '" + card.badge + "', want it to end with '" + status + "'"]);
    }
  }

  // taskSorting: unknown statuses sort last (a look-alike that already held).
  const tail = sorted.slice(-3).sort().join();
  if (tail !== "2,3,6") out.push([SORTING, "sorting by status ends with #" + sorted.slice(-3).join(", #") + ", want the unknown-status tasks #2, #3, #6 last"]);
  return out;
}

runCase(async (t) => {
  const gone = missingReact(false);
  if (gone) return cannotRun("React 18's UMD build is not at " + gone);
  for (const rel of [KANBAN, CONTENT, SORTING]) if (!fs.existsSync(path.join(REPO, rel))) return broken(rel + ": the file is gone");
  const page = await openPage(t);
  const seen = new Map();
  for (const size of SIZES) {
    for (const [place, msg] of judge(await drawBoard(page, TASKS, size))) {
      const key = place + ": " + msg;
      seen.set(key, [...(seen.get(key) || []), sizeName(size)]);
    }
  }
  if (seen.size) {
    return broken(Array.from(seen).map(([f, s]) => (s.length === SIZES.length ? f : f + " (" + s.join(",") + ")")).join("; "));
  }
  return held("at 1440x900 and 390x844 the board draws all six tasks once; 'completed' (#2, #6) and 'in_progress' (#3) each have a column headed with the raw status, their badges read it, the known columns keep their words and unknown statuses sort last");
});
