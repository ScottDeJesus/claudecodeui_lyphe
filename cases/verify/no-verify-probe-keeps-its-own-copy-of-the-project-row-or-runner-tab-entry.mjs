// The .verify probe kit and the house manual as they stand -> every .verify script and hooks/MANUAL.md are read -> no .verify file (lib/console.mjs included) defines or imports PROJECT_ROW or RUNNER_TAB or selects a tab by aria-label="Runner", none outside .verify/lib addresses the sidebar by its md:w-[17.5rem] class, probe-dispatch-card-phases.mjs imports its entry from ./lib/, and MANUAL.md no longer records .verify probes as still selecting the Runner tab by aria-label or defining their own PROJECT_ROW.
//
// protects: .verify, .verify/lib/console.mjs, .verify/probe-dispatch-card-phases.mjs, .verify/probe-runner-widget-list.mjs, .verify/probe-card-fold.mjs, .verify/probe-card-order.mjs, .verify/probe-runner-plan-totals.mjs, .verify/probe-runner-queue-window.mjs, .verify/probe-dispatch-arc-word.mjs, .verify/probe-planner-card.mjs, /home/lyphe/.claude/hooks/MANUAL.md
// writes: none
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import fs from "node:fs";
import path from "node:path";

const VERIFY = "/home/lyphe/.claude/claudecodeui_lyphe/.verify";
const MANUAL = "/home/lyphe/.claude/hooks/MANUAL.md";
const NAMED = [
  "probe-dispatch-card-phases.mjs", "lib/console.mjs", "probe-runner-widget-list.mjs", "probe-card-fold.mjs",
  "probe-card-order.mjs", "probe-runner-plan-totals.mjs", "probe-runner-queue-window.mjs",
  "probe-dispatch-arc-word.mjs", "probe-planner-card.mjs",
];
const SKIP_DIRS = new Set(["node_modules", "artifacts", "shots", ".git"]);
const SCRIPT = /\.(mjs|cjs|js|ts)$/;
// The entry the app removed: the project list's row, the Runner tab by its label, the sidebar by its width class.
const CHECKS = [
  { why: "carries PROJECT_ROW", re: /\bPROJECT_ROW\b/ },
  { why: "carries RUNNER_TAB", re: /\bRUNNER_TAB\b/ },
  { why: "selects the Runner tab by aria-label", re: /aria-label=\\?["']Runner\\?["']/ },
  { why: "addresses the sidebar by its md:w-[17.5rem] class", re: /md\\{0,2}:w-\\{0,2}\[17\\{0,2}\.5rem/, outsideLib: true },
];

function scripts(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) scripts(path.join(dir, e.name), out); }
    else if (e.isFile() && SCRIPT.test(e.name)) out.push(path.join(dir, e.name));
  }
  return out;
}

runCase(async () => {
  if (!fs.existsSync(VERIFY)) return cannotRun(".verify is not on this box");
  const files = scripts(VERIFY, []);
  const stale = new Map();
  for (const f of files) {
    const rel = path.relative(VERIFY, f);
    const text = fs.readFileSync(f, "utf8");
    const hits = CHECKS.filter((c) => !(c.outsideLib && rel.startsWith("lib/")) && c.re.test(text)).map((c) => c.why);
    if (hits.length) stale.set(rel, hits);
  }
  const parts = [];
  for (const n of NAMED) {
    if (!fs.existsSync(path.join(VERIFY, n))) continue;
    if (stale.has(n)) parts.push(".verify/" + n + " " + stale.get(n).join(", "));
  }
  const probe = fs.readFileSync(path.join(VERIFY, "probe-dispatch-card-phases.mjs"), "utf8");
  if (!/from\s+['"]\.\/lib\/[^'"]+['"]/.test(probe)) parts.push(".verify/probe-dispatch-card-phases.mjs imports nothing from ./lib/ — its entry is not the shared kit's");
  const others = [...stale.keys()].filter((k) => !NAMED.includes(k));
  if (others.length) parts.push(".verify: " + others.length + " more file(s) keep their own entry copy (" + others.slice(0, 6).join(", ") + (others.length > 6 ? ", …" : "") + ")");
  const manual = fs.readFileSync(MANUAL, "utf8");
  const claims = [];
  if (/probes?[^\n]{0,80}still select the tab by `?aria-label/.test(manual)) claims.push("still selecting the tab by aria-label=Runner");
  if (/probes define their own `?PROJECT_ROW/.test(manual)) claims.push("defining their own PROJECT_ROW");
  if (claims.length) parts.push("/home/lyphe/.claude/hooks/MANUAL.md still records .verify probes as " + claims.join(" and ") + " (flagged, not done)");
  if (parts.length) return broken(parts.join("; "));
  return held("none of " + files.length + " .verify scripts keeps its own project-row or Runner-tab entry, the card-phases probe enters through ./lib/, and MANUAL.md records no stale copy");
});
