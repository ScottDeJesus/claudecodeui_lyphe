// Chat's TaskListContent reads every line shape its own comment documents: a '(status: x)' suffix sets the row's status
// (an in-progress task no longer draws as a pending circle), and a trailing '(owner: <any text>)' — hyphens included —
// and 'blockedBy: [...]' are taken out of the visible subject, while '[status]' prefixes and '- #n' lines still read
// (card c-2608).
//
// The component is built from disk and drawn with React 18.3.1's UMD build on a fresh page of the checks browser under a
// made-up origin (lib/task_list_content.mjs), at 1440x900 and 390x844. Nothing is written.
//
// protects: src/modules/chat/tools/ContentRenderers/TaskListContent.tsx
// writes: none

import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { REL, REPO, SIZES, drawAt, missingReact, openPage, sizeName } from "../lib/task_list_content.mjs";

const FILE = path.join(REPO, REL);
const CONTENT = [
  "#15. Subject here (status: in_progress)",
  "#2 [completed] Fix (owner: some-agent)",
  "#3 [pending] Wire it (owner: soul-a) blockedBy: [1, 2]",
  "- #4 [in_progress] Plain (owner: agent)",
].join("\n");
const WANT = [["15", "in progress", "Subject here"], ["2", "completed", "Fix"], ["3", "pending", "Wire it"], ["4", "in progress", "Plain"]];
const LEFT = ["(status:", "(owner:", "blockedBy"];

function judge(drawn) {
  if (drawn.fail) return [drawn.fail];
  const fails = [];
  const { rows, head } = drawn.roots[0];
  for (const [id, status, subject] of WANT) {
    const row = rows.find((r) => r.id === id);
    if (!row) {
      fails.push("no row for #" + id);
      continue;
    }
    if (row.status !== status) fails.push("#" + id + " draws " + (row.status || "no status") + ", want " + status);
    if (!row.text.includes(subject)) fails.push("#" + id + " lost its subject '" + subject + "'");
    for (const word of LEFT) if (row.text.includes(word)) fails.push("#" + id + " still shows '" + word + "'");
  }
  if (rows.length !== WANT.length) fails.push(rows.length + " rows, want " + WANT.length);
  if (head !== "1/4") fails.push("header reads " + (head || "nothing") + ", want 1/4 completed");
  return fails;
}

runCase(async (t) => {
  const gone = missingReact(false);
  if (gone) return cannotRun("React 18's UMD build is not at " + gone);
  if (!fs.existsSync(FILE)) return broken(REL + ": the file is gone");
  const page = await openPage(t);
  const seen = new Map();
  for (const size of SIZES) {
    for (const fail of judge(await drawAt(page, FILE, [CONTENT], size, false))) seen.set(fail, [...(seen.get(fail) || []), sizeName(size)]);
  }
  if (seen.size) {
    return broken(REL + ": " + Array.from(seen).map(([f, s]) => (s.length === SIZES.length ? f : f + " (" + s.join(",") + ")")).join("; "));
  }
  return held(REL + " at 1440x900 and 390x844: '(status: in_progress)' draws in progress, '[completed]'/'[pending]'/'- #n [in_progress]' read, and no subject shows '(status:', '(owner:' or 'blockedBy'");
});