// protects: src/modules/cerberus/CerberusPanel.tsx, src/modules/cerberus/CerberusFoot.tsx, src/modules/cerberus/fixes/FixesView.tsx, src/modules/cerberus/fixes/FixStandingLine.tsx, src/modules/cerberus/fleet/NeedCard.tsx, src/modules/cerberus/sheet/CheckSheet.tsx, src/modules/i18n/locales/en/common.json
// writes: none
//
// The Cerberus tab's Fixes face (cerberus--fix-pipeline, phase 9): CerberusPanel imports FixesView from the fixes folder and draws
// it once, under view === 'fixes', with the Catalog still drawn; the tab's foot names a view 'fixes' (cerberus.fixes.tab, "Fixes"
// in en) next to 'catalog'; the Needs-you card and the check sheet each import and draw FixStandingLine, the one line that says
// where the problem stands in the fix pipeline. The files are read as text, comments left out; nothing is imported or run.

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
async function source(rel) {
  try {
    return code(await readFile(path.join(REPO, rel), "utf8"));
  } catch {
    return null;
  }
}
async function english() {
  try {
    return JSON.parse(await readFile(path.join(REPO, "src/modules/i18n/locales/en/common.json"), "utf8"));
  } catch {
    return {};
  }
}
const importsFrom = (text, name, from) =>
  new RegExp("import\\s*(type\\s*)?\\{[^}]*\\b" + name + "\\b[^}]*\\}\\s*from\\s*['\"]" + from.replace(/[/.]/g, "\\$&") + "['\"]").test(text);
const at = (o, key) => key.split(".").reduce((x, k) => (x && typeof x === "object" ? x[k] : undefined), o);

runCase(async () => {
  const panel = await source("src/modules/cerberus/CerberusPanel.tsx");
  const foot = await source("src/modules/cerberus/CerberusFoot.tsx");
  if (panel === null || foot === null) return broken("CerberusPanel.tsx or CerberusFoot.tsx is not on disk");
  const wrong = [];
  const fixes = await source("src/modules/cerberus/fixes/FixesView.tsx");
  if (fixes === null) wrong.push("src/modules/cerberus/fixes/FixesView.tsx is not on disk");
  else if (!/export\s+function\s+FixesView\b/.test(fixes)) wrong.push("FixesView.tsx exports no function FixesView");
  if (!importsFrom(panel, "FixesView", "@/modules/cerberus/fixes/FixesView")) wrong.push("CerberusPanel.tsx does not import FixesView from @/modules/cerberus/fixes/FixesView");
  const mounts = [...panel.matchAll(/<FixesView\b/g)].map((m) => m.index);
  if (mounts.length !== 1) wrong.push("CerberusPanel.tsx draws <FixesView> " + mounts.length + " times, not once");
  else {
    const gate = panel.lastIndexOf("view === 'fixes'", mounts[0]);
    if (gate === -1 || mounts[0] - gate > 400) wrong.push("<FixesView> is not drawn under view === 'fixes'");
  }
  if (!/<CatalogView\b/.test(panel)) wrong.push("CerberusPanel.tsx no longer draws the Catalog");
  const ids = [...foot.matchAll(/\{\s*id:\s*'([a-zA-Z-]+)'/g)].map((m) => m[1]);
  const i = ids.indexOf("fixes");
  if (i === -1) wrong.push("CerberusFoot.tsx names no view 'fixes' (its views: " + ids.join(", ") + ")");
  else if (ids[i - 1] !== "catalog" && ids[i + 1] !== "catalog") wrong.push("the foot's 'fixes' does not stand beside 'catalog' (" + ids.join(", ") + ")");
  if (!/labelKey:\s*'cerberus\.fixes\.tab'/.test(foot)) wrong.push("the foot's Fixes entry does not ask cerberus.fixes.tab");
  const en = await english();
  if (at(en, "cerberus.fixes.tab") !== "Fixes") wrong.push("en cerberus.fixes.tab reads " + JSON.stringify(at(en, "cerberus.fixes.tab")) + ", not Fixes");
  if ((await source("src/modules/cerberus/fixes/FixStandingLine.tsx")) === null) wrong.push("src/modules/cerberus/fixes/FixStandingLine.tsx is not on disk");
  for (const rel of ["src/modules/cerberus/fleet/NeedCard.tsx", "src/modules/cerberus/sheet/CheckSheet.tsx"]) {
    const text = await source(rel);
    if (text === null) wrong.push(rel + " is not on disk");
    else if (!importsFrom(text, "FixStandingLine", "@/modules/cerberus/fixes/FixStandingLine") || !/<FixStandingLine\b/.test(text)) wrong.push(path.basename(rel) + " does not draw FixStandingLine");
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("CerberusPanel draws FixesView once under view 'fixes', the foot reads " + ids.join(" · ") + " (Fixes in en), and NeedCard and CheckSheet draw FixStandingLine");
});
