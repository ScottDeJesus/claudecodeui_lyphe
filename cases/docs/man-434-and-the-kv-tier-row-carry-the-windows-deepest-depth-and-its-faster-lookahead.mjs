// protects: /home/data/llama/kv-tier/window/results.jsonl, rust/kv-tier, deploy/llama-tier
// writes: none
// Docstore rows MAN-434 and the kv-tier manual rows (package cloudcli:rust/kv-tier, titles beginning "kv-tier") beside the
// window's results.jsonl -> MAN-434 and at least one kv-tier row each name the deepest depth the window reached and a
// lookahead line naming the mode that measured faster there. Read through the docstore verbs, never written.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { broken, held, runCase } from "../lib/case.mjs";

const RESULTS = process.env.CASE_WINDOW_RESULTS || "/home/data/llama/kv-tier/window/results.jsonl";
const HOME = process.env.HOME || "/home/lyphe";
const DS = [path.join(HOME, ".claude/scripts/docstore"), "docstore"].find((p) => p === "docstore" || fs.existsSync(p));
const ds = (args) => { const r = spawnSync(DS, [...args, "--text"], { encoding: "utf8", timeout: 30000 }); return r.status === 0 ? String(r.stdout) : null; };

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

const depthRe = (n) => {
  const s = String(Math.round(n)); const g = [];
  for (let i = s.length; i > 0; i -= 3) g.unshift(s.slice(Math.max(0, i - 3), i));
  return new RegExp("(?<!\\d)" + g.join("[,\\u2009\\u202f ]?") + "(?!\\d)");
};

runCase(async () => {
  let text; try { text = fs.readFileSync(RESULTS, "utf8"); } catch { return broken("the window has written no " + RESULTS); }
  const best = deepest(text);
  if (!best) return broken("no line of results.jsonl carries a depth with lookahead off and on ms per token");
  const says = (body) => depthRe(best.depth).test(body) && new RegExp("lookahead[^\\n]{0,120}\\b" + best.mode + "\\b", "i").test(body);
  const man = ds(["get", "MAN-434"]);
  const wrong = [];
  if (man == null) wrong.push("docstore get MAN-434 failed");
  else if (!says(man)) wrong.push("MAN-434 does not name depth " + best.depth + " with lookahead " + best.mode);
  const list = ds(["list", "cloudcli:rust/kv-tier"]);
  const tokens = (list || "").split("\n").filter((l) => /\|\s*kv-tier/i.test(l)).map((l) => l.trim().split(/\s+/)[0]).filter(Boolean);
  if (!tokens.length) wrong.push("no kv-tier manual row found in cloudcli:rust/kv-tier");
  else if (!tokens.some((t) => says(ds(["get", t]) || ""))) wrong.push("no kv-tier row (" + tokens.join(", ") + ") names depth " + best.depth + " with lookahead " + best.mode);
  if (wrong.length) return broken(wrong.join("; "));
  return held("MAN-434 and a kv-tier row name " + best.depth + " tokens and lookahead " + best.mode);
});
