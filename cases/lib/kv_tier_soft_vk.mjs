// kv_tier_soft_vk.mjs — runs of the installed tier build (/opt/llama.cpp-b13396-kvtier) on the stand-in, on the CPU or on
// Mesa's software Vulkan device (llvmpipe) alone, for the llamatier placement cases. The Radeon is never opened: every
// Vulkan run names lvp's ICD alone, and a device list whose Vulkan0 is not llvmpipe stops the case before any model loads.
// Every run first reads MemAvailable and keeps 4 GiB free after the stand-in's size (earlyoom takes llama-server at 6%).
// Each run's kv-tier backing file lives in a scratch folder under /home/data/llama/kv-tier that withTierDir removes.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const BUILD = "/opt/llama.cpp-b13396-kvtier";
export const STANDIN = "/home/data/llama/kv-tier/standin-qwen4exp-8l.gguf";
export const TIER_ROOT = "/home/data/llama/kv-tier";
export const LVP_ICD = "/usr/share/vulkan/icd.d/lvp_icd.json";
export const PROMPT = "The river ran past the old mill, and the miller counted the sacks of grain one by one.";
const GIB = 1024 ** 3;
const FLOOR = 4 * GIB;
const MARGIN = 2 * GIB; // compute buffers, the 80 MiB pool, llvmpipe's own
const DIR_PREFIX = "case-placement-";

export function memAvailable() {
  const m = fs.readFileSync("/proc/meminfo", "utf8").match(/^MemAvailable:\s+(\d+)\s+kB/m);
  return m ? Number(m[1]) * 1024 : 0;
}

/** "" when a run may start, else why not (a CANNOT RUN reason). */
export function preflight(binName) {
  const bin = path.join(BUILD, binName);
  if (!fs.existsSync(bin)) return bin + " is not installed: run deploy/llama-tier/build.sh";
  if (!fs.existsSync(STANDIN)) return "the stand-in " + STANDIN + " is missing: kvt-tinymodel makes it";
  if (!fs.existsSync(TIER_ROOT)) return TIER_ROOT + " is missing";
  const need = fs.statSync(STANDIN).size + MARGIN + FLOOR;
  const have = memAvailable();
  if (have < need) return "MemAvailable " + (have / GIB).toFixed(1) + " GiB is under the " + (need / GIB).toFixed(1) + " GiB a run needs with 4 GiB kept free";
  return "";
}

function envFor(device, extra) {
  const env = { ...process.env };
  delete env.LLAMA_KV_ROWS_DISABLE;
  delete env.VK_ICD_FILENAMES;
  Object.assign(env, { LD_LIBRARY_PATH: BUILD }, extra || {});
  if (device === "soft") Object.assign(env, { VK_DRIVER_FILES: LVP_ICD, GGML_VK_VISIBLE_DEVICES: "0" });
  return env;
}

export function run(binName, args, device, extraEnv = {}, timeoutMs = 280000) {
  const r = spawnSync(path.join(BUILD, binName), args, {
    cwd: BUILD, env: envFor(device, extraEnv), input: "", encoding: "utf8", timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024,
  });
  const stdout = String(r.stdout || ""), stderr = String(r.stderr || "");
  return { code: r.status, signal: r.signal, stdout, stderr, out: stdout + "\n" + stderr, timedOut: r.error?.code === "ETIMEDOUT" };
}

/** "" when Vulkan0, with lvp's ICD alone, is llvmpipe; else why the case must not load a model on it. */
export function softDeviceCheck() {
  if (!fs.existsSync(LVP_ICD)) return "Mesa's software Vulkan ICD " + LVP_ICD + " is missing";
  const r = run("llama-server", ["--list-devices"], "soft", {}, 60000);
  const devs = r.out.split("\n").filter((l) => /^\s*Vulkan\d+\s*:/.test(l));
  const v0 = devs.find((l) => /^\s*Vulkan0\s*:/.test(l)) || "";
  if (!/llvmpipe/i.test(v0)) return "with lvp's ICD alone Vulkan0 is not llvmpipe (" + (v0.trim() || "not listed") + "): the Radeon is not risked";
  if (/radeon|radv|gfx1\d{3}/i.test(devs.join(" "))) return "the software device list names the Radeon: " + devs.join(" | ");
  return "";
}

let noCnvCache = null;
function noCnv() {
  if (noCnvCache === null) {
    const h = run("llama-completion", ["--help"], "cpu", {}, 30000).out;
    noCnvCache = /(^|\s)-no-cnv\b/.test(h) ? ["-no-cnv"] : [];
  }
  return noCnvCache;
}

/** The phase's tiered start: -c 4096 -b 512 -ub 512, flash attention on, unified, pool 80 MiB, 16 tokens at --temp 0. */
export function tierArgs(dir, device, more = []) {
  const dev = device === "soft" ? ["-dev", "Vulkan0", "-ngl", "99"] : ["-dev", "none", "-ngl", "0"];
  return ["-m", STANDIN, ...dev, "-c", "4096", "-b", "512", "-ub", "512", "--flash-attn", "on", "--kv-unified", "-lv", "4", /* the row-list line is logged at debug verbosity */
    "--kv-tier-dir", dir, "--kv-tier-pool-mib", "80", "-n", "16", "--temp", "0", ...noCnv(), "-p", PROMPT, ...more];
}

export async function withTierDir(fn) {
  const dir = fs.mkdtempSync(path.join(TIER_ROOT, DIR_PREFIX));
  try {
    return await fn(dir);
  } finally {
    if (path.dirname(dir) === TIER_ROOT && path.basename(dir).startsWith(DIR_PREFIX)) fs.rmSync(dir, { recursive: true, force: true });
  }
}

export const tail = (s) => String(s || "").trim().split("\n").filter(Boolean).slice(-2).join(" | ").slice(0, 300);
export const abortLine = (s) => String(s || "").split("\n").find((l) => /GGML_ASSERT|GGML_ABORT|Assertion .* failed|qwen4exp\.cpp:\d+|core dumped/i.test(l)) || "";
export const radeonLine = (s) => String(s || "").split("\n").find((l) => /AMD Radeon|RADV|gfx1\d{3}/i.test(l)) || "";
export const evalRuns = (s) => { const m = String(s || "").match(/:\s+eval time\s*=[^\n]*\/\s*(\d+)\s+runs/); return m ? Number(m[1]) : null; };

/** Judge one tiered start that must load row-list attention and write its tokens. Returns [ok, words]. */
export function judgeTieredStart(r) {
  if (r.timedOut) return [false, "did not end within its limit"];
  const a = abortLine(r.out);
  if (r.signal || a) return [false, "ended " + (r.signal || "exit " + r.code) + " at: " + (a || tail(r.stderr))];
  const rad = radeonLine(r.out);
  if (rad) return [false, "the log names the Radeon: " + rad.trim()];
  if (r.code !== 0) return [false, "exit " + r.code + ": " + tail(r.stderr)];
  if (!/Flash Attention over K\/V rows enabled/.test(r.out)) return [false, "no `Flash Attention over K/V rows enabled` in the load log"];
  const at = r.stdout.indexOf(PROMPT);
  const written = at >= 0 ? r.stdout.slice(at + PROMPT.length) : r.stdout;
  if (!written.trim()) return [false, "exit 0 but nothing written after the prompt"];
  const n = evalRuns(r.stderr);
  if (n !== null && n < 15) return [false, "only " + n + " eval runs: 16 tokens were asked"];
  return [true, "exit 0, row lists on, " + (n === null ? "?" : n + 1) + " tokens: " + JSON.stringify(written.trim().slice(0, 80))];
}