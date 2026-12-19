// protects: src/shared/types.ts, src/modules/cerberus/CerberusFoot.tsx, src/modules/cerberus/hooks/useKeptViews.ts, src/modules/cerberus/CerberusPanel.tsx, src/modules/proving-views/ProvingViews.tsx, src/modules/i18n/locales/en/common.json
// writes: none
// The cerberus module and the proving-views face root as they stand -> the strip's four places and PROVING_VIEWS are read -> CerberusView names 'proving'; FACES holds nine rows ending in Proving (FlaskConical, its tab and tabHint keys); KEPT_VIEWS holds 'proving'; CerberusPanel has one KeptView 'proving', after Scheduling's, around ProvingViews taken from the module's barrel; the words read 'Proving' and the hint sentence; PROVING_VIEWS' first row is 'bulletin-compare', lazily loading BulletinCompareView, its rows in the designed order.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const raw = (p) => { try { return fs.readFileSync(path.join(ROOT, p), "utf8"); } catch { return null; } };
const codeOf = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const P = { types: "src/shared/types.ts", foot: "src/modules/cerberus/CerberusFoot.tsx", kept: "src/modules/cerberus/hooks/useKeptViews.ts", panel: "src/modules/cerberus/CerberusPanel.tsx", root: "src/modules/proving-views/ProvingViews.tsx", words: "src/modules/i18n/locales/en/common.json" };
const HINT = "Temporary checks on the bulletins, the codex and the machine's estimates";
const ORDER = ["bulletin-compare", "codex-review", "shadow-scoreboard"];

runCase(async () => {
  const t = {};
  for (const [k, p] of Object.entries(P)) { const r = raw(p); if (r === null) return broken(p + " is not on disk"); t[k] = k === "words" ? r : codeOf(r); }
  const wrong = [];
  const view = t.types.match(/export type CerberusView\s*=([^;]+);/);
  if (!view || !/'proving'/.test(view[1])) wrong.push("CerberusView does not name 'proving'");
  const faces = t.foot.match(/const FACES\s*=\s*\[([\s\S]*?)\]\s*as const/);
  const rows = faces ? [...faces[1].matchAll(/\{[^{}]*\}/g)].map((m) => m[0]) : [];
  const ids = rows.map((r) => (r.match(/id:\s*'([\w-]+)'/) || [])[1]);
  if (rows.length !== 10 || ids[8] !== "proving" || ids[9] !== "gina") wrong.push("FACES holds " + JSON.stringify(ids) + ", not ten with proving ninth and gina tenth");
  else if (!/labelKey:\s*'cerberus\.provingViews\.tab'/.test(rows[8]) || !/hintKey:\s*'cerberus\.provingViews\.tabHint'/.test(rows[8]) || !/icon:\s*FlaskConical\b/.test(rows[8])) wrong.push("the Proving row is " + rows[8].replace(/\s+/g, " "));
  if (rows.length === 10 && !(/labelKey:\s*'cerberus\.gina\.tab'/.test(rows[9]) && /hintKey:\s*'cerberus\.gina\.tabHint'/.test(rows[9]) && /icon:\s*MessageCircleQuestion\b/.test(rows[9]))) wrong.push("the Gina row is " + rows[9].replace(/\s+/g, " "));
  const kept = t.kept.match(/KEPT_VIEWS[^=]*=\s*\[([^\]]*)\]/);
  if (!kept || !/'proving'/.test(kept[1])) wrong.push("KEPT_VIEWS does not hold 'proving'");
  const at = [...t.panel.matchAll(/<KeptView\s+id="proving"/g)].map((m) => m.index);
  if (at.length !== 1) wrong.push(at.length + " KeptView proving in the panel, not one");
  else {
    const inner = t.panel.slice(at[0], t.panel.indexOf("</KeptView>", at[0]));
    if (!/<ProvingViews\s*\/>/.test(inner)) wrong.push("the proving KeptView does not hold <ProvingViews />");
    const sched = t.panel.search(/<KeptView\s+id="scheduling"/);
    if (sched < 0 || sched > at[0]) wrong.push("the proving KeptView is not after Scheduling's");
  }
  if (!/import\s*\{\s*ProvingViews\s*\}\s*from\s*'@\/modules\/proving-views'\s*;/.test(t.panel)) wrong.push("the panel does not take ProvingViews from the module's barrel");
  const table = t.root.match(/PROVING_VIEWS[^=]*=\s*\[([\s\S]*?)\n\];/);
  const rowIds = table ? [...table[1].matchAll(/id:\s*'([\w-]+)'/g)].map((m) => m[1]) : [];
  const ranks = rowIds.map((id) => ORDER.indexOf(id));
  if (rowIds[0] !== "bulletin-compare" || ranks.some((r, i) => r < 0 || (i > 0 && r <= ranks[i - 1]))) wrong.push("PROVING_VIEWS rows " + JSON.stringify(rowIds));
  else {
    const first = table[1].split("\n").find((l) => /id:\s*'bulletin-compare'/.test(l)) ?? "";
    if (!/lazy\(\s*\(\)\s*=>\s*import\('@\/modules\/proving-views\/bulletin-compare\/BulletinCompareView'\)/.test(first)) wrong.push("the bulletin-compare row does not lazily load BulletinCompareView");
  }
  let words;
  try { words = JSON.parse(t.words)?.cerberus?.provingViews ?? {}; } catch (error) { return broken("en/common.json does not parse: " + error.message); }
  if (words.tab !== "Proving") wrong.push("the tab reads " + JSON.stringify(words.tab));
  if (String(words.tabHint ?? "").replace(/’/g, "'") !== HINT) wrong.push("the hint reads " + JSON.stringify(words.tabHint));
  if (wrong.length) return broken(wrong.slice(0, 4).join("; "));
  return held("strip: CerberusView, ten FACES with Proving ninth and Gina tenth, KEPT_VIEWS, one KeptView after Scheduling's; PROVING_VIEWS " + JSON.stringify(rowIds) + "; words Proving and its hint");
});
