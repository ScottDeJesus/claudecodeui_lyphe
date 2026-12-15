// protects: deploy/llama-tier/llama-chat-tier.service, /etc/systemd/system/llama-chat-tier.service, /home/data/llama/kv-tier/window/results.jsonl
// writes: none
// The window's results.jsonl beside the repo's and the installed llama-chat-tier.service -> the deepest depth whose kv-tier
// stats carry lookahead off and on in ms per token, and each unit's --kv-tier-lookahead -> both units name the same mode,
// off or on (never ab), the one with the lower ms per token there. CASE_TIER_UNIT and CASE_WINDOW_RESULTS point elsewhere.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const UNIT = process.env.CASE_TIER_UNIT || path.join(REPO, "deploy/llama-tier/llama-chat-tier.service");
const INSTALLED = "/etc/systemd/system/llama-chat-tier.service";
const RESULTS = process.env.CASE_WINDOW_RESULTS || "/home/data/llama/kv-tier/window/results.jsonl";
const rd = (p) => { try { return fs.readFileSync(p, "utf8"); } catch { return null; } };
const mode = (t) => ((t || "").split("\n").filter((l) => !/^\s*#/.test(l)).join("\n").match(/--kv-tier-lookahead[ =]+(\w+)/) || [])[1] || null;

function deepest(text) {
  const parse = (v) => { if (typeof v !== "string" || !v.includes("{")) return null; try { return JSON.parse(v.slice(v.indexOf("{"))); } catch { return null; } };
  const steps = (o, d = 0) => {
    if (typeof o === "string") o = parse(o);
    if (!o || typeof o !== "object" || d > 6) return null;
    if (o.steps && o.steps.off && o.steps.on) return o.steps;
    for (const v of Object.values(o)) { const s = steps(v, d + 1); if (s) return s; }
    return null;
  };
  let best = null;
  for (const line of String(text).split("\n")) {
    let r; try { r = JSON.parse(line); } catch { continue; }
    const s = steps(r);
    const depth = Number(r.depth ?? r.n_tokens ?? r.tokens);
    const off = Number(s?.off?.ms_per_token), on = Number(s?.on?.ms_per_token);
    if (!(depth > 0) || !(off > 0) || !(on > 0)) continue;
    if (!best || depth >= best.depth) best = { depth, off, on, mode: on < off ? "on" : "off" };
  }
  return best;
}

runCase(async () => {
  const repo = mode(rd(UNIT)), inst = mode(rd(INSTALLED));
  const wrong = [];
  if (!repo) wrong.push("the repo's unit carries no --kv-tier-lookahead");
  if (!inst) wrong.push("the installed unit carries no --kv-tier-lookahead");
  if (repo && inst && repo !== inst) wrong.push("repo says " + repo + ", installed says " + inst);
  if (repo && !["on", "off"].includes(repo)) wrong.push("the unit's mode is " + repo + ", not on or off");
  const text = rd(RESULTS);
  if (text == null) wrong.push("the window has written no " + RESULTS);
  const best = text == null ? null : deepest(text);
  if (text != null && !best) wrong.push("no line of results.jsonl carries a depth with lookahead off and on ms per token");
  if (best && repo && repo !== best.mode) wrong.push("at " + best.depth + " tokens " + best.mode + " measured faster (off " + best.off + ", on " + best.on + " ms/token) but the unit says " + repo);
  if (wrong.length) return broken(wrong.join("; "));
  return held("both units say " + repo + ", faster at " + best.depth + " tokens (off " + best.off + ", on " + best.on + " ms/token)");
});
