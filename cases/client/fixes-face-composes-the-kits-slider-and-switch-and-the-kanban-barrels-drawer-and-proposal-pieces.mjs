// protects: src/modules/cerberus/fixes/FixesView.tsx, src/modules/cerberus/fixes/FixProblemRow.tsx, src/modules/cerberus/fixes/FixOpenings.tsx, src/modules/cerberus/fixes/FixStandingLine.tsx, src/modules/kanban/index.ts, src/shared/ui/Slider.tsx
// writes: none
//
// The Fixes page is composed, never built (the house's design rule; cerberus--fix-pipeline, phase 9, ruling 1): its files take
// their controls from Astrolabe's kit (@/shared/ui) — the Slider that sets Fixers at once from 1 to 4, the Switch — and open a
// ticket and a proposal in the bug board's own pieces, KanbanCardDrawer, ProposalOpening, ProposalPromoteDialog and
// ProposalDismissDialog, imported through the kanban module's barrel. No file reaches into src/modules/kanban/ past the barrel,
// draws a raw input, select, textarea or range control, or declares a component under a kit name. The kit exports Slider and the
// barrel exports the four pieces. Files are read as text, comments left out; nothing is imported or run.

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

const KIT_NAMES = /(?:function|const|class)\s+(Slider|Switch|Badge|Button|Readout|Rule|Dialog)\b/;
const PIECES = ["KanbanCardDrawer", "ProposalOpening", "ProposalPromoteDialog", "ProposalDismissDialog"];

runCase(async () => {
  let names;
  try {
    names = (await readdir(path.join(REPO, "src/modules/cerberus/fixes"))).filter((n) => /\.tsx?$/.test(n));
  } catch {
    return broken("src/modules/cerberus/fixes/ is not on disk");
  }
  const wrong = [];
  const texts = {};
  for (const n of names) texts[n] = await source("src/modules/cerberus/fixes/" + n);
  for (const [n, text] of Object.entries(texts)) {
    if (/from\s+['"]@\/modules\/kanban\//.test(text)) wrong.push(n + " reaches into src/modules/kanban past its barrel");
    if (/<(input|select|textarea)\b/.test(text) || /type=["']range["']/.test(text)) wrong.push(n + " draws a raw form control");
    const own = text.match(KIT_NAMES);
    if (own) wrong.push(n + " declares its own " + own[1]);
  }
  for (const piece of PIECES) {
    const user = Object.entries(texts).find(([, t]) => importsFrom(t, piece, "@/modules/kanban") && new RegExp("<" + piece + "\\b").test(t));
    if (!user) wrong.push("no file of the Fixes page draws " + piece + " from @/modules/kanban");
  }
  const view = texts["FixesView.tsx"];
  if (!view) wrong.push("FixesView.tsx is not on disk");
  else {
    for (const name of ["Slider", "Switch"]) if (!importsFrom(view, name, "@/shared/ui")) wrong.push("FixesView.tsx does not import " + name + " from @/shared/ui");
    if (!/<FixProblemRow\b/.test(view)) wrong.push("FixesView.tsx draws no FixProblemRow");
    const s = view.indexOf("<Slider");
    const tag = s === -1 ? "" : view.slice(s, s + 700);
    const num = (w) => (/^\d+$/.test(w) ? Number(w) : Number((view.match(new RegExp("const\\s+" + w + "\\s*(?::[^=]+)?=\\s*(\\d+)")) ?? [])[1]));
    const min = tag.match(/\bmin=\{\s*(\w+)\s*\}/);
    const max = tag.match(/\bmax=\{\s*(\w+)\s*\}/);
    if (s === -1) wrong.push("FixesView.tsx draws no Slider");
    else if (!min || !max || num(min[1]) !== 1 || num(max[1]) !== 4) wrong.push("the Slider is not set 1 to 4 (min " + (min ? min[1] : "none") + ", max " + (max ? max[1] : "none") + ")");
  }
  const kit = (await source("src/shared/ui/index.ts")) ?? (await source("src/shared/ui/index.tsx")) ?? "";
  if (!/export\s*\{[^}]*\bSlider\b[^}]*\}/.test(kit)) wrong.push("the kit (src/shared/ui/index) exports no Slider");
  const barrel = (await source("src/modules/kanban/index.ts")) ?? "";
  for (const piece of PIECES) if (!new RegExp("export\\s*\\{[^}]*\\b" + piece + "\\b").test(barrel)) wrong.push("the kanban barrel does not export " + piece);
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held(names.length + " files compose the kit's Slider (1 to 4) and Switch and the barrel's " + PIECES.join(", ") + "; no deep kanban import, raw control or own kit component");
});
