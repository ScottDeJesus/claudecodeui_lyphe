// protects: deploy/llama-tier/llama-chat-tier.service, /etc/systemd/system/llama-chat.service, /etc/systemd/system/llama-chat.service.d/
// writes: none
// deploy/llama-tier/llama-chat-tier.service beside llama-chat.service and its drop-ins as systemd merges them -> compare key by key -> [Unit] has Conflicts=llama-chat.service, After with llama-chat.service and llama-chat's own After targets, its Wants and StartLimit values; [Service] has llama-chat's User, Group, SupplementaryGroups, HOME, OOMScoreAdjust, TimeoutStartSec, RestartSec, Restart=on-failure, ExecStartPost=/usr/local/bin/llama-chat-headroom, GDN_CHUNKED=1 and FA_SPARSE_DISABLE=1, WorkingDirectory and LD_LIBRARY_PATH /opt/llama.cpp-b13396-kvtier, and no setting names b13084.
// The tier's unit is compared key by key with llama-chat's unit and every drop-in as systemd would merge them.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const TIER = process.env.CASE_TIER_UNIT || path.join(REPO, "deploy/llama-tier/llama-chat-tier.service");
const CHAT = "/etc/systemd/system/llama-chat.service";
const DROPINS = "/etc/systemd/system/llama-chat.service.d";
const KVTIER = "/opt/llama.cpp-b13396-kvtier";

function parse(text, out = {}) {
  let sec = "";
  for (const raw of text.replace(/\\\n/g, " ").split("\n")) {
    const l = raw.trim();
    if (!l || l.startsWith("#") || l.startsWith(";")) continue;
    const m = l.match(/^\[(.+)\]$/);
    if (m) { sec = m[1]; out[sec] ??= {}; continue; }
    const i = l.indexOf("=");
    if (i < 0) continue;
    const k = l.slice(0, i).trim(), v = l.slice(i + 1).trim();
    out[sec] ??= {};
    out[sec][k] ??= [];
    if (v === "") out[sec][k] = []; else out[sec][k].push(v);
  }
  return out;
}
const words = (u, s, k) => ((u[s] || {})[k] || []).join(" ").split(/\s+/).filter(Boolean);
const last = (u, s, k) => { const a = (u[s] || {})[k] || []; return a[a.length - 1]; };
function env(u) {
  const e = {};
  for (const v of (u.Service || {}).Environment || []) {
    for (const m of v.matchAll(/"([^"=]+)=([^"]*)"|([^\s"=]+)=(\S*)/g)) e[m[1] || m[3]] = m[1] ? m[2] : m[4];
  }
  return e;
}

runCase(async () => {
  let tierText;
  try { tierText = fs.readFileSync(TIER, "utf8"); } catch { return broken("no unit at " + TIER); }
  const chat = parse(fs.readFileSync(CHAT, "utf8"));
  for (const f of fs.readdirSync(DROPINS).filter((n) => n.endsWith(".conf")).sort()) parse(fs.readFileSync(path.join(DROPINS, f), "utf8"), chat);
  const tier = parse(tierText);
  if (!words(tier, "Unit", "Conflicts").includes("llama-chat.service")) return broken("[Unit] has no Conflicts=llama-chat.service");
  const after = words(tier, "Unit", "After");
  for (const a of ["llama-chat.service", ...words(chat, "Unit", "After")]) if (!after.includes(a)) return broken("After lacks " + a);
  for (const w of words(chat, "Unit", "Wants")) if (!words(tier, "Unit", "Wants").includes(w)) return broken("Wants lacks " + w);
  for (const k of ["StartLimitIntervalSec", "StartLimitBurst"]) if (last(tier, "Unit", k) !== last(chat, "Unit", k)) return broken(k + " is " + last(tier, "Unit", k) + ", llama-chat's " + last(chat, "Unit", k));
  for (const k of ["User", "Group", "SupplementaryGroups", "OOMScoreAdjust", "TimeoutStartSec", "RestartSec"]) {
    if (last(tier, "Service", k) !== last(chat, "Service", k)) return broken(k + " is " + last(tier, "Service", k) + ", llama-chat's " + last(chat, "Service", k));
  }
  if (last(tier, "Service", "Restart") !== "on-failure") return broken("Restart is " + last(tier, "Service", "Restart"));
  if (!((tier.Service || {}).ExecStartPost || []).includes("/usr/local/bin/llama-chat-headroom")) return broken("no ExecStartPost=/usr/local/bin/llama-chat-headroom");
  if (last(tier, "Service", "WorkingDirectory") !== KVTIER) return broken("WorkingDirectory is " + last(tier, "Service", "WorkingDirectory"));
  const te = env(tier), ce = env(chat);
  const want = { LD_LIBRARY_PATH: KVTIER, HOME: ce.HOME, GGML_VK_DISABLE_GDN_CHUNKED: "1", GGML_VK_FA_SPARSE_DISABLE: "1" };
  for (const [k, v] of Object.entries(want)) if (te[k] !== v) return broken("Environment " + k + " is " + te[k] + ", want " + v);
  const b13084 = tierText.split("\n").find((l) => !/^\s*[#;]/.test(l) && /b13084/.test(l));
  if (b13084) return broken("a setting still names llama-chat's install: " + b13084.trim());
  return held("Unit and Service keys match llama-chat's (merged with its drop-ins), the folder and env are the kvtier build's");
});