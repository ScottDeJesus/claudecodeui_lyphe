// protects: deploy/llama-tier/build.sh
// writes: none
// deploy/llama-tier/build.sh's configure_and_build, run with cmake and nice stood in and LLAMA_TIER_JOBS at 1, 64 and unset -> reads MemAvailable and compiles with one job per 1.5 GiB above a 4 GiB floor, at least 1 and at most LLAMA_TIER_JOBS (4 when unset), through nice -n 15 cmake --build, printing a line that names the job count it chose.
// Runs only a copy of build.sh in a scratch folder (its main call removed, HOME pointed at the scratch folder), with cmake, nice,
// sudo, git, cargo and apt-get stood in on PATH, so nothing is configured, compiled or installed; the scratch folder is removed.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BUILD_SH = process.env.CASE_BUILD_SH || path.join(REPO, "deploy/llama-tier/build.sh");
const PREFIX = path.join(os.tmpdir(), "case-tier-jobs-");
const GIB_KB = 1048576;
const memKb = () => Number((fs.readFileSync("/proc/meminfo", "utf8").match(/^MemAvailable:\s+(\d+)/m) || [])[1] || 0);
const sized = (kb, cap) => Math.max(1, Math.min(cap, Math.floor((kb - 4 * GIB_KB) / (1.5 * GIB_KB))));

const STUB = '#!/bin/sh\necho "STUB $(basename "$0") $*"\nexit 0\n';
const STUBS = {
  cmake: '#!/bin/sh\necho "CMAKE $*"\nexit 0\n',
  nice: '#!/bin/sh\necho "NICE $*"\nshift 2\nexec "$@"\n',
  sudo: '#!/bin/sh\necho "STUB sudo $*"\nexit 1\n',
  git: STUB, cargo: STUB, "apt-get": STUB, ninja: STUB, make: STUB, systemctl: STUB, install: STUB,
};

function once(dir, cap) {
  const env = { ...process.env, PATH: path.join(dir, "bin") + ":" + process.env.PATH, HOME: path.join(dir, "home") };
  if (cap === null) delete env.LLAMA_TIER_JOBS; else env.LLAMA_TIER_JOBS = String(cap);
  const copy = path.join(dir, "repo/deploy/llama-tier/build.sh");
  const before = memKb();
  const r = spawnSync("bash", ["-c", 'source "$1"; set +eu; configure_and_build; echo "RC $?"', "driver", copy], { env, encoding: "utf8", timeout: 60000 });
  const after = memKb();
  const out = String(r.stdout || "") + String(r.stderr || "");
  const capN = cap === null ? 4 : cap;
  const lo = Math.min(sized(before, capN), sized(after, capN)), hi = Math.max(sized(before, capN), sized(after, capN));
  const label = "LLAMA_TIER_JOBS=" + (cap === null ? "unset" : cap);
  const build = out.split("\n").find((l) => /^CMAKE .*--build/.test(l));
  if (!build) return [label + ": configure_and_build ran no cmake --build: " + out.trim().split("\n").slice(-2).join(" | ")];
  const m = build.match(/(?:-j\s*|--parallel\s+)(\d+)/);
  if (!m) return [label + ": cmake --build carries no job count: " + build];
  const n = Number(m[1]);
  const errs = [];
  if (!/^NICE -n 15 cmake --build/m.test(out)) errs.push(label + ": cmake --build is not run under nice -n 15");
  const ok = cap === 1 ? n === 1 : n >= Math.max(1, lo - 1) && n <= Math.min(capN, hi + 1);
  if (!ok) errs.push(label + ": " + n + " jobs, but MemAvailable " + (before / GIB_KB).toFixed(1) + " GiB sizes it to " + (lo === hi ? lo : lo + ".." + hi));
  const said = out.split("\n").find((l) => !/^(CMAKE|NICE|STUB|RC) /.test(l) && /\bjobs?\b/i.test(l) && new RegExp("\\b" + n + "\\b").test(l));
  if (!said) errs.push(label + ": no printed line names the " + n + " jobs chosen");
  return errs.length ? errs : [null, label + " -> " + n];
}

runCase(async () => {
  if (!fs.existsSync(BUILD_SH)) return broken(BUILD_SH + " is missing");
  const dir = fs.mkdtempSync(PREFIX);
  try {
    fs.mkdirSync(path.join(dir, "bin"));
    fs.mkdirSync(path.join(dir, "home"));
    fs.mkdirSync(path.join(dir, "repo/deploy/llama-tier"), { recursive: true });
    for (const [name, body] of Object.entries(STUBS)) fs.writeFileSync(path.join(dir, "bin", name), body, { mode: 0o755 });
    const text = fs.readFileSync(BUILD_SH, "utf8").replace(/\bmain "\$@"/g, "true");
    fs.writeFileSync(path.join(dir, "repo/deploy/llama-tier/build.sh"), text);
    const seen = [], wrong = [];
    for (const cap of [1, 64, null]) {
      const res = once(dir, cap);
      if (res[0] === null) seen.push(res[1]); else wrong.push(...res);
    }
    if (wrong.length) return broken(wrong.join("; "));
    return held("jobs sized to MemAvailable above 4 GiB under nice -n 15, line printed: " + seen.join(", "));
  } finally {
    if (dir.startsWith(PREFIX)) fs.rmSync(dir, { recursive: true, force: true });
  }
});