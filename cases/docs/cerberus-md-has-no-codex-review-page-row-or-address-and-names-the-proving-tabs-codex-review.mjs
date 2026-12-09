// protects: /opt/shadow-connector/cerberus/Cerberus.MD
// writes: none
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { runCase, held, broken, cannotRun } from "../lib/case.mjs";

const SC = "/opt/shadow-connector";
const text = (rel) => { const f = path.join(SC, rel); return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null; };

// Starting from cerberus/Cerberus.MD after the Codex review page's retirement -> it is read -> its Pages table carries no Codex Review row, it names neither codex_review.html nor /dashboard/codex-review, and it names CloudCLI's Cerberus tab, 

runCase(async () => {
  const md = text("cerberus/Cerberus.MD");
  if (md === null) return cannotRun("cerberus/Cerberus.MD not readable");
  const wrong = [];
  md.split("\n").forEach((l, i) => {
    if (/codex_review\.html|\/dashboard\/codex-review/.test(l)) wrong.push("line " + (i + 1) + " names the page: " + l.trim().slice(0, 100));
    if (/^\|\s*\*\*Codex Review\*\*\s*\|/.test(l)) wrong.push("line " + (i + 1) + " is a Codex Review Pages row");
  });
  if (!md.includes("Proving, Codex review")) wrong.push("never names CloudCLI's Cerberus tab, Proving, Codex review");
  if (wrong.length) return broken(wrong.slice(0, 6).join("; "));
  return held("no Codex Review page row or address; the Proving tab's Codex review is named");
});
