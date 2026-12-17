// protects: deploy/llama-tier/build.sh, deploy/llama-tier/patches/
// writes: none
// The tier's source is a plain clone at a detached commit (interface B): in ~/.cache/llama-tier/src HEAD is on no branch, HEAD~N (N the
// .patch files in deploy/llama-tier/patches) is the pin 1d6ca271c632, the N commits above it carry the patches' subjects in file-name
// order (git am in name order), no tracked file differs from HEAD, and the installed llama-server's --version names HEAD or the
// pin under it (build.sh sets LLAMA_BUILD_COMMIT to the pin's first 9): the install came from this tree. Read with git and --version, never written.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PIN = "1d6ca271c632aba11d94a1246e1336da5986b678";
const SRC = path.join(process.env.HOME || os.homedir(), ".cache/llama-tier/src");
const SERVER = "/opt/llama.cpp-b13396-kvtier/llama-server";
const git = (args) => spawnSync("git", ["-C", SRC, ...args], { encoding: "utf8", timeout: 60000 });

runCase(async () => {
  if (!fs.existsSync(path.join(SRC, ".git"))) return broken("no git clone at " + SRC);
  const wrong = [];
  const branch = git(["symbolic-ref", "-q", "HEAD"]);
  if (branch.status === 0) wrong.push("HEAD is on " + branch.stdout.trim() + ", not detached");
  const pdir = path.join(REPO, "deploy/llama-tier/patches");
  const patches = fs.existsSync(pdir) ? fs.readdirSync(pdir).filter((n) => n.endsWith(".patch")).sort() : [];
  const head = git(["rev-parse", "HEAD"]).stdout.trim();
  const base = git(["rev-parse", "--verify", "-q", "HEAD~" + patches.length]).stdout.trim();
  if (base !== PIN) wrong.push("HEAD~" + patches.length + " is " + (base || "absent") + ", not the pin");
  else {
    const subjects = git(["log", "--reverse", "--format=%s", PIN + "..HEAD"]).stdout.split("\n").filter(Boolean);
    if (subjects.length !== patches.length) wrong.push(subjects.length + " commits above the pin for " + patches.length + " patches");
    patches.forEach((p, i) => {
      const m = fs.readFileSync(path.join(pdir, p), "utf8").match(/^Subject:\s*(?:\[[^\]]*\]\s*)?(.*)$/m);
      const want = m ? m[1].trim() : "";
      if (!subjects[i] || !subjects[i].startsWith(want)) wrong.push(p + " is not commit " + (i + 1) + " above the pin (" + JSON.stringify(subjects[i] || "") + ")");
    });
  }
  const dirty = git(["status", "--porcelain", "--untracked-files=no"]).stdout.trim();
  if (dirty) wrong.push("tracked files differ from HEAD: " + dirty.split("\n").slice(0, 3).join(", "));
  let named = "";
  if (!fs.existsSync(SERVER)) wrong.push("no " + SERVER);
  else {
    const r = spawnSync(SERVER, ["--version"], { encoding: "utf8", env: { ...process.env, LD_LIBRARY_PATH: path.dirname(SERVER) }, timeout: 60000 });
    const mm = (String(r.stdout || "") + String(r.stderr || "")).match(/commit\s+([0-9a-f]{6,})|version:\s*\d+\s*\(([0-9a-f]{6,})\)/);
    const m = mm && [mm[0], mm[1] || mm[2]];
    if (!m) wrong.push("the install's --version names no commit");
    else if (!head.startsWith(m[1]) && !PIN.startsWith(m[1])) wrong.push("the install names commit " + m[1] + ", HEAD is " + head.slice(0, 12));
    else named = m[1];
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("HEAD " + head.slice(0, 12) + " detached, " + patches.length + " patch(es) above the pin in order, the install names " + named);
});
