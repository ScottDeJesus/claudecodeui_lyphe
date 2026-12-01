// protects: cases/warden/warden-db-read-hands-a-diagnosis-no-credential-from-a-secret-column.mjs, cases/warden, cases/ownsuite, cases
// writes: none
//
// Every case file of this suite (cases/<area>/<stem>.mjs|.ts, lib/ aside) states exactly one writes: line in its first
// 30 lines, and it says none or live (hooks/cases/suite_files.header's whole vocabulary). Any other word is a problem
// line on every 'cases suites' read, the case is read as live and kept out of the night's run, and the EIS app's case
// that promises this suite loads clean reads BROKEN. On 2026-11-29 the warden db-read case landed saying
// the word scratch on its writes line (one mkdtemp folder ...); a folder a case makes and removes itself is what none covers, so its
// header says none and keeps the temporary-folder note on a comment line of its own.
//
// To see it fail: set any case's writes: line to 'writes: scratch' and it reads BROKEN naming that file.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CASES = path.join(REPO, "cases");
const CASES_CLI = path.join(os.homedir(), ".claude/scripts/cases");
const EXTS = [".mjs", ".ts"];
const HEADER_LINES = 30;
const VOCABULARY = ["none", "live"];
const WRITES_RE = /^\s*(?:\/\/+|#+|\/?\*+)\s*writes:(.*)$/;
const WARDEN = path.join(CASES, "warden", "warden-db-read-hands-a-diagnosis-no-credential-from-a-secret-column.mjs");
const TEMP_NOTE_RE = /mkdtemp|temp(orary)? folder|scratch folder/i;
const PROBLEM_RE = /writes: .* is not none or live|no writes: line|writes: stated more than once/;
const CLI_TIMEOUT_MS = 120000;

const rel = (file) => path.relative(REPO, file);

/** Every case file under cases/<area>/, lib/ aside. */
function caseFiles() {
  const out = [];
  for (const area of fs.readdirSync(CASES, { withFileTypes: true })) {
    if (!area.isDirectory() || area.name === "lib" || area.name.startsWith(".")) continue;
    for (const entry of fs.readdirSync(path.join(CASES, area.name), { withFileTypes: true })) {
      if (entry.isFile() && EXTS.includes(path.extname(entry.name))) out.push(path.join(CASES, area.name, entry.name));
    }
  }
  return out;
}

/** The writes: values among a file's first lines, and those lines. */
function headerOf(file) {
  const lines = fs.readFileSync(file, "utf8").split("\n").slice(0, HEADER_LINES);
  const writes = lines.map((line) => line.match(WRITES_RE)).filter(Boolean).map((m) => m[1].trim());
  return { lines, writes };
}

runCase(async () => {
  const wrong = [];
  const files = caseFiles();
  const stems = [];
  for (const file of files) {
    stems.push(path.basename(file, path.extname(file)));
    const { writes } = headerOf(file);
    if (writes.length !== 1) wrong.push(rel(file) + ": " + writes.length + " writes: lines in its first " + HEADER_LINES);
    else if (!VOCABULARY.includes(writes[0])) wrong.push(rel(file) + ": writes: " + writes[0].slice(0, 80) + " is not none or live");
  }
  if (!fs.existsSync(WARDEN)) wrong.push(rel(WARDEN) + " is gone");
  else {
    const { lines, writes } = headerOf(WARDEN);
    if (writes.length !== 1 || writes[0] !== "none") wrong.push(rel(WARDEN) + ": writes: does not say exactly none");
    if (!lines.some((line) => !WRITES_RE.test(line) && TEMP_NOTE_RE.test(line))) wrong.push(rel(WARDEN) + ": its header no longer notes the temporary folder on a line of its own");
  }
  const run = spawnSync(CASES_CLI, ["suites"], { encoding: "utf8", timeout: CLI_TIMEOUT_MS });
  if (run.error) wrong.push("cases suites would not run: " + String(run.error.message).split("\n")[0]);
  else {
    const text = (run.stdout || "") + (run.stderr || "");
    const named = text.split("\n").filter((line) => PROBLEM_RE.test(line) && (line.includes("claudecodeui_lyphe/cases/") || stems.some((stem) => line.includes(stem))));
    for (const line of named) wrong.push("cases suites: " + line.trim().slice(0, 240));
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held(files.length + " case files, each with one writes: line saying none or live; " + rel(WARDEN) + " says none and keeps its temporary-folder note; cases suites names no writes: problem in this repo");
});
