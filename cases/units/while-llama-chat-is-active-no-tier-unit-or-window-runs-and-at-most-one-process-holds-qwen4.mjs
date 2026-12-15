// protects: deploy/llama-tier/llama-chat-tier.service, rust/kv-tier/src/bin/kvt-window, /etc/systemd/system/llama-chat.service
// writes: none
// This box at any moment -> systemctl is-active of llama-chat, llama-chat-tier and kv-tier-window, and every llama-* process's
// command line -> when llama-chat is active neither other unit is, and at most one llama-* process names a Qwen4 GGUF that is not
// the stand-in: Qwen4 is never loaded twice (operator: "we shouldn't ever be running two copies of Qwen").

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { broken, held, runCase } from "../lib/case.mjs";

const active = (u) => String(spawnSync("systemctl", ["is-active", u], { encoding: "utf8" }).stdout || "").trim();

runCase(async () => {
  const st = Object.fromEntries(["llama-chat", "llama-chat-tier", "kv-tier-window"].map((u) => [u, active(u)]));
  const wrong = [];
  if (st["llama-chat"] === "active") for (const u of ["llama-chat-tier", "kv-tier-window"]) if (st[u] === "active") wrong.push(u + " is active beside llama-chat");
  const holders = [];
  for (const pid of fs.readdirSync("/proc").filter((p) => /^\d+$/.test(p))) {
    let argv; try { argv = fs.readFileSync("/proc/" + pid + "/cmdline", "utf8").split("\0"); } catch { continue; }
    if (!/^llama-/.test(path.basename(argv[0] || ""))) continue;
    if (argv.some((a) => /qwen4/i.test(a) && /\.gguf$/i.test(a) && !/standin/i.test(a))) holders.push(pid + " " + path.basename(argv[0]));
  }
  if (holders.length > 1) wrong.push(holders.length + " processes hold Qwen4: " + holders.join(", "));
  const state = Object.entries(st).map(([u, s]) => u + " " + s).join(", ");
  if (wrong.length) return broken(wrong.join("; ") + " (" + state + ")");
  return held(state + "; Qwen4 held by " + (holders.join(", ") || "no process"));
});
