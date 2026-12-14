// Chat's TaskListContent makes a row only of a line that starts with a task number ('#n', '- #n', indented), so a note
// line naming '#42' (a PR number) is no row, and two lines naming the same '#n' draw two rows with no duplicate React key
// (card c-2608).
//
// The component is built from disk and drawn with React 18.3.1's development UMD build — the one that logs a duplicate
// key — on a fresh page of the checks browser under a made-up origin (lib/task_list_content.mjs), at 1440x900 and
// 390x844. Nothing is written.
//
// protects: src/modules/chat/tools/ContentRenderers/TaskListContent.tsx
// writes: none

import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { REL, REPO, SIZES, drawAt, missingReact, openPage, sizeName } from "../lib/task_list_content.mjs";

const FILE = path.join(REPO, REL);
const CONTENT = ["#7. [pending] First task", "Note: see PR #42 for context", "#7. [completed] First task again"].join("\n");

function judge(drawn) {
  if (drawn.fail) return [drawn.fail];
  const fails = [];
  const { rows, head } = drawn.roots[0];
  const ids = rows.map((r) => "#" + r.id);
  if (ids.join(",") !== "#7,#7") fails.push("rows drawn " + (ids.join(",") || "none") + ", want #7,#7");
  if (ids.includes("#42")) fails.push("the note line naming #42 became a row");
  if (head !== "1/2") fails.push("header reads " + (head || "nothing") + ", want 1/2 completed");
  const dup = drawn.logged.find((line) => /same key/i.test(line));
  if (dup) fails.push("React logged a duplicate key (" + dup.split("\n")[0].slice(0, 90) + ")");
  if (drawn.errors.length) fails.push("page error: " + drawn.errors[0]);
  return fails;
}

runCase(async (t) => {
  const gone = missingReact(true);
  if (gone) return cannotRun("React 18's development UMD build is not at " + gone);
  if (!fs.existsSync(FILE)) return broken(REL + ": the file is gone");
  const page = await openPage(t);
  const seen = new Map();
  for (const size of SIZES) {
    for (const fail of judge(await drawAt(page, FILE, [CONTENT], size, true))) seen.set(fail, [...(seen.get(fail) || []), sizeName(size)]);
  }
  if (seen.size) {
    return broken(REL + ": " + Array.from(seen).map(([f, s]) => (s.length === SIZES.length ? f : f + " (" + s.join(",") + ")")).join("; "));
  }
  return held(REL + " at 1440x900 and 390x844: two '#7' lines draw two rows with no duplicate key, the '#42' note line is no row, header 1/2 completed");
});