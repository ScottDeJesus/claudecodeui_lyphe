// protects: src/modules/proving-views/ProvingViews.tsx, src/shared/types.ts, src/modules/cerberus/CerberusFoot.tsx, src/modules/cerberus/hooks/useKeptViews.ts, src/modules/cerberus/CerberusPanel.tsx
// writes: none
// Starting from the Cerberus module and the Proving face → their source is read → PROVING_VIEWS holds the codex-review row lazily loading CodexReviewView, and Proving stands in its four places: CerberusView has 'proving', FACES ends with the ninth proving row (FlaskConical), KEPT_VIEWS holds it, and CerberusPanel has exactly one KeptView proving around ProvingViews from the barrel, after Scheduling's.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const codeOf = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const read = (p) => { const f = path.join(ROOT, p); return fs.existsSync(f) ? codeOf(fs.readFileSync(f, "utf8")) : null; };

runCase(async () => {
  const wrong = [];
  const views = read("src/modules/proving-views/ProvingViews.tsx") ?? "";
  const table = (views.match(/PROVING_VIEWS\s*:[^=]*=\s*\[([\s\S]*?)\n\];/) || [])[1] ?? "";
  if (!/\{\s*id:\s*'codex-review',\s*labelKey:\s*'cerberus\.provingViews\.codexReview\.title',\s*View:\s*lazy\(\s*\(\)\s*=>\s*import\('@\/modules\/proving-views\/codex-review\/CodexReviewView'\)/.test(table)) wrong.push("PROVING_VIEWS holds no lazy codex-review row");
  const types = read("src/shared/types.ts") ?? "";
  const cv = (types.match(/type\s+CerberusView\s*=([^;]*);/) || [])[1] ?? "";
  if (!/'proving'/.test(cv)) wrong.push("CerberusView has no 'proving'");
  const foot = read("src/modules/cerberus/CerberusFoot.tsx") ?? "";
  const faces = (foot.match(/const\s+FACES\s*=\s*\[([\s\S]*?)\]\s*as const/) || [])[1] ?? "";
  const rows = [...faces.matchAll(/\{\s*id:\s*'([a-z-]+)'([^}]*)\}/g)];
  const last = rows.at(-1);
  if (rows.length !== 9 || !last || last[1] !== "proving" || !/labelKey:\s*'cerberus\.provingViews\.tab'/.test(last[2]) || !/hintKey:\s*'cerberus\.provingViews\.tabHint'/.test(last[2]) || !/icon:\s*FlaskConical/.test(last[2])) wrong.push("FACES has " + rows.length + " rows, last " + (last ? last[1] : "none") + ", not the ninth proving row");
  const kept = read("src/modules/cerberus/hooks/useKeptViews.ts") ?? "";
  if (!/KEPT_VIEWS[^=]*=\s*\[[^\]]*'proving'/.test(kept)) wrong.push("KEPT_VIEWS lacks 'proving'");
  const panel = read("src/modules/cerberus/CerberusPanel.tsx") ?? "";
  const kv = [...panel.matchAll(/<KeptView\b[^>]*\bid=(?:\{\s*)?["']([a-z-]+)["']/g)].map((m) => [m[1], m.index]);
  const prov = kv.filter(([id]) => id === "proving");
  const sched = kv.find(([id]) => id === "scheduling");
  if (prov.length !== 1) wrong.push("CerberusPanel has " + prov.length + " KeptView proving");
  else {
    if (!sched || sched[1] > prov[0][1]) wrong.push("KeptView proving does not follow Scheduling's");
    const next = kv.find(([, at]) => at > prov[0][1]);
    const body = panel.slice(prov[0][1], next ? next[1] : undefined);
    if (!/<ProvingViews\b/.test(body)) wrong.push("KeptView proving does not hold ProvingViews");
  }
  if (!/import\s*\{[^}]*\bProvingViews\b[^}]*\}\s*from\s*['"]@\/modules\/proving-views['"]/.test(panel)) wrong.push("CerberusPanel does not import ProvingViews from the barrel");
  if (wrong.length) return broken(wrong.join("; "));
  return held("codex-review row lazy in PROVING_VIEWS; proving in CerberusView, ninth FACES row, KEPT_VIEWS, one KeptView after Scheduling's");
});
