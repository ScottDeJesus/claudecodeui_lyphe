// protects: deploy/llama-tier/patches, /opt/llama.cpp-b13396-kvtier
// writes: none
// The tier refuses in plain words (interface C, the context): on the qwen4exp stand-in, CPU only (-dev none -ngl 0, MAN-434), the
// installed llama-completion with --kv-tier-dir at a scratch folder on /home exits non-zero after the model loaded, never by signal,
// on a line naming the tier and the cause, for flash attention off (flash), K at q8_0 (f16) and --kv-tier-pool-mib 8 (MiB, under the
// floor); the same run with -fa on and pool 80 exits 0; the scratch folder is left empty (the .kvt is unlinked at close). The stand-in
// is the one the stand-in phase made, else one kvt-tinymodel makes into the case's scratch. It runs only while MemAvailable leaves
// 4 GiB free; else it CANNOT RUN.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { lastLine, makeScratch, removeScratch, runTool, shardPath, toolPath } from "../lib/kv_tier_standin.mjs";

const DIR = "/opt/llama.cpp-b13396-kvtier";
const STANDIN = "/home/data/llama/kv-tier/standin-qwen4exp-8l.gguf";
const GIB = 1024 ** 3;
const HOME = process.env.HOME || os.homedir();
const TIER_PREFIX = path.join(HOME, ".cache", "case-kvt-tier-");
const memAvailable = () => Number(/MemAvailable:\s+(\d+) kB/.exec(fs.readFileSync("/proc/meminfo", "utf8"))[1]) * 1024;
const REFUSALS = [
  { what: "flash attention off", extra: ["-fa", "off", "--kv-tier-pool-mib", "80"], word: /flash/i },
  { what: "K at q8_0", extra: ["-fa", "on", "-ctk", "q8_0", "--kv-tier-pool-mib", "80"], word: /f16/i },
  { what: "a pool of 8 MiB", extra: ["-fa", "on", "--kv-tier-pool-mib", "8"], word: /MiB/ },
];

function complete(model, tierDir, extra) {
  const args = ["-m", model, "-dev", "none", "-ngl", "0", "-c", "4096", "-n", "1", "--temp", "0", "-p", "Hello there.", "--kv-unified", "-lv", "4", "--kv-tier-dir", tierDir, ...extra];
  // --kv-unified: the tier refuses a non-unified cache first, which would hide the refusal under test; -lv 4: the load line (arch = qwen4exp) the check waits for is a debug-level line
  const r = spawnSync(path.join(DIR, "llama-completion"), args, { cwd: DIR, env: { ...process.env, LD_LIBRARY_PATH: DIR }, encoding: "utf8", timeout: 120000, maxBuffer: 32 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  return { status: r.error ? r.error.code : r.status, signal: r.signal, log: String(r.stderr || "") + "\n" + String(r.stdout || "") };
}

runCase(async () => {
  if (!fs.existsSync(path.join(DIR, "llama-completion"))) return broken("no llama-completion in " + DIR);
  if (memAvailable() < 4 * GIB + 0.7 * GIB + 1.5 * GIB) return cannotRun("MemAvailable is " + (memAvailable() / GIB).toFixed(1) + " GiB: a stand-in run would leave under 4 GiB free");
  const scratch = makeScratch("refuse");
  const tierDir = fs.mkdtempSync(TIER_PREFIX);
  try {
    let model = STANDIN;
    if (!fs.existsSync(model)) {
      model = path.join(scratch, "standin-qwen4exp-8l.gguf");
      if (!fs.existsSync(toolPath())) return cannotRun("no stand-in at " + STANDIN + " and no kvt-tinymodel to make one");
      const made = runTool([shardPath(), model]);
      if (made.status !== 0) return cannotRun("kvt-tinymodel exited " + made.status + ": " + lastLine(made.stderr || made.stdout));
    }
    const wrong = [];
    const saw = [];
    for (const c of REFUSALS) {
      const r = complete(model, tierDir, c.extra);
      if (/invalid argument|unknown argument/i.test(r.log)) { wrong.push("the tier's flags are not arguments of this build: " + lastLine(r.log)); break; }
      if (r.signal) { wrong.push(c.what + ": ended by " + r.signal); continue; }
      if (r.status === 0) { wrong.push(c.what + " was not refused: llama-completion exited 0"); continue; }
      if (!/arch\s*=\s*qwen4exp/.test(r.log)) { wrong.push(c.what + ": refused before the model loaded: " + lastLine(r.log)); continue; }
      const line = r.log.split("\n").find((l) => /kv.?tier/i.test(l) && c.word.test(l));
      if (!line) wrong.push(c.what + ": no line names the tier and " + c.word + " (last: " + lastLine(r.log) + ")");
      else saw.push(c.what + ": " + line.trim().slice(0, 140));
    }
    if (!wrong.length) {
      const ok = complete(model, tierDir, ["-fa", "on", "--kv-tier-pool-mib", "80"]);
      if (ok.status !== 0) wrong.push("-fa on with pool 80 exited " + (ok.signal || ok.status) + ": " + lastLine(ok.log));
      const left = fs.readdirSync(tierDir);
      if (left.length) wrong.push("the tier folder kept " + left.join(", ") + " after the runs");
    }
    if (wrong.length) return broken(wrong.join("; "));
    return held(saw.join(" | ") + " | pool 80 with -fa on ran and left the folder empty");
  } finally {
    removeScratch(scratch);
    if (tierDir.startsWith(TIER_PREFIX)) fs.rmSync(tierDir, { recursive: true, force: true });
  }
});
