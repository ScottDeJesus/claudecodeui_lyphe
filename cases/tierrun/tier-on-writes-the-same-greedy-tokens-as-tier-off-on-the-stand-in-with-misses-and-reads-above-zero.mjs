// protects: deploy/llama-tier/patches, /opt/llama.cpp-b13396-kvtier, rust/kv-tier/src
// writes: none
// The tier changes no token (interface C's showing, at a depth a case can afford): on the qwen4exp stand-in, CPU only (-dev none
// -ngl 0), the installed llama-completion -c 8192 -fa on --temp 0 -n 32 over the first 16,000 characters of llama.cpp's own source at
// the pin (about 4,500 tokens) writes byte-identical stdout with the tier off and with --kv-tier-dir <a scratch folder on /home>
// --kv-tier-pool-mib 80 --kv-tier-lookahead on (pool just over the floor, so most blocks live on the SSD); the off run logs no
// kv-tier line; the on run logs a `kv-tier: {...}` stats line whose layers sum misses and reads above zero. It runs only while
// MemAvailable leaves 4 GiB free; else it CANNOT RUN.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { lastLine, makeScratch, removeScratch, runTool, shardPath, toolPath } from "../lib/kv_tier_standin.mjs";

const DIR = "/opt/llama.cpp-b13396-kvtier";
const STANDIN = "/home/data/llama/kv-tier/standin-qwen4exp-8l.gguf";
const PIN = "1d6ca271c632aba11d94a1246e1336da5986b678";
const GIB = 1024 ** 3;
const HOME = process.env.HOME || os.homedir();
const CLONE = path.join(HOME, ".cache/llama-tier/src");
const SOURCES = ["src/llama-context.cpp", "src/llama-kv-cache.cpp", "src/llama-graph.cpp", "src/llama-model.cpp"];
const PROMPT_CHARS = 16000;
const TIER_PREFIX = path.join(HOME, ".cache", "case-kvt-tier-");
const memAvailable = () => Number(/MemAvailable:\s+(\d+) kB/.exec(fs.readFileSync("/proc/meminfo", "utf8"))[1]) * 1024;

function complete(model, promptFile, extra) {
  const args = ["-m", model, "-dev", "none", "-ngl", "0", "-c", "8192", "-fa", "on", "--kv-unified", "--temp", "0", "-n", "32", "-f", promptFile, ...extra];
  const r = spawnSync(path.join(DIR, "llama-completion"), args, { cwd: DIR, env: { ...process.env, LD_LIBRARY_PATH: DIR }, encoding: "utf8", timeout: 130000, maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  return { status: r.error ? r.error.code : r.status, signal: r.signal, out: String(r.stdout || ""), log: String(r.stderr || "") };
}

runCase(async () => {
  if (!fs.existsSync(path.join(DIR, "llama-completion"))) return broken("no llama-completion in " + DIR);
  if (memAvailable() < 4 * GIB + 0.7 * GIB + 2 * GIB) return cannotRun("MemAvailable is " + (memAvailable() / GIB).toFixed(1) + " GiB: two stand-in runs would leave under 4 GiB free");
  const text = SOURCES.map((f) => spawnSync("git", ["show", PIN + ":" + f], { cwd: CLONE, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).stdout || "").join("\n");
  if (text.length < PROMPT_CHARS) return cannotRun("the clone " + CLONE + " gives only " + text.length + " characters of source at the pin");
  const scratch = makeScratch("same");
  const tierDir = fs.mkdtempSync(TIER_PREFIX);
  try {
    let model = STANDIN;
    if (!fs.existsSync(model)) {
      model = path.join(scratch, "standin-qwen4exp-8l.gguf");
      if (!fs.existsSync(toolPath())) return cannotRun("no stand-in at " + STANDIN + " and no kvt-tinymodel to make one");
      const made = runTool([shardPath(), model]);
      if (made.status !== 0) return cannotRun("kvt-tinymodel exited " + made.status + ": " + lastLine(made.stderr || made.stdout));
    }
    const promptFile = path.join(scratch, "prompt.txt");
    fs.writeFileSync(promptFile, text.slice(0, PROMPT_CHARS));
    const off = complete(model, promptFile, []);
    if (off.status !== 0) return broken("tier off: llama-completion exited " + (off.signal || off.status) + ": " + lastLine(off.log));
    const on = complete(model, promptFile, ["--kv-tier-dir", tierDir, "--kv-tier-pool-mib", "80", "--kv-tier-lookahead", "on"]);
    if (on.status !== 0) return broken("tier on: llama-completion exited " + (on.signal || on.status) + ": " + lastLine(on.log));
    const wrong = [];
    if (/kv-tier:/.test(off.log)) wrong.push("the tier-off run logs a kv-tier line");
    if (on.out !== off.out) {
      let i = 0;
      while (i < on.out.length && on.out[i] === off.out[i]) i++;
      wrong.push("the tier changed the text at character " + i + ": off " + JSON.stringify(off.out.slice(i, i + 40)) + ", on " + JSON.stringify(on.out.slice(i, i + 40)));
    }
    const lines = on.log.split("\n").filter((l) => /kv-tier: \{/.test(l));
    let stats = null;
    try { stats = JSON.parse(lines.pop().slice(lines.length >= 0 ? 0 : 0).replace(/^.*?kv-tier: /, "")); } catch { stats = null; }
    if (!stats) wrong.push("the tier-on run logs no kv-tier: {...} stats line that parses");
    else {
      const sum = (k) => (stats.layers || []).reduce((a, l) => a + Number(l[k] || 0), 0);
      if (!(sum("misses") > 0) || !(sum("reads") > 0)) wrong.push("the stats line has misses " + sum("misses") + " and reads " + sum("reads"));
      else if (!wrong.length) return held("32 tokens identical tier off and on (lookahead on, pool 80); stats: tokens " + stats.tokens + ", misses " + sum("misses") + ", reads " + sum("reads") + ", layers " + (stats.layers || []).length);
    }
    return broken(wrong.join("; "));
  } finally {
    removeScratch(scratch);
    if (tierDir.startsWith(TIER_PREFIX)) fs.rmSync(tierDir, { recursive: true, force: true });
  }
});
