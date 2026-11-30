// protects: cases/walk/cloudcli-walk-ready-landmark-matches-src.mjs, walk/app.mjs
// writes: none
//
// The landmark case ties walk/app.mjs's landmarks to src so a renamed control shows at the change (card: the app sometimes
// fails to load the workspace for a while, then the check gives up). ready()'s FIRST landmark is the shell, a navigation
// sought by name; a miss of it is still faulted "app-down", the very misreport the card is about. This case renames that
// navigation in a scratch copy of the adapter and runs the landmark case against the copy: it must read BROKEN.

import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const ADAPTER = "/home/lyphe/.claude/claudecodeui_lyphe/walk/app.mjs";
const LANDMARK_CASE = "/home/lyphe/.claude/claudecodeui_lyphe/cases/walk/cloudcli-walk-ready-landmark-matches-src.mjs";
const SHELL = /getByRole\(\s*(['"])navigation\1\s*,\s*\{\s*name:\s*(['"])(.+?)\2/;
const RENAMED = "Case-Renamed-Shell-Zq";

function runNode(file, arg) {
  return new Promise((resolve) => {
    execFile(process.execPath, [file, arg], { encoding: "utf8", env: process.env, timeout: 60000 }, (error, stdout, stderr) => {
      resolve({ code: error ? (typeof error.code === "number" ? error.code : null) : 0, stdout, stderr });
    });
  });
}

runCase(async (t) => {
  for (const file of [ADAPTER, LANDMARK_CASE]) if (!fs.existsSync(file)) return cannotRun(file + " is missing");
  const code = fs.readFileSync(ADAPTER, "utf8");
  const shell = code.match(SHELL);
  if (!shell) return broken("walk/app.mjs: ready() seeks no named navigation shell to rename");
  const copy = path.join(await scratchDir(t, "shell-renamed"), "app.mjs");
  fs.writeFileSync(copy, code.replace(shell[0], shell[0].replace(shell[3], RENAMED)));
  const ran = await runNode(LANDMARK_CASE, copy);
  const line = ran.stdout.split("\n").map((l) => l.trim()).filter(Boolean).pop() ?? ran.stderr.trim().split("\n").pop() ?? "";
  if (/^CANNOT RUN/.test(line)) return cannotRun("the landmark case could not run: " + line.slice(0, 200));
  if (/^BROKEN/.test(line) && line.includes(RENAMED)) return held('a copy whose shell navigation "' + shell[3] + '" is renamed reads ' + line.slice(0, 220));
  return broken("cases/walk/cloudcli-walk-ready-landmark-matches-src.mjs: a copy of walk/app.mjs whose shell navigation \"" + shell[3] + "\" is renamed reads " + line.slice(0, 200) + " — a renamed shell, still faulted app-down by ready(), never shows at the change");
});
