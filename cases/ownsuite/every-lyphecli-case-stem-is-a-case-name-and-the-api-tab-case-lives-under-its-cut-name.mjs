// protects: cases/client/api-tab-holds-overview-jev-deepseek-gemini-sub-tabs-opens-a-kept-gemini-and-falls-to-overview-otherwise.ts, cases/client/api-tab-holds-overview-jev-deepseek-gemini-sub-tabs-opens-a-kept-gemini-and-falls-to-overview.ts, cases/client, cases/cases.toml
// writes: none
//
// Every case file of this suite (cases/<area>/<stem>.mjs|.ts, lib/ aside) has a stem that is a case name: a lowercase
// dashed word of at most 100 characters (store.NAME_RULE). A stem past it is a problem line on every 'cases suites'
// read, and the EIS app's case that promises this suite loads clean reads BROKEN. On 2026-11-28 the API-tab case was
// renamed by hand to a 103-character stem ending -falls-to-overview-otherwise; it lives under the name 'cases add'
// stores for it, ...-falls-to-overview, and the long file is gone. The cut name is a lyphecli case in the store (draft
// or active, never only retired), its file still the API-tab check (its protects: names ApiPanel.tsx), and
// 'cases suites' prints no "is not a case name" line for a file of this repo.
//
// To see it fail: copy any case to a stem of 101 characters under cases/client/ and it reads BROKEN naming that file.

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
const NAME_MAX = 100;
const NAME_RE = /^[a-z0-9][a-z0-9-]*$/; // the store's own (dispatcher/store.py NAME_RE): a name cut at 100 may end in a dash
const CUT = "api-tab-holds-overview-jev-deepseek-gemini-sub-tabs-opens-a-kept-gemini-and-falls-to-overview";
const LONG = path.join(CASES, "client", CUT + "-otherwise.ts");
const CLI_TIMEOUT_MS = 120000;

const rel = (file) => path.relative(REPO, file);

/** Every case file under cases/<area>/, lib/ aside: [absolute path, stem]. */
function caseFiles() {
  const out = [];
  for (const area of fs.readdirSync(CASES, { withFileTypes: true })) {
    if (!area.isDirectory() || area.name === "lib" || area.name.startsWith(".")) continue;
    for (const entry of fs.readdirSync(path.join(CASES, area.name), { withFileTypes: true })) {
      const ext = path.extname(entry.name);
      if (!entry.isFile() || !EXTS.includes(ext)) continue;
      out.push([path.join(CASES, area.name, entry.name), entry.name.slice(0, -ext.length)]);
    }
  }
  return out;
}

/** The cases verb's stdout and stderr together; null with the reason when it would not run. */
function casesSays(args) {
  const run = spawnSync(CASES_CLI, args, { encoding: "utf8", timeout: CLI_TIMEOUT_MS });
  if (run.error) return { text: null, why: String(run.error.message).split("\n")[0] };
  return { text: (run.stdout || "") + (run.stderr || ""), why: "" };
}

runCase(async () => {
  const wrong = [];
  const files = caseFiles();
  for (const [file, stem] of files) {
    if (stem.length > NAME_MAX || !NAME_RE.test(stem)) wrong.push(rel(file) + ": stem of " + stem.length + " characters is not a case name");
  }
  if (fs.existsSync(LONG)) wrong.push(rel(LONG) + " is still there");
  const kept = EXTS.map((ext) => path.join(CASES, "client", CUT + ext)).find((file) => fs.existsSync(file));
  if (!kept) wrong.push("cases/client/ holds no " + CUT + ".ts or .mjs");
  else if (!/^\/\/\s*protects:.*src\/modules\/api-tab\/ApiPanel\.tsx/m.test(fs.readFileSync(kept, "utf8"))) wrong.push(rel(kept) + "'s protects: does not name src/modules/api-tab/ApiPanel.tsx");
  const listed = casesSays(["list", "--suite", "lyphecli"]);
  if (listed.text === null) wrong.push("cases list --suite lyphecli would not run: " + listed.why);
  else if (!new RegExp("(^|[^a-z0-9-])" + CUT + "([^a-z0-9-]|$)", "m").test(listed.text)) wrong.push("cases list --suite lyphecli holds no case named " + CUT);
  const suites = casesSays(["suites"]);
  if (suites.text === null) wrong.push("cases suites would not run: " + suites.why);
  else {
    const named = suites.text.split("\n").filter((line) => line.includes("is not a case name") && (line.includes(CASES + "/") || line.includes("claudecodeui_lyphe/cases/")));
    for (const line of named) wrong.push("cases suites: " + line.trim().slice(0, 240));
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held(files.length + " case files, every stem a case name; " + rel(kept) + " is a lyphecli case and cases suites names no file of this repo as not a case name");
});
