// protects: rust/kv-tier/src/bin/kvt-window/, cases/lib/kv_tier_window.mjs, cases/lib/kv_tier_standin.mjs
// writes: none
// kvt-window run --plan shows the window and starts nothing (ssd-context-store phase 5, section F's six steps): run --out <scratch>
// --plan exits 0; llama-chat, llama-chat-tier and kv-tier-window keep the state, start time and main pid they had, what listens on
// 18090 is unchanged, and no results line is written; and it prints, in this order, test-backend-ops, the stand-in with 524288 and
// --kv-tier-dir, Qwen4 (the model thinking-off.conf's ExecStart names) on 18090 without the tier, llama-batched-bench, systemctl
// start then stop of llama-chat-tier, and Qwen4 on 18090 with --kv-tier-lookahead ab; every llama-server it names is
// /opt/llama.cpp-b13313-kvtier's, it never names /opt/llama.cpp-b13084, and it never starts, stops or restarts llama-chat itself.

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
  const dir = makeScratch("plan");
  try {
    const out = path.join(dir, "window");
    const r = spawnSync(got.bin, ["run", "--out", out, "--plan"], { encoding: "utf8", timeout: 60000, maxBuffer: 16 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
    const after = UNITS.map(unitState);
    if (r.error || r.status !== 0) return broken("run --plan exited " + (r.error?.code || r.status) + ": " + lastLine(r.stderr || r.stdout));
    const wrong = [];
    UNITS.forEach((u, k) => { if (before[k] !== after[k]) wrong.push(u + " changed under --plan: " + before[k] + " -> " + after[k]); });
    if (listening(18090) !== port) wrong.push("what listens on 18090 changed under --plan");
    const res = path.join(out, "results.jsonl");
    if (fs.existsSync(res) && fs.statSync(res).size > 0) wrong.push("--plan wrote " + res);
    const lines = (r.stdout || "").split("\n");
    const shardRe = new RegExp(esc(shard));
    const order = [
      ["test-backend-ops", (l) => /test-backend-ops/.test(l)],
      ["the stand-in at 524288 with --kv-tier-dir", (l) => /standin-qwen4exp-8l\.gguf/.test(l) && /524288/.test(l) && /--kv-tier-dir/.test(l)],
      ["Qwen4 on 18090 with the tier off", (l) => shardRe.test(l) && /18090/.test(l) && !/--kv-tier-dir/.test(l)],
      ["llama-batched-bench", (l) => /llama-batched-bench/.test(l)],
      ["systemctl start llama-chat-tier", (l) => /systemctl\s+start\s+llama-chat-tier/.test(l)],
      ["systemctl stop llama-chat-tier", (l) => /systemctl\s+stop\s+llama-chat-tier/.test(l)],
      ["Qwen4 on 18090 with --kv-tier-lookahead ab", (l) => shardRe.test(l) && /18090/.test(l) && /--kv-tier-lookahead[\s=]+ab\b/.test(l)],
    ];
    let from = 0;
    const at = [];
    for (const [name, test] of order) {
      let i = from;
      while (i < lines.length && !test(lines[i])) i++;
      if (i >= lines.length) { wrong.push("the plan prints no " + name + (at.length ? " after " + order[at.length - 1][0] : "")); break; }
      at.push(i + 1);
      from = i + 1;
    }
    const servers = lines.filter((l) => /llama-server/.test(l) && !/llama-server\.service/.test(l));
    if (servers.some((l) => !/\/opt\/llama\.cpp-b13313-kvtier\/llama-server/.test(l))) wrong.push("a llama-server line is not /opt/llama.cpp-b13313-kvtier's");
    if (lines.some((l) => /\/opt\/llama\.cpp-b13084/.test(l))) wrong.push("the plan names /opt/llama.cpp-b13084");
    if (lines.some((l) => /systemctl\s+(start|stop|restart)\s+llama-chat(\.service)?(\s|$)/.test(l))) wrong.push("the plan starts or stops llama-chat itself");
    if (wrong.length) return broken(wrong.join("; "));
    return held("--plan printed " + lines.filter((l) => l.trim()).length + " lines, the six steps in order at lines " + at.join(", ") + "; nothing started, no results written");
  } finally {
    removeScratch(dir);
  }
});