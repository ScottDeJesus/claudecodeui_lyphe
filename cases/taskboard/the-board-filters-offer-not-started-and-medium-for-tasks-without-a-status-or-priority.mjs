// protects: src/modules/task-master/hooks/useTaskBoardState.ts, src/modules/task-master/utils/taskKanban.ts, src/modules/task-master/TaskFiltersPanel.tsx
// writes: none
//
// The task board's Status and Priority filter lists offer the values the filter itself compares: a task with no status (or a blank
// one) is matched under pending and one with no priority under medium, so a board that holds such tasks offers "Not started" and
// "Medium", and picking them isolates exactly those tasks, the ones the Not started column holds (card c-2696). Offering them where
// no task carries the value would be wrong too: the lists hold the values tasks have, written or defaulted, and nothing else.
//
// useTaskBoardState feeds TaskFiltersPanel and TaskBoardContent, built from disk and drawn with React 18.3.1's UMD build on a fresh
// page of the checks browser under a made-up origin (lib/task_board_filter.mjs), at 1440x900 and 390x844. Nothing is written.

import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { HOOK, KANBAN, REPO, SIZES, missingReact, openBoard, openPage, sizeName } from "../lib/task_board_filter.mjs";

const T = (id, title, extra) => ({ id, title, ...extra });
// None written as pending or medium: Alpha has neither, Bravo a blank status.
const WITHOUT = [
  T(1, "Alpha has neither"),
  T(2, "Bravo blank status", { status: "  ", priority: "high" }),
  T(3, "Charlie finished", { status: "done", priority: "low" }),
  T(4, "Delta started", { status: "in-progress", priority: "high" }),
];
// Every value written, none pending or medium.
const WRITTEN = [
  T(1, "Echo", { status: "done", priority: "high" }),
  T(2, "Foxtrot", { status: "in-progress", priority: "low" }),
];
const titles = (cards) => cards.map((c) => c.title).sort().join(" | ");

async function judgeWithout(run) {
  const out = [];
  const before = await run.read();
  const pendingColumn = before.columns.find((c) => c.heading === "Not started");
  const columnTitles = pendingColumn ? titles(pendingColumn.cards) : "";
  if (columnTitles !== "Alpha has neither | Bravo blank status") out.push([KANBAN, "the Not started column holds '" + columnTitles + "', want Alpha and Bravo"]);
  if (!before.statuses.includes("Not started")) out.push([HOOK, "the Status list offers [" + before.statuses.join(", ") + "], no 'Not started' for the tasks with no status or a blank one"]);
  if (!before.priorities.includes("Medium")) out.push([HOOK, "the Priority list offers [" + before.priorities.join(", ") + "], no 'Medium' for the task with no priority"]);
  if (before.statuses.includes("")) out.push([HOOK, "the Status list offers a nameless row for the blank status"]);

  if (await run.press("Status", "Not started")) {
    const shown = titles((await run.read()).shown);
    if (shown !== columnTitles) out.push([HOOK, "choosing Not started shows '" + shown + "', want what the Not started column holds ('" + columnTitles + "')"]);
    await run.reset();
  }
  if (await run.press("Priority", "Medium")) {
    const shown = titles((await run.read()).shown);
    if (shown !== "Alpha has neither") out.push([HOOK, "choosing Medium shows '" + shown + "', want only 'Alpha has neither'"]);
    await run.reset();
  }
  return out;
}

async function judgeWritten(run) {
  const out = [];
  const read = await run.read();
  for (const [list, words, no] of [["Status", read.statuses, "Not started"], ["Priority", read.priorities, "Medium"]]) {
    if (words.includes(no)) out.push([HOOK, "the " + list + " list offers '" + no + "' though no task carries it (" + words.join(", ") + ")"]);
  }
  for (const want of ["Done", "Being worked on"]) if (!read.statuses.includes(want)) out.push([HOOK, "the Status list lost '" + want + "' (" + read.statuses.join(", ") + ")"]);
  for (const want of ["High", "Low"]) if (!read.priorities.includes(want)) out.push([HOOK, "the Priority list lost '" + want + "' (" + read.priorities.join(", ") + ")"]);
  return out;
}

runCase(async (t) => {
  const gone = missingReact(false);
  if (gone) return cannotRun("React 18's UMD build is not at " + gone);
  if (!fs.existsSync(path.join(REPO, HOOK))) return broken(HOOK + ": the file is gone");
  const seen = new Map();
  for (const size of SIZES) {
    for (const [tasks, judge] of [[WITHOUT, judgeWithout], [WRITTEN, judgeWritten]]) {
      const page = await openPage(t);
      const run = await openBoard(page, tasks, size);
      const found = run.fail ? [[HOOK, run.fail]] : await judge(run);
      for (const [place, msg] of found) {
        const key = place + ": " + msg;
        seen.set(key, [...(seen.get(key) || []), sizeName(size)]);
      }
    }
  }
  if (seen.size) return broken(fold(seen));
  return held("at 1440x900 and 390x844 a board with tasks lacking a status or priority offers Not started and Medium and each isolates the right tasks; a board with every value written offers neither");
});

/** Fold the findings of every size into one line each, naming the sizes that differ. */
function fold(seen) {
  return Array.from(seen).map(([f, s]) => (s.length === SIZES.length ? f : f + " (" + s.join(",") + ")")).join("; ");
}
