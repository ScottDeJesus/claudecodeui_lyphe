// protects: src/modules/test-suite/
// writes: none
//
// THE TEST SUITE SCREEN IS ASTROLABE, COMPOSED FROM THE KIT (test-suite-screen phase 3; the plan-time requirement
// "The system decides which components exist; screens compose them, never build their own"; module size "Default file
// ceiling is 300 LOC"). Every file of the screen draws through src/shared/ui: no raw control (button, input, select,
// textarea, dialog, table, svg, option, details, summary), no style prop, no palette colour class or colour literal, no
// stylesheet and no UI library beside the kit. A need the kit does not meet goes to the designer as a ruling, never
// into a private component here. And no .ts or .tsx file of the folder runs past 300 lines.
//
// The files are read as text, comments left out; nothing is imported or run.

import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FOLDER = path.join(REPO, "src/modules/test-suite");
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
async function source(rel) {
  try {
    return code(await readFile(path.join(REPO, rel), "utf8"));
  } catch {
    return null;
  }
}
async function onDisk(rel) {
  try {
    await stat(path.join(REPO, rel));
    return true;
  } catch {
    return false;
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
    else out.push(full);
  }
  return out;
}
const verdict = (wrong, said) => (wrong.length > 0 ? broken(wrong.slice(0, 8).join("; ") + (wrong.length > 8 ? " (+" + (wrong.length - 8) + ")" : "")) : held(said));

const SCREEN = ["TestSuiteTab.tsx", "SuiteFigures.tsx", "views/BrokenView.tsx", "views/CasesView.tsx", "views/ChecksView.tsx", "CaseRow.tsx", "CaseSheet.tsx", "CaseWordBadge.tsx", "CaseCureBadge.tsx", "CaseSentence.tsx"];
const CEILING = 300;
const RAW = /<(button|input|select|textarea|dialog|table|svg|option|details|summary)\b/;
const STYLE = /\sstyle=\{/;
const PALETTE = "red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone|black|white";
const COLOUR_CLASS = new RegExp("(^|[\\s:'\"`])(text|bg|border|fill|stroke|ring|outline|from|via|to|decoration|divide|shadow|accent|caret)-(" + PALETTE + ")(-\\d{2,3})?(\\/\\d+)?(?=$|[\\s'\"`])");
const COLOUR_LITERAL = /(#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl|hsla|oklch|oklab)\()/;
const STYLESHEET = /import\s+(?:[^'"]*from\s+)?['"][^'"]+\.(css|scss|sass|less)['"]/;
const UI_LIBRARY = /from\s+['"](@radix-ui\/[^'"]*|vaul|cmdk|@headlessui\/[^'"]*|react-select|@mui\/[^'"]*|antd)['"]/;

runCase(async () => {
  const wrong = [];
  for (const rel of SCREEN) if (!(await onDisk("src/modules/test-suite/" + rel))) wrong.push("src/modules/test-suite/" + rel + " is not on disk");
  const files = (await filesUnder(FOLDER)).filter((f) => /\.(ts|tsx)$/.test(f));
  if (files.length === 0) return broken("src/modules/test-suite holds no .ts or .tsx file");
  let longest = 0;
  for (const file of files) {
    const rel = path.relative(FOLDER, file);
    const whole = await readFile(file, "utf8");
    const lines = whole.replace(/\n$/, "").split("\n").length;
    longest = Math.max(longest, lines);
    if (lines > CEILING) wrong.push(rel + " runs " + lines + " lines, past " + CEILING);
    const text = code(whole);
    const raw = RAW.exec(text);
    if (raw) wrong.push(rel + " draws a raw <" + raw[1] + ">");
    if (STYLE.test(text)) wrong.push(rel + " sets a style prop");
    const cls = COLOUR_CLASS.exec(text);
    if (cls) wrong.push(rel + " names the colour class " + cls[0].trim());
    const lit = COLOUR_LITERAL.exec(text);
    if (lit) wrong.push(rel + " holds the colour " + lit[0]);
    if (STYLESHEET.test(text)) wrong.push(rel + " imports a stylesheet");
    const lib = UI_LIBRARY.exec(text);
    if (lib) wrong.push(rel + " takes UI from " + lib[1] + " instead of @/shared/ui");
  }
  return verdict(wrong, files.length + " files under src/modules/test-suite, the ten screen files among them, draw no raw control, style prop, palette class, colour literal, stylesheet or other UI library; the longest runs " + longest + " lines");
});
