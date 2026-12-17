// protects: src/modules/task-master/TaskCard.tsx, src/modules/task-master/modals/TaskDetailModal.tsx
// writes: none
//
// A task with no priority is filed under medium by the board's filter and sorter, so its card and its detail modal say Medium too,
// word for word what a task written as medium says, never "Priority not set" (card c-2696). A task whose priority is written keeps
// its own word.
//
// TaskBoardContent draws the cards under the hook, and TaskDetailModal opens over a stand-in task-master context and api, built
// from disk and drawn with React 18.3.1's UMD build on a fresh page of the checks browser under a made-up origin
// (lib/task_board_filter.mjs), at 1440x900 and 390x844. Nothing is written.

import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { CARD, MODAL, REPO, SIZES, missingReact, openBoard, openPage, sizeName } from "../lib/task_board_filter.mjs";

const T = (id, title, priority) => (priority === undefined ? { id, title } : { id, title, priority });
const TASKS = [T(1, "Alpha no priority"), T(2, "Bravo written high", "high"), T(3, "Charlie written low", "low"), T(4, "Delta written medium", "medium")];

async function judge(run) {
  const out = [];
  const { shown } = await run.read();
  const card = (title) => (shown.find((c) => c.title === title) || { priority: "(not drawn)" }).priority;
  const missing = card("Alpha no priority");
  const medium = card("Delta written medium");
  if (!/medium/i.test(medium)) out.push([CARD, "the card of the task written as medium reads '" + medium + "'"]);
  if (missing !== medium) out.push([CARD, "the card of the task with no priority reads '" + missing + "', want what a written medium reads ('" + medium + "')"]);
  if (!/high/i.test(card("Bravo written high")) || !/low/i.test(card("Charlie written low"))) out.push([CARD, "a written high or low priority no longer reads its own word on the card"]);

  const words = {};
  for (const id of [1, 2, 3, 4]) words[id] = await run.modal(id);
  if (words[4] === null) return [...out, [MODAL, "the detail modal did not draw"]];
  if (words[4] !== "Medium") out.push([MODAL, "the detail modal of the task written as medium reads '" + words[4] + "', want Medium"]);
  if (words[1] !== words[4]) out.push([MODAL, "the detail modal of the task with no priority reads '" + words[1] + "', want what a written medium reads ('" + words[4] + "')"]);
  if (words[2] !== "High" || words[3] !== "Low") out.push([MODAL, "a written high or low priority reads '" + words[2] + "' and '" + words[3] + "' in the detail modal, want High and Low"]);
  return out;
}

runCase(async (t) => {
  const gone = missingReact(false);
  if (gone) return cannotRun("React 18's UMD build is not at " + gone);
  for (const rel of [CARD, MODAL]) if (!fs.existsSync(path.join(REPO, rel))) return broken(rel + ": the file is gone");
  const seen = new Map();
  for (const size of SIZES) {
    const page = await openPage(t);
    const run = await openBoard(page, TASKS, size);
    for (const [place, msg] of run.fail ? [[CARD, run.fail]] : await judge(run)) {
      const key = place + ": " + msg;
      seen.set(key, [...(seen.get(key) || []), sizeName(size)]);
    }
  }
  if (seen.size) return broken(fold(seen));
  return held("at 1440x900 and 390x844 a task with no priority reads exactly as a written medium on its card and in its detail modal, the written priorities keep their words");
});

/** Fold the findings of every size into one line each, naming the sizes that differ. */
function fold(seen) {
  return Array.from(seen).map(([f, s]) => (s.length === SIZES.length ? f : f + " (" + s.join(",") + ")")).join("; ");
}
