// protects: /opt/shadow-connector/scripts/mine_estimating_codex.py, /opt/shadow-connector/scripts/mine_estimating_codex_phase2.py, /opt/shadow-connector/outbound/xactimate/carrier_import/_counter_scope_rules.py, /opt/shadow-connector/core/estimating_codex/consequence/rules_loader.py, /opt/shadow-connector/core/estimating_codex/export.py, /opt/shadow-connector/core/estimating_codex/mining/consequence_seed_audit.py, /opt/shadow-connector/main.py, /opt/shadow-connector/api/codex_curate.py
// writes: none
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { runCase, held, broken, cannotRun } from "../lib/case.mjs";

const SC = "/opt/shadow-connector";
const text = (rel) => { const f = path.join(SC, rel); return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null; };

// Starting from shadow-connector's tree after the Codex review page's retirement -> its tracked and unignored .py, .html, .js and .mjs files are searched and the six files whose runs send the operator to curation are read -> none names codex_

const SIX = ["scripts/mine_estimating_codex.py","scripts/mine_estimating_codex_phase2.py","outbound/xactimate/carrier_import/_counter_scope_rules.py","core/estimating_codex/consequence/rules_loader.py","core/estimating_codex/export.py","core/estimating_codex/mining/consequence_seed_audit.py"];
const WORDS = "CloudCLI's Cerberus tab, Proving, Codex review";

runCase(async () => {
  const g = spawnSync("git", ["-C", SC, "grep", "-n", "-I", "--untracked", "-E", "codex_review|dashboard/codex-review", "--", "*.py", "*.html", "*.js", "*.mjs"], { encoding: "utf8", timeout: 120000 });
  if (g.error || (g.status !== 0 && g.status !== 1)) return cannotRun("git grep would not run: " + (g.error?.message ?? g.stderr));
  const wrong = g.stdout.split("\n").filter(Boolean).map((l) => "names the page: " + l.slice(0, 140));
  for (const rel of SIX) {
    const t = text(rel);
    if (t === null) wrong.push(rel + " missing");
    else if (!t.includes(WORDS)) wrong.push(rel + " does not say " + WORDS);
  }
  if (wrong.length) return broken(wrong.slice(0, 8).join("; ") + (wrong.length > 8 ? " (+" + (wrong.length - 8) + ")" : ""));
  return held("no .py/.html/.js/.mjs names codex_review or dashboard/codex-review; the six messages name the Proving tab's Codex review");
});
