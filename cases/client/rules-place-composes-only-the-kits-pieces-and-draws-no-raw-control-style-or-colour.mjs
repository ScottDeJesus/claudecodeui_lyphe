// protects: src/modules/rules/
// writes: none
//
// The Rules place composes Astrolabe and builds nothing of its own (rules-screen phase 4; REQUIREMENTS.md: "The system decides
// which components exist; screens compose them, never build their own"). Every .tsx file under src/modules/rules draws no raw
// control, sets no style prop, names no palette colour class and holds no colour literal, and no stylesheet stands there. The
// pieces the design names come from @/shared/ui: RulesPlace its Tabs, WrittenRulesFace Collapsible, Banner and Button,
// DocstoreRulesFace Input, Collapsible and Button, HooksFace Badge, RemoveRuleDialog ConfirmDialog; Spinner and EmptyState are
// drawn somewhere in the place, and both rule faces draw a rule's text through MarkdownPreview. Read as text, comments left out.

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const RULES = path.join(REPO, "src/modules/rules");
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
    else out.push(full);
  }
  return out;
}
const at = (o, key) => key.split(".").reduce((x, k) => (x && typeof x === "object" ? x[k] : undefined), o);
const valueOf = (en, key) => ["", "_one", "_other"].map((s) => at(en, key + s)).find((v) => typeof v === "string");
const KEY = /\bt\(\s*['"]([A-Za-z0-9_.-]+)['"]\s*[,)]/g;
const verdict = (wrong, said) => (wrong.length > 0 ? broken(wrong.slice(0, 8).join("; ") + (wrong.length > 8 ? " (+" + (wrong.length - 8) + ")" : "")) : held(said));

const RAW = /<(button|input|select|textarea|dialog|table|svg|option|details|summary)\b/;
const STYLE = /\sstyle=\{/;
const PALETTE = "red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone|black|white";
const COLOUR_CLASS = new RegExp("(^|[\\s:'\"])(text|bg|border|fill|stroke|ring|outline|from|via|to|decoration|divide|shadow|accent|caret)-(" + PALETTE + ")(-\\d{2,3})?(\\/\\d+)?(?=$|[\\s'\"])");
const COLOUR_LITERAL = /(#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl|hsla|oklch|oklab)\()/;
const MARKDOWN = /\bimport\b[^;]*\bMarkdownPreview\b[^;]*\bfrom\b/;
const WANTS = {
  "RulesPlace.tsx": ["Tabs"],
  "WrittenRulesFace.tsx": ["Collapsible", "Banner", "Button"],
  "DocstoreRulesFace.tsx": ["Input", "Collapsible", "Button"],
  "HooksFace.tsx": ["Badge"],
  "RemoveRuleDialog.tsx": ["ConfirmDialog"],
};
const SOMEWHERE = ["Spinner", "EmptyState"];

function kitNames(text) {
  const names = new Set();
  for (const m of text.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*['"]@\/shared\/ui(?:\/[A-Za-z]+)?['"]/g)) {
    for (const part of m[1].split(",")) {
      const name = part.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0];
      if (name) names.add(name);
    }
  }
  return names;
}

runCase(async () => {
  const files = await filesUnder(RULES);
  const wrong = [];
  const kit = {};
  const all = new Set();
  let drawn = 0;
  for (const file of files) {
    const rel = path.relative(RULES, file);
    if (/\.(css|scss|sass|less)$/.test(file)) { wrong.push(rel + " is a stylesheet"); continue; }
    if (!/\.tsx$/.test(file)) continue;
    drawn += 1;
    const text = code(await readFile(file, "utf8"));
    const raw = RAW.exec(text);
    if (raw) wrong.push(rel + " draws a raw <" + raw[1] + ">");
    if (STYLE.test(text)) wrong.push(rel + " sets a style prop");
    const cls = COLOUR_CLASS.exec(text);
    if (cls) wrong.push(rel + " names the colour class " + cls[0].trim());
    const lit = COLOUR_LITERAL.exec(text);
    if (lit) wrong.push(rel + " holds the colour " + lit[0]);
    const names = kitNames(text);
    for (const n of names) all.add(n);
    kit[path.basename(file)] = { names, markdown: MARKDOWN.test(text) };
  }
  if (drawn === 0) return broken("src/modules/rules holds no .tsx file");
  for (const [name, wants] of Object.entries(WANTS)) {
    const seen = kit[name];
    if (!seen) { wrong.push(name + " is not on disk"); continue; }
    const missing = wants.filter((w) => !seen.names.has(w));
    if (missing.length > 0) wrong.push(name + " takes no " + missing.join(", ") + " from @/shared/ui");
  }
  const absent = SOMEWHERE.filter((w) => !all.has(w));
  if (absent.length > 0) wrong.push("no file of the place takes " + absent.join(", ") + " from @/shared/ui");
  for (const name of ["WrittenRulesFace.tsx", "DocstoreRulesFace.tsx"]) if (kit[name] && !kit[name].markdown) wrong.push(name + " draws no MarkdownPreview");
  return verdict(wrong, drawn + " .tsx files: no raw control, style prop, palette class or colour literal; each named piece taken from @/shared/ui, Spinner and EmptyState drawn, both rule faces on MarkdownPreview");
});
