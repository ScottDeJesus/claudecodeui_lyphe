// protects: deploy/llama-tier/llama-chat-tier.service, /etc/systemd/system/llama-chat-tier.service, /etc/systemd/system/llama-chat.service, rust/kv-tier/src/bin/kvt-window
// writes: none
// After the window: llama-chat active and serving data[0].meta.n_ctx 131072 on 127.0.0.1:8090, llama-chat-tier not active and disabled,
// the transient kv-tier-window not active, and no *.kvt backing file left in /home/data/llama/kv-tier (the store unlinks at close).
// Read only: systemctl is-active / is-enabled, one GET within 3 s, one directory listing.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { runCase, held, broken } from "../lib/case.mjs";

const TIER_ROOT = process.env.CASE_TIER_ROOT || "/home/data/llama/kv-tier";
const BASE = process.env.CASE_LLAMA_BASE || "http://127.0.0.1:8090";
const sc = (...args) => String(spawnSync("systemctl", args, { encoding: "utf8", timeout: 15000 }).stdout || "").trim();

runCase(async () => {
  const wrong = [];
  const chat = sc("is-active", "llama-chat");
  if (chat !== "active") wrong.push("llama-chat is " + chat);
  const tier = sc("is-active", "llama-chat-tier");
  if (tier === "active" || tier === "activating") wrong.push("llama-chat-tier is " + tier);
  const en = sc("is-enabled", "llama-chat-tier");
  if (en !== "disabled") wrong.push("llama-chat-tier is-enabled says " + en);
  const win = sc("is-active", "kv-tier-window");
  if (win === "active" || win === "activating") wrong.push("kv-tier-window is still " + win);
  try {
    const r = await fetch(BASE + "/v1/models", { signal: AbortSignal.timeout(3000) });
    const n = (await r.json())?.data?.[0]?.meta?.n_ctx;
    if (n !== 131072) wrong.push("/v1/models n_ctx is " + n);
  } catch (e) { wrong.push("/v1/models did not answer: " + e.message); }
  let left = [];
  try { left = fs.readdirSync(TIER_ROOT).filter((f) => f.endsWith(".kvt")); } catch (e) { wrong.push("cannot list " + TIER_ROOT + ": " + e.code); }
  if (left.length) wrong.push("backing files left: " + left.join(", "));
  if (wrong.length) return broken(wrong.join("; "));
  return held("llama-chat active at n_ctx 131072, llama-chat-tier inactive and disabled, kv-tier-window gone, no .kvt left");
});