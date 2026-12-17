// protects: rust/kv-tier/src/bin/kvt-window/, deploy/llama-tier/llama-chat-tier.service, cases/lib/kv_tier_window.mjs, cases/lib/kv_tier_standin.mjs
// writes: none
// kvt-window run --plan shows the gated sequence of ssd-context-store phase 9 and starts nothing: run --out <scratch> --plan exits 0;
// llama-chat, llama-chat-tier and kv-tier-window keep their state, start time and main pid, 18090's listener is unchanged and no results
// line is written; it prints, in this order, gate 2 (the stand-in's llama-perplexity on -dev Vulkan0 with --kv-tier-dir, then its server at
// 262144 with the tier), gate 3 (Qwen4, the model thinking-off.conf names, on 18090 with --kv-tier-lookahead ab), systemctl start then stop
// of llama-chat-tier, step 5 (/opt/llama.cpp-b13084/llama-server with Qwen4 on 18090), step 6 (the b13396 server on Qwen4 without the tier,
// LLAMA_KV_ROWS_DISABLE=1 named before llama-batched-bench) and step 7 (Qwen4 on 18090 with --kv-tier-dir); and it names neither
// test-backend-ops nor 524288 nor 520000, and never starts or stops llama-chat itself.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { lastLine, windowBin } from "../lib/kv_tier_window.mjs";
import { makeScratch, removeScratch, shardPath } from "../lib/kv_tier_standin.mjs";

const UNITS = ["llama-chat.service", "llama-chat-tier.service", "kv-tier-window.service"];
const unitState = (u) => (spawnSync("systemctl", ["show", u, "-p", "ActiveState", "-p", "ActiveEnterTimestampMonotonic", "-p", "MainPID"], { encoding: "utf8", timeout: 15000 }).stdout || "").trim().replace(/\n/g, " ");
const listening = (port) => (spawnSync("ss", ["-ltnH", "sport = :" + port], { encoding: "utf8", timeout: 15000 }).stdout || "").trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

runCase(async () => {
  const got = windowBin();
  if (got.cannot) return cannotRun(got.cannot);
  if (got.broken) return broken(got.broken);
  let shard;
  try { shard = shardPath(); } catch (e) { return cannotRun("llama-chat's model cannot be read: " + e.message); }
  const before = UNITS.map(unitState);
  const port = listening(18090);
  const dir = makeScratch("gplan");
  try {
    const out = path.join(dir, "window");
    const r = spawnSync(got.bin, ["run", "--out", out, "--plan"], { encoding: "utf8", timeout: 60000, maxBuffer: 16 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
    const after = UNITS.map(unitState);
    if (r.error || r.status !== 0) return broken("run --plan exited " + (r.error?.code || r.status) + ": " + lastLine(r.stderr || r.stdout));
    const wrong = [];
    UNITS.forEach((u, k) => { if (before[k] !== after[k]) wrong.push(u + " changed under --plan: " + before[k] + " -> " + after[k]); });
    if (listening(18090) !== port) wrong.push("what listens on 18090 changed under --plan");
    for (const f of fs.existsSync(out) ? fs.readdirSync(out) : []) if (/^results/.test(f)) wrong.push("--plan wrote " + f);
    const lines = (r.stdout || "").split("\n");
    const q = new RegExp(esc(shard));
    const p18 = /\b18090\b/;
    const order = [
      ["gate 2's stand-in llama-perplexity on Vulkan0 with the tier", (l) => /llama-perplexity/.test(l) && /standin-qwen4exp-8l\.gguf/.test(l) && /-dev[\s=]+Vulkan0/.test(l) && /--kv-tier-dir/.test(l)],
      ["gate 2's stand-in server at 262144 with the tier", (l) => /llama-server/.test(l) && /standin-qwen4exp-8l\.gguf/.test(l) && /\b262144\b/.test(l) && /--kv-tier-dir/.test(l)],
      ["gate 3's Qwen4 on 18090 with --kv-tier-lookahead ab", (l) => q.test(l) && p18.test(l) && /--kv-tier-lookahead[\s=]+ab\b/.test(l)],
      ["systemctl start llama-chat-tier", (l) => /systemctl\s+start\s+llama-chat-tier/.test(l)],
      ["systemctl stop llama-chat-tier", (l) => /systemctl\s+stop\s+llama-chat-tier/.test(l)],
      ["step 5's /opt/llama.cpp-b13084/llama-server with Qwen4 on 18090", (l) => /\/opt\/llama\.cpp-b13084\/llama-server/.test(l) && q.test(l) && p18.test(l) && !/--kv-tier/.test(l)],
      ["step 6's b13396 server on Qwen4 without the tier", (l) => /\/opt\/llama\.cpp-b13396-kvtier\/llama-server/.test(l) && q.test(l) && p18.test(l) && !/--kv-tier-dir/.test(l)],
      ["llama-batched-bench", (l) => /llama-batched-bench/.test(l)],
      ["step 7's Qwen4 on 18090 with the tier", (l) => /\/opt\/llama\.cpp-b13396-kvtier\/llama-server/.test(l) && q.test(l) && p18.test(l) && /--kv-tier-dir/.test(l)],
    ];
    let from = 0;
    const at = [];
    for (const [name, test] of order) {
      let i = from;
      while (i < lines.length && !test(lines[i])) i++;
      if (i >= lines.length) { wrong.push("the plan prints no " + name + (at.length ? " after " + order[at.length - 1][0] : "")); break; }
      at.push(i);
      from = i + 1;
    }
    if (at.length === order.length && !lines.slice(at[5], at[7] + 1).some((l) => /LLAMA_KV_ROWS_DISABLE=1/.test(l))) wrong.push("step 6 names no LLAMA_KV_ROWS_DISABLE=1 before llama-batched-bench");
    if (lines.some((l) => /test-backend-ops/.test(l))) wrong.push("the plan still runs test-backend-ops");
    if (lines.some((l) => /\b(524288|520000)\b/.test(l))) wrong.push("the plan names " + (lines.find((l) => /\b(524288|520000)\b/.test(l)) || "").trim().slice(0, 160));
    if (lines.some((l) => /systemctl\s+(start|stop|restart)\s+llama-chat(\.service)?(\s|$)/.test(l))) wrong.push("the plan starts or stops llama-chat itself");
    if (wrong.length) return broken(wrong.join("; "));
    return held("--plan prints gates 2 and 3, the unit, b13084, rows-off b13396 and the tier in order at lines " + at.map((i) => i + 1).join(", ") + "; nothing started, no results written");
  } finally {
    removeScratch(dir);
  }
});