// protects: src/shared/types.ts, src/modules/cerberus/CerberusFoot.tsx, src/modules/cerberus/hooks/useKeptViews.ts, src/modules/cerberus/CerberusPanel.tsx, src/modules/daybook-feedback/index.ts, src/modules/i18n/locales/en/common.json
// writes: none
//
// The Gina face stands on the Cerberus strip in its four places, with Proving still ninth: CerberusView names 'gina'; FACES holds
// ten rows, Proving ninth and Gina tenth (cerberus.gina.tab, cerberus.gina.tabHint, MessageCircleQuestion); KEPT_VIEWS holds
// 'gina'; CerberusPanel has one KeptView 'gina' after Proving's around GinaView taken from the module's barrel; the words
// read Gina and the hint sentence.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const raw = (p) => { try { return fs.readFileSync(path.join(ROOT, p), "utf8"); } catch { return null; } };
const codeOf = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const P = { types: "src/shared/types.ts", foot: "src/modules/cerberus/CerberusFoot.tsx", kept: "src/modules/cerberus/hooks/useKeptViews.ts", panel: "src/modules/cerberus/CerberusPanel.tsx", barrel: "src/modules/daybook-feedback/index.ts", words: "src/modules/i18n/locales/en/common.json" };
const HINT = "What Gina sent from the Daybook";

runCase(async () => {
  const t = {};
  for (const [k, p] of Object.entries(P)) { const r = raw(p); if (r === null) return broken(p + " is not on disk"); t[k] = k === "words" ? r : codeOf(r); }
  const wrong = [];
  const view = t.types.match(/export type CerberusView\s*=([^;]+);/);
  if (!view || !/'gina'/.test(view[1])) wrong.push("CerberusView does not name 'gina'");
  const faces = t.foot.match(/const FACES\s*=\s*\[([\s\S]*?)\]\s*as const/);
  const rows = faces ? [...faces[1].matchAll(/\{[^{}]*\}/g)].map((m) => m[0]) : [];
  const ids = rows.map((r) => (r.match(/id:\s*'([\w-]+)'/) || [])[1]);
  if (rows.length !== 10 || ids[8] !== "proving" || ids[9] !== "gina") wrong.push("FACES holds " + JSON.stringify(ids) + ", not ten with proving ninth and gina tenth");
  else if (!/labelKey:\s*'cerberus\.gina\.tab'/.test(rows[9]) || !/hintKey:\s*'cerberus\.gina\.tabHint'/.test(rows[9]) || !/icon:\s*MessageCircleQuestion\b/.test(rows[9])) wrong.push("the Gina row is " + rows[9].replace(/\s+/g, " "));
  if (!/\bMessageCircleQuestion\b/.test((t.foot.match(/import\s*\{[^}]*\}\s*from\s*'lucide-react'/) || [""])[0])) wrong.push("CerberusFoot does not import MessageCircleQuestion from lucide-react");
  const kept = t.kept.match(/KEPT_VIEWS[^=]*=\s*\[([^\]]*)\]/);
  if (!kept || !/'gina'/.test(kept[1])) wrong.push("KEPT_VIEWS does not hold 'gina'");
  const at = [...t.panel.matchAll(/<KeptView\s+id="gina"/g)].map((m) => m.index);
  if (at.length !== 1) wrong.push(at.length + " KeptView gina in the panel, not one");
  else {
    const inner = t.panel.slice(at[0], t.panel.indexOf("</KeptView>", at[0]));
    if (!/<GinaView\b[^>]*\bshown\b/.test(inner)) wrong.push("the gina KeptView does not hold <GinaView … shown …>");
    const proving = t.panel.search(/<KeptView\s+id="proving"/);
    if (proving < 0 || proving > at[0]) wrong.push("the gina KeptView is not after Proving's");
  }
  if (!/import\s*\{\s*GinaView\s*\}\s*from\s*'@\/modules\/daybook-feedback'\s*;/.test(t.panel)) wrong.push("the panel does not take GinaView from the module's barrel");
  if (!/export[^;]*\bGinaView\b|export\s+\*/.test(t.barrel)) wrong.push("the module's index.ts does not export GinaView");
  let words;
  try { words = JSON.parse(t.words)?.cerberus?.gina ?? {}; } catch (error) { return broken("en/common.json does not parse: " + error.message); }
  if (words.tab !== "Gina") wrong.push("the tab reads " + JSON.stringify(words.tab));
  if (String(words.tabHint ?? "").replace(/’/g, "'") !== HINT) wrong.push("the hint reads " + JSON.stringify(words.tabHint));
  if (wrong.length) return broken(wrong.slice(0, 4).join("; "));
  return held("strip: CerberusView names gina; ten FACES with proving ninth and gina tenth; KEPT_VIEWS; one KeptView after Proving's around GinaView from the barrel; words Gina and its hint");
});
