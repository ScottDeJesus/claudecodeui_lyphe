// protects: deploy/llama-tier/patches
// writes: none
// The kv-tier stats line (interface C: "logs `kv-tier: <stats line>` every 256 committed tokens, at clear and at close") reaches the
// log a tool prints at its default verbosity: llama-completion on the qwen4exp stand-in, CPU only, with the tier on and 300 tokens
// written, prints at least one `kv-tier: {...}` line. The unit and the window run without -v and read the line from the log.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const BIN = "/opt/llama.cpp-b13396-kvtier/llama-completion";
const MODEL = "/home/data/llama/kv-tier/standin-qwen4exp-8l.gguf";
const PREFIX = "/home/data/llama/kv-tier/case-kvt-stats-";
const RUN_KIB = 1300 * 1024; // the stand-in at -c 2048 -ub 128 with an 80 MiB pool
const FREE_KIB = 4 * 1024 * 1024;

function memAvailableKib() {
  const m = /MemAvailable:\s+(\d+)/.exec(fs.readFileSync("/proc/meminfo", "utf8"));
  return m ? Number(m[1]) : 0;
}

runCase(async () => {
  if (!fs.existsSync(BIN)) return cannotRun("no tier install at " + BIN);
  if (!fs.existsSync(MODEL)) return cannotRun("no stand-in at " + MODEL);
  const avail = memAvailableKib();
  if (avail - RUN_KIB < FREE_KIB) return cannotRun("MemAvailable is " + (avail / 1048576).toFixed(1) + " GiB: a stand-in run would leave under 4 GiB free");
  const dir = fs.mkdtempSync(PREFIX);
  try {
    const r = spawnSync(BIN, ["-m", MODEL, "-dev", "none", "-ngl", "0", "-c", "2048", "-ub", "128", "-kvu", "-fa", "on", "-n", "300", "--temp", "0",
      "-p", "int main(void) {", "-no-cnv", "--kv-tier-dir", dir, "--kv-tier-pool-mib", "80"],
      { encoding: "utf8", timeout: 300000, maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
    if (r.error) return cannotRun("llama-completion did not run: " + r.error.message);
    if (r.status !== 0) return broken("llama-completion with the tier exited " + r.status + (r.signal ? " (" + r.signal + ")" : "") + ": " + String(r.stderr).trim().split("\n").pop());
    const lines = (String(r.stderr) + String(r.stdout)).split("\n").filter((l) => /kv-tier: \{/.test(l));
    if (!lines.length) return broken("300 tokens with the tier on at default verbosity log no `kv-tier: {...}` stats line (it shows only with -v)");
    return held(lines.length + " kv-tier stats line(s) at default verbosity, the last: " + lines[lines.length - 1].slice(0, 160));
  } finally {
    if (dir.startsWith(PREFIX)) fs.rmSync(path.resolve(dir), { recursive: true, force: true });
  }
});