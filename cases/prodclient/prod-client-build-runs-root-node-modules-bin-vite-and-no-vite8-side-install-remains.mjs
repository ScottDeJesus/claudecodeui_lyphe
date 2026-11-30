// protects: scripts/prod-client-build.sh, .gitignore, cases/lib/stylesheet_build.mjs
// writes: none
//
// scripts/prod-client-build.sh and the client chain's files as the repo holds them → the build line is read and the
// repo searched for the side install → the one build command (its continuation line joined) is NODE_ENV=production CLOUDCLI_PRECOMPRESS=1
// CLOUDCLI_PRECOMPRESS_PREVIOUS="$PREVIOUS_DIR" node_modules/.bin/vite build --outDir "$OUT" --emptyOutDir --logLevel
// error, no .vite8 path exists in the repo or is tracked by git, and no file
// of scripts, deploy, vite-plugins, vite.config.js, package.json, package-lock.json, .gitignore, .verify/lib or the
// cases' lib, prodclient and devclient folders names .vite8

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const SELF = fileURLToPath(import.meta.url);
const BUILD_LINE = 'NODE_ENV=production CLOUDCLI_PRECOMPRESS=1 CLOUDCLI_PRECOMPRESS_PREVIOUS="$PREVIOUS_DIR" node_modules/.bin/vite build --outDir "$OUT" --emptyOutDir --logLevel error';
const SIDE = ".vite8";
const SEARCHED = ["scripts", "deploy", "vite-plugins", "vite.config.js", "package.json", "package-lock.json", ".gitignore", ".verify/lib", "cases/lib", "cases/prodclient", "cases/devclient"];

const filesUnder = (start) => {
  if (!fs.existsSync(start)) return [];
  if (!fs.statSync(start).isDirectory()) return [start];
  const out = [];
  for (const entry of fs.readdirSync(start, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const full = path.join(start, entry.name);
    if (entry.isDirectory()) out.push(...filesUnder(full));
    else if (entry.isFile() && fs.statSync(full).size < 4000000) out.push(full);
  }
  return out;
};

runCase(async () => {
  const source = fs.readFileSync(path.join(REPO, "scripts/prod-client-build.sh"), "utf8").replace(/\\\n\s*/g, "");
  const lines = source.split("\n").filter((line) => !/^\s*#/.test(line) && /\bbuild --outDir\b/.test(line));
  if (lines.length !== 1 || lines[0].trim() !== BUILD_LINE) return broken("scripts/prod-client-build.sh builds with " + JSON.stringify(lines).slice(0, 200) + ", not " + BUILD_LINE);
  const side = path.join(REPO, SIDE);
  if (fs.existsSync(side)) return broken(SIDE + " still stands in the repo: " + (fs.statSync(side).isDirectory() ? fs.readdirSync(side).join(", ") : "a file"));
  if (fs.existsSync(path.join(REPO, ".git"))) {
    const tracked = spawnSync("git", ["-C", REPO, "ls-files", "--", SIDE], { encoding: "utf8", timeout: 30000 });
    if (tracked.status !== 0) return cannotRun("git ls-files exited " + tracked.status);
    if (tracked.stdout.trim()) return broken("git still tracks " + tracked.stdout.trim().split("\n").join(", "));
  }
  const naming = [];
  for (const top of SEARCHED) {
    for (const file of filesUnder(path.join(REPO, top))) {
      if (file === SELF) continue;
      const text = fs.readFileSync(file, "utf8");
      if (text.includes("\0")) continue;
      text.split("\n").forEach((line, i) => { if (line.includes(SIDE)) naming.push(path.relative(REPO, file) + ":" + (i + 1)); });
    }
  }
  if (naming.length) return broken(naming.length + " line(s) still name " + SIDE + ": " + naming.slice(0, 5).join(", "));
  return held("the build line runs node_modules/.bin/vite; " + SIDE + " is gone, untracked, and named by no file of " + SEARCHED.length + " searched paths");
});
