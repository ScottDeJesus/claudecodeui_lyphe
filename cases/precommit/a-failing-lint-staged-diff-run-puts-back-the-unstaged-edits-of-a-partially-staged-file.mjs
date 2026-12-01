// protects: node_modules/lint-staged/lib/state.js, .husky/pre-commit
// writes: none
//
// A failing lint-staged run must leave a partially staged file's unstaged hunk in the working tree. lint-staged 16.3.2
// hides those hunks with git checkout --force before its tasks, and its restoreUnstagedChangesSkipped (lib/state.js)
// lost the return of its revert-off branch, so a run with no backup stash (--diff, --no-stash) skipped the restore and
// the edits were gone. The case builds a scratch git repo whose a.js has one staged and one unstaged hunk and whose only
// task fails, runs the repo's installed lint-staged in it as the hook does (no flags), with --diff=HEAD and with
// --no-stash, and reads a.js and the index after each.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = "/home/lyphe/.claude/claudecodeui_lyphe";
const BIN = path.join(REPO, "node_modules/lint-staged/bin/lint-staged.js");
const STATE = "node_modules/lint-staged/lib/state.js";
const MODES = [["the hook's run", []], ["--diff=HEAD", ["--diff=HEAD"]], ["--no-stash", ["--no-stash"]]];
const BASE = Array.from({ length: 30 }, (_, i) => "export const v" + i + " = " + i + ";");
const STAGED = "export const v0 = 'STAGED';";
const UNSTAGED = "export const v29 = 'UNSTAGED';";
const IDENTITY = ["-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null"];

function quietEnv() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith("GIT_")) delete env[key];
  return {
    ...env,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_AUTHOR_NAME: "case",
    GIT_AUTHOR_EMAIL: "case@example.invalid",
    GIT_COMMITTER_NAME: "case",
    GIT_COMMITTER_EMAIL: "case@example.invalid",
    CI: "1",
    FORCE_COLOR: "0",
    NO_COLOR: "1",
  };
}
const ENV = quietEnv();

function git(dir, args) {
  const run = spawnSync("git", [...IDENTITY, ...args], { cwd: dir, env: ENV, encoding: "utf8" });
  if (run.status !== 0) throw new Error("git " + args.join(" ") + " failed: " + String(run.stderr || run.stdout).trim().split("\n")[0]);
  return run.stdout;
}

async function oneRun(t, label, flags) {
  const dir = await scratchDir(t, "lint-staged" + label.replace(/[^a-z]+/g, "-"));
  const file = path.join(dir, "a.js");
  git(dir, ["init", "-q"]);
  fs.writeFileSync(file, BASE.join("\n") + "\n");
  fs.writeFileSync(path.join(dir, "fail.cjs"), "process.exit(1);\n");
  fs.writeFileSync(path.join(dir, ".lintstagedrc.json"), JSON.stringify({ "*.js": "node fail.cjs" }));
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-q", "-m", "base"]);
  const lines = [...BASE];
  lines[0] = STAGED;
  fs.writeFileSync(file, lines.join("\n") + "\n");
  git(dir, ["add", "a.js"]);
  lines[29] = UNSTAGED;
  fs.writeFileSync(file, lines.join("\n") + "\n");
  const status = git(dir, ["status", "--porcelain", "--", "a.js"]).trim();
  if (status !== "MM a.js") throw new Error("a.js is not partially staged before the run (" + status + ")");
  const run = spawnSync(process.execPath, [BIN, ...flags], { cwd: dir, env: ENV, encoding: "utf8", timeout: 90000 });
  const tree = fs.readFileSync(file, "utf8");
  const index = git(dir, ["show", ":a.js"]);
  const said = (String(run.stdout) + String(run.stderr)).replace(/\s+/g, " ").trim().slice(-200);
  return { code: run.status, said, keptUnstaged: tree.includes(UNSTAGED), keptStaged: index.includes(STAGED) };
}

runCase(async (t) => {
  if (!fs.existsSync(BIN)) return cannotRun("no lint-staged at " + BIN);
  const lost = [];
  const kept = [];
  for (const [label, flags] of MODES) {
    let r;
    try {
      r = await oneRun(t, label, flags);
    } catch (error) {
      return cannotRun(label + ": " + String(error?.message ?? error));
    }
    if (r.code === 0) return cannotRun(label + ": lint-staged exited 0 though its only task fails, so nothing was exercised — " + r.said);
    if (!r.keptUnstaged) lost.push(label + " (exit " + r.code + ") left a.js without its unstaged hunk");
    if (!r.keptStaged) lost.push(label + " (exit " + r.code + ") left the index without the staged hunk");
    if (r.keptUnstaged && r.keptStaged) kept.push(label);
  }
  if (lost.length) {
    return broken(STATE + ": a failing task's " + lost.join("; ") + " — restoreUnstagedChangesSkipped skipped putting the hidden hunks back" + (kept.length ? "; kept by " + kept.join(", ") : ""));
  }
  return held("a failing task's run kept a.js's unstaged hunk in the tree and its staged hunk in the index under " + kept.join(", "));
});
