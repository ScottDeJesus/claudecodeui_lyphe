// protects: src/modules/arete/, src/modules/kanban/index.ts, src/modules/rnd/RndScheduleSection.tsx
// writes: none
//
// Arete's station is composed, never built (arete-station, phase 7, seam J; Astrolabe: "screens compose them, never build their
// own"): no file under src/modules/arete draws a raw control, sets a style prop, names a palette colour or a colour literal,
// declares a component under a kit name, or reaches into src/modules/kanban past its barrel. A ticket opens in the board's own
// KanbanCardDrawer and a suggestion in ProposalOpening, both through the kanban barrel as FixOpenings reaches them; the
// Readouts are the kit's; AreteSettingsSheet is the kit's Sheet holding RndScheduleSection as it is and AgentLaunchChoice.
// One native button is allowed, in AreteRows.tsx alone: a row's whole line as its press, styled by that file's ROW constant (the
// pattern CandidateRow and the roadmap's PanelRows rows use); any other raw control, or one in another file, is built by hand.
// Files are read as text, comments left out; nothing is imported or run.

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
async function filesUnder(dir) {
  const out = [];
  let ents;
  try {
    ents = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const ent of ents) {
    if (ent.name === "node_modules" || ent.name === "story") continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...(await filesUnder(full)));
    else if (/\.(ts|tsx)$/.test(ent.name)) out.push(full);
  }
  return out;
}
async function english() {
  try {
    return JSON.parse(await readFile(path.join(REPO, "src/modules/i18n/locales/en/common.json"), "utf8"));
  } catch {
    return null;
  }
}
const at = (o, key) => key.split(".").reduce((x, k) => (x && typeof x === "object" ? x[k] : undefined), o);
const resolves = (en, key) => ["", "_one", "_other"].some((s) => typeof at(en, key + s) === "string");
const verdict = (wrong, said) => (wrong.length > 0 ? broken(wrong.slice(0, 8).join("; ") + (wrong.length > 8 ? " (+" + (wrong.length - 8) + ")" : "")) : held(said));

const RAW = /<(button|input|select|textarea|dialog|table|svg|option)\b/;
const PALETTE = "red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone|black|white";
const COLOUR_CLASS = new RegExp("(^|[\\s:'\"])(text|bg|border|fill|stroke|ring|outline|from|via|to|decoration|divide|shadow|accent|caret)-(" + PALETTE + ")(-\\d{2,3})?(\\/\\d+)?(?=$|[\\s'\"])");
const COLOUR_LITERAL = /(#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl|hsla|oklch|oklab)\()/;
const KIT_NAMES = /(?:function|const|class)\s+(Button|Badge|Readout|Rule|Dialog|Sheet|Tabs|Switch|Opening|Input|Field|Slider|SegmentedControl|EmptyState|HeadTools)\b/;
const takes = (text, name, from) => new RegExp("import\\s*\\{[^}]*\\b" + name + "\\b[^}]*\\}\\s*from\\s*['\"]" + from + "['\"]").test(text) && new RegExp("<" + name + "\\b").test(text);

runCase(async () => {
  const dir = path.join(REPO, "src/modules/arete");
  const files = await filesUnder(dir);
  if (files.length === 0) return broken("src/modules/arete holds no .ts or .tsx file");
  const wrong = [];
  const texts = {};
  for (const file of files) {
    const rel = path.relative(dir, file);
    const text = code(await readFile(file, "utf8"));
    texts[rel] = text;
    const raw = RAW.exec(rel === "AreteRows.tsx" ? text.replace(/<button\b(?=[\s\S]{0,400}?\bROW\b)/g, "<row-press") : text);
    if (raw) wrong.push(rel + " draws a raw <" + raw[1] + ">");
    if (/\sstyle=\{/.test(text)) wrong.push(rel + " sets a style prop");
    const cls = COLOUR_CLASS.exec(text);
    if (cls) wrong.push(rel + " names the colour class " + cls[0].trim());
    const lit = COLOUR_LITERAL.exec(text);
    if (lit) wrong.push(rel + " holds the colour " + lit[0]);
    const own = KIT_NAMES.exec(text);
    if (own) wrong.push(rel + " declares its own " + own[1]);
    if (/(from\s+|import\(\s*)['"]@\/modules\/kanban\//.test(text)) wrong.push(rel + " reaches into src/modules/kanban past its barrel");
  }
  const all = Object.values(texts);
  for (const piece of ["KanbanCardDrawer", "ProposalOpening"]) if (!all.some((t) => takes(t, piece, "@/modules/kanban"))) wrong.push("no file draws " + piece + " from @/modules/kanban");
  if (!all.some((t) => takes(t, "Readout", "@/shared/ui"))) wrong.push("no file draws the kit's Readout");
  const sheet = texts["AreteSettingsSheet.tsx"];
  if (sheet === undefined) wrong.push("AreteSettingsSheet.tsx is not on disk");
  else {
    if (!takes(sheet, "Sheet", "@/shared/ui")) wrong.push("AreteSettingsSheet.tsx draws no kit Sheet");
    if (!takes(sheet, "RndScheduleSection", "@/modules/rnd(/RndScheduleSection)?")) wrong.push("AreteSettingsSheet.tsx does not draw RndScheduleSection");
    if (!takes(sheet, "AgentLaunchChoice", "@/modules/agent-launch(/AgentLaunchChoice)?")) wrong.push("AreteSettingsSheet.tsx does not draw AgentLaunchChoice");
  }
  if (texts["AreteStation.tsx"] === undefined) wrong.push("AreteStation.tsx is not on disk");
  return verdict(wrong, files.length + " files: no raw control, style prop, colour or kit-named component, kanban only through its barrel; drawer, proposal, Readout, Sheet, schedule section and launch choice composed");
});
