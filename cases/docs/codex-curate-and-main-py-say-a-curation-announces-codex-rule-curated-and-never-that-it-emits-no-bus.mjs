// protects: /opt/shadow-connector/api/codex_curate.py, /opt/shadow-connector/main.py
// writes: none
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { runCase, held, broken, cannotRun } from "../lib/case.mjs";

const SC = "/opt/shadow-connector";
const text = (rel) => { const f = path.join(SC, rel); return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null; };

// Starting from api/codex_curate.py and main.py after this phase -> both are read -> neither says a curation emits no bus event, both name codex.rule_curated beside the curate surface, and _announce_curation still emits system_event codex.rul

const NO_EVENT = /emits?\s+NO\s+(bus\s+)?event|no\s+bus\s+event|emits\s+nothing\s+on\s+the\s+bus/i;

runCase(async () => {
  const cur = text("api/codex_curate.py"), main = text("main.py");
  if (cur === null || main === null) return cannotRun("api/codex_curate.py or main.py not readable under " + SC);
  const wrong = [];
  for (const [name, t] of [["api/codex_curate.py", cur], ["main.py", main]]) {
    t.split("\n").forEach((l, i) => { if (NO_EVENT.test(l)) wrong.push(name + ":" + (i + 1) + " " + l.trim().slice(0, 100)); });
  }
  if (!/system_event\(\s*["']codex\.rule_curated["']/.test(cur)) wrong.push("_announce_curation no longer emits system_event codex.rule_curated");
  if (!/await\s+_announce_curation\(/.test(cur)) wrong.push("the curate handler does not await _announce_curation");
  const at = main.indexOf("codex_curate_router)");
  const near = at < 0 ? "" : main.slice(Math.max(0, at - 1500), at);
  if (!near.includes("codex.rule_curated")) wrong.push("main.py's comment above include_router(codex_curate_router) does not name codex.rule_curated");
  if (wrong.length) return broken(wrong.join("; "));
  return held("no 'no bus event' claim; both files name codex.rule_curated; _announce_curation emits it and the handler awaits it");
});
