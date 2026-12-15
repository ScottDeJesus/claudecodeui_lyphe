// protects: rust/kv-tier/src/bin/kvt-tinymodel/, cases/lib/kv_tier_standin.mjs
// writes: none
// The stand-in loads and runs in llama.cpp: kvt-tinymodel at its defaults (8 layers, 8 experts) over llama-chat's Qwen4 shard 1 header
// writes a file of at most 630 MB into the case's scratch folder, and /opt/llama.cpp-b13084/llama-completion -m it -dev none -ngl 0
// -c 4096 -n 16 --temp 0 -p <the fox line> (CPU only, both flags, MAN-434) exits 0 with the load lines arch = qwen4exp and
// n_layer = 8, no model or KV buffer on Vulkan0, and text written after the prompt. It runs only while MemAvailable leaves 4 GiB
// free after the stand-in's size and 1.5 GiB of compute; else it CANNOT RUN.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { LLAMA, lastLine, makeScratch, removeScratch, runTool, shardPath, toolPath } from "../lib/kv_tier_standin.mjs";

const PROMPT = "The quick brown fox jumps over the lazy dog.";
const MAX_BYTES = 630e6;
const GIB = 1024 ** 3;

const memAvailable = () => Number(/MemAvailable:\s+(\d+) kB/.exec(fs.readFileSync("/proc/meminfo", "utf8"))[1]) * 1024;

runCase(async () => {
  if (!fs.existsSync(toolPath())) return broken("no kvt-tinymodel at " + toolPath() + ": rust/kv-tier has built no such bin");
  if (memAvailable() < 4 * GIB + MAX_BYTES + 1.5 * GIB) return cannotRun("MemAvailable is " + (memAvailable() / GIB).toFixed(1) + " GiB: a stand-in run would leave under 4 GiB free");
  const dir = makeScratch("load");
  try {
    const out = path.join(dir, "standin-qwen4exp-8l.gguf");
    const made = runTool([shardPath(), out]);
    if (made.status !== 0) return broken("kvt-tinymodel exited " + made.status + ": " + lastLine(made.stderr || made.stdout));
    const size = fs.statSync(out).size;
    const wrong = [];
    if (size > MAX_BYTES) wrong.push("the stand-in is " + (size / 1e6).toFixed(0) + " MB, over 630");
    const r = spawnSync(path.join(LLAMA, "llama-completion"), ["-m", out, "-dev", "none", "-ngl", "0", "-c", "4096", "-n", "16", "--temp", "0", "-p", PROMPT],
      { cwd: LLAMA, env: { ...process.env, LD_LIBRARY_PATH: LLAMA }, encoding: "utf8", timeout: 180000, maxBuffer: 16 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
    const log = (r.stderr || "") + "\n" + (r.stdout || "");
    if (r.error || r.status !== 0) return broken("llama-completion exited " + (r.error?.code || r.status) + ": " + lastLine(r.stderr));
    if (!/arch\s*=\s*qwen4exp\b/.test(log)) wrong.push("no load line says arch = qwen4exp");
    if (!/n_layer\s*=\s*8\b/.test(log)) wrong.push("no load line says n_layer = 8");
    if (/Vulkan0[^\n]*(model buffer|KV buffer)/i.test(log)) wrong.push("a buffer went to Vulkan0 despite -dev none -ngl 0");
    const at = (r.stdout || "").indexOf(PROMPT);
    const written = at < 0 ? "" : r.stdout.slice(at + PROMPT.length);
    if (!written.length) wrong.push("nothing written after the prompt");
    if (wrong.length) return broken(wrong.join("; "));
    return held((size / 1e6).toFixed(0) + " MB stand-in loaded as qwen4exp, n_layer = 8, CPU only; wrote " + JSON.stringify(written.slice(0, 160)));
  } finally {
    removeScratch(dir);
  }
});