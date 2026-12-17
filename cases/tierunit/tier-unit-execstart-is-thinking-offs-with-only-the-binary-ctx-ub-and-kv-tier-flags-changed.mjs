// protects: deploy/llama-tier/llama-chat-tier.service, /etc/systemd/system/llama-chat.service.d/thinking-off.conf
// writes: none
// The tier unit's ExecStart and thinking-off.conf's ExecStart -> split both into words and set aside --ctx-size, -ub and the three --kv-tier flags -> every other word is the same in the same order, the binary is /opt/llama.cpp-b13396-kvtier/llama-server, --ctx-size is 524288, -ub is 512, 256 or 128, --kv-tier-dir /home/data/llama/kv-tier, --kv-tier-pool-mib 1024, --kv-tier-lookahead off|on|ab, and a comment carries the -ub arithmetic against 131,072 with the 256 MiB margin.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const TIER = process.env.CASE_TIER_UNIT || path.join(REPO, "deploy/llama-tier/llama-chat-tier.service");
const CONF = "/etc/systemd/system/llama-chat.service.d/thinking-off.conf";
const SERVER = "/opt/llama.cpp-b13396-kvtier/llama-server";
const OWN = new Set(["--ctx-size", "-c", "-ub", "--ubatch-size", "--kv-tier-dir", "--kv-tier-pool-mib", "--kv-tier-lookahead"]);

function execStart(text) {
  const lines = text.replace(/\\\n/g, " ").split("\n").map((l) => l.trim()).filter((l) => /^ExecStart=/.test(l));
  const v = lines.map((l) => l.slice("ExecStart=".length).trim()).filter(Boolean);
  return v[v.length - 1] || "";
}
const tokens = (s) => s.match(/"(?:\\.|[^"\\])*"|\S+/g) || [];
function split(t) {
  const rest = [], vals = {};
  for (let i = 0; i < t.length; i++) { if (t[i] === "--kv-unified") { vals[t[i]] = true; continue; } if (OWN.has(t[i])) { vals[t[i]] = t[i + 1]; i++; } else rest.push(t[i]); }
  return { rest, vals };
}

runCase(async () => {
  let tierText;
  try { tierText = fs.readFileSync(TIER, "utf8"); } catch { return broken("no unit at " + TIER); }
  const tier = split(tokens(execStart(tierText)));
  const chat = split(tokens(execStart(fs.readFileSync(CONF, "utf8"))));
  if (!chat.rest.length) return broken("thinking-off.conf has no ExecStart");
  if (tier.rest[0] !== SERVER) return broken("ExecStart runs " + tier.rest[0] + ", not " + SERVER);
  const want = [SERVER, ...chat.rest.slice(1)];
  const n = Math.max(want.length, tier.rest.length);
  for (let i = 0; i < n; i++) if (want[i] !== tier.rest[i]) return broken("ExecStart parts from thinking-off.conf at word " + i + ": " + tier.rest[i] + " where llama-chat has " + want[i]);
  if (!tier.vals["--kv-unified"]) return broken("ExecStart lacks --kv-unified, which the tier needs with --parallel 1");
  const ctx = tier.vals["--ctx-size"] ?? tier.vals["-c"];
  if (ctx !== "524288") return broken("--ctx-size is " + ctx);
  const ub = tier.vals["-ub"] ?? tier.vals["--ubatch-size"];
  if (!["512", "256", "128"].includes(ub)) return broken("-ub is " + ub + ", not one of 512, 256, 128");
  if (tier.vals["--kv-tier-dir"] !== "/home/data/llama/kv-tier") return broken("--kv-tier-dir is " + tier.vals["--kv-tier-dir"]);
  if (tier.vals["--kv-tier-pool-mib"] !== "1024") return broken("--kv-tier-pool-mib is " + tier.vals["--kv-tier-pool-mib"]);
  if (!["off", "on", "ab"].includes(tier.vals["--kv-tier-lookahead"])) return broken("--kv-tier-lookahead is " + tier.vals["--kv-tier-lookahead"]);
  const comments = tierText.split("\n").filter((l) => /^\s*#/.test(l)).join("\n");
  if (!/(-ub|ubatch)/i.test(comments) || !/131[,. ]?072/.test(comments) || !/256/.test(comments)) return broken("no comment carries the -ub arithmetic (-ub, 131,072 and the 256 MiB margin)");
  return held("ExecStart = thinking-off.conf's on the kvtier llama-server, ctx 524288, -ub " + ub + ", tier flags " + tier.vals["--kv-tier-lookahead"] + "/1024");
});