// protects: package.json, package-lock.json, scripts/, node_modules/lint-staged/lib/state.js
// writes: none
//
// The cure for lint-staged's skipped restore must survive the next npm install, so it has to come from what package.json
// lays down: a release that has the return back, or a postinstall that patches lib/state.js. The case fetches the release
// package-lock.json pins fresh from the registry (npm pack), lays it into a scratch copy of package.json, package-lock.json,
// scripts/ and patches/ whose other node_modules entries are links to the repo's, runs npm run postinstall there, and asks
// the resulting lib/state.js, and the installed one, whether a task failure with revert off still skips the restore.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = "/home/lyphe/.claude/claudecodeui_lyphe";
const STATE = "node_modules/lint-staged/lib/state.js";

/** What restoreUnstagedChangesSkipped answers for a task failure with revert off: falsy means it restores. */
async function skipsRestore(lib) {
  const state = await import(pathToFileURL(path.join(lib, "state.js")).href);
  const symbols = await import(pathToFileURL(path.join(lib, "symbols.js")).href);
  const ctx = { ...state.getInitialState({ revert: false }), errors: new Set([symbols.TaskError]) };
  return state.restoreUnstagedChangesSkipped(ctx);
}

const tail = (run) => (String(run.stdout || "") + String(run.stderr || "")).replace(/\s+/g, " ").trim().slice(-200);
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const shown = (value) => JSON.stringify(value).slice(0, 80);

/** Whether a plain npm range (exact, =, >=, ~ or ^ before one x.y.z) admits a version; null for any other form. */
function admits(range, version) {
  const m = /^\s*(\^|~|=|>=)?\s*v?(\d+)\.(\d+)\.(\d+)\s*$/.exec(range);
  const v = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!m || !v) return null;
  const [a, b, c] = [m[2], m[3], m[4]].map(Number);
  const [x, y, z] = [v[1], v[2], v[3]].map(Number);
  const order = x - a || y - b || z - c;
  if (!m[1] || m[1] === "=") return order === 0;
  if (m[1] === ">=") return order >= 0;
  if (m[1] === "~") return x === a && y === b && order >= 0;
  const sameLine = a > 0 ? x === a : b > 0 ? x === 0 && y === b : x === 0 && y === 0 && z === c;
  return sameLine && order >= 0;
}

runCase(async (t) => {
  const pkg = readJson(path.join(REPO, "package.json"));
  const range = (pkg.devDependencies || {})["lint-staged"] || (pkg.dependencies || {})["lint-staged"];
  if (!range) return broken("package.json: names no lint-staged dependency, yet .husky/pre-commit runs npx lint-staged");
  const lockFile = path.join(REPO, "package-lock.json");
  if (!fs.existsSync(lockFile)) return cannotRun("no package-lock.json to say which lint-staged a fresh install lays down");
  const locked = ((readJson(lockFile).packages || {})["node_modules/lint-staged"] || {}).version;
  if (!locked) return broken("package-lock.json: pins no node_modules/lint-staged");
  const admitted = admits(range, locked);
  if (admitted === null) return cannotRun("package.json's lint-staged range " + range + " is not a plain x.y.z range this case reads");
  const failures = [];
  if (!admitted) failures.push("package.json: its lint-staged range " + range + " does not admit " + locked + ", the release package-lock.json pins");
  const installed = readJson(path.join(REPO, "node_modules/lint-staged/package.json")).version;
  if (installed !== locked) failures.push("node_modules/lint-staged holds " + installed + ", not the " + locked + " package-lock.json pins");

  const root = await scratchDir(t, "lint-staged-install");
  const packDir = path.join(root, "pack");
  const app = path.join(root, "app");
  fs.mkdirSync(packDir);
  fs.mkdirSync(path.join(app, "node_modules"), { recursive: true });
  const pack = spawnSync("npm", ["pack", "lint-staged@" + locked, "--pack-destination", packDir, "--silent"], { cwd: packDir, encoding: "utf8", timeout: 120000 });
  const tgz = fs.readdirSync(packDir).find((name) => name.endsWith(".tgz"));
  if (pack.status !== 0 || !tgz) return cannotRun("npm pack lint-staged@" + locked + " fetched nothing (exit " + pack.status + "): " + tail(pack));
  const untar = spawnSync("tar", ["-xzf", path.join(packDir, tgz), "-C", packDir], { encoding: "utf8" });
  if (untar.status !== 0) return cannotRun("tar would not unpack " + tgz + ": " + tail(untar));
  for (const name of ["package.json", "package-lock.json"]) fs.copyFileSync(path.join(REPO, name), path.join(app, name));
  for (const name of ["scripts", "patches"]) {
    if (fs.existsSync(path.join(REPO, name))) fs.cpSync(path.join(REPO, name), path.join(app, name), { recursive: true });
  }
  for (const name of fs.readdirSync(path.join(REPO, "node_modules"))) {
    if (name !== "lint-staged") fs.symlinkSync(path.join(REPO, "node_modules", name), path.join(app, "node_modules", name));
  }
  fs.renameSync(path.join(packDir, "package"), path.join(app, "node_modules", "lint-staged"));

  const post = spawnSync("npm", ["run", "postinstall", "--if-present"], { cwd: app, encoding: "utf8", timeout: 120000 });
  if (post.status !== 0) failures.push("package.json: npm run postinstall failed in a scratch install (exit " + post.status + "): " + tail(post));
  try {
    const fresh = await skipsRestore(path.join(app, "node_modules/lint-staged/lib"));
    if (fresh) failures.push("package.json: a fresh install of lint-staged " + locked + " and its postinstall leave lib/state.js's restoreUnstagedChangesSkipped answering " + shown(fresh) + " for a task failure with revert off, so the restore is still skipped");
  } catch (error) {
    failures.push("package.json: the freshly installed lib/state.js would not load after postinstall — " + String(error?.message ?? error).split("\n")[0]);
  }
  try {
    const live = await skipsRestore(path.join(REPO, "node_modules/lint-staged/lib"));
    if (live) failures.push(STATE + ": the installed restoreUnstagedChangesSkipped answers " + shown(live) + " for a task failure with revert off");
  } catch (error) {
    failures.push(STATE + ": would not load — " + String(error?.message ?? error).split("\n")[0]);
  }
  if (failures.length) return broken(failures.join("; "));
  return held("lint-staged " + locked + " as package.json and its postinstall lay it down, and as installed, puts unstaged changes back after a task failure with revert off");
});
