// protects: src/modules/chat/transcript/ProviderSelectionEmptyState.tsx, src/shared/ui/Switch.tsx
// writes: none
//
// The new-session screen's Lean switch (lean-context-mode, phase 4: "the app's Switch sits under the model picker's card ...
// drawn only while the local row (qwen-colab) is picked"). It is the kit's Switch (no switch of the file's own, no hand-rolled
// role="switch"), named t('input.leanContext'), inside a {gate && (...)} block whose gate (or the const it names) tests the
// local row, with the composer chip's two words beside it: input.leanContextShort in a sm:hidden span, input.leanContext in a
// hidden sm:inline span. Where it sits on the screen is a walk's to measure; this reads the file as text, comments left out.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FILE = "src/modules/chat/transcript/ProviderSelectionEmptyState.tsx";
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const verdict = (wrong, said) => (wrong.length > 0 ? broken(wrong.slice(0, 8).join("; ") + (wrong.length > 8 ? " (+" + (wrong.length - 8) + ")" : "")) : held(said));

// The opening tag that starts at `at` ("<Name ..."), braces and quotes honoured, so an arrow inside a prop does not end it.
function openingTag(text, at) {
  let depth = 0;
  let quote = null;
  for (let i = at + 1; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote && text[i - 1] !== "\\") quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === ">" && depth === 0) return { end: i + 1, tag: text.slice(at, i + 1) };
  }
  return null;
}

// The classes of the span whose only child is t('<key>'), or null when no such span is there.
function spanClasses(body, key) {
  const m = new RegExp("<span\\s+className=([\"'])([^\"']*)\\1\\s*>\\s*\\{\\s*t\\(\\s*[\"']" + esc(key) + "[\"']\\s*\\)\\s*\\}\\s*</span>").exec(body);
  return m ? m[2].split(/\s+/).filter(Boolean) : null;
}
const phoneOnly = (cls) => cls !== null && cls.includes("sm:hidden");
const fromSm = (cls) => cls !== null && cls.includes("hidden") && cls.some((c) => /^sm:(inline|inline-flex|inline-block|block|flex)$/.test(c));

runCase(async () => {
  let raw;
  try {
    raw = await readFile(path.join(REPO, FILE), "utf8");
  } catch {
    return broken(FILE + " is not on disk");
  }
  const text = code(raw);
  const wrong = [];
  if (!/import\s*\{[^}]*\bSwitch\b[^}]*\}\s*from\s*['"](@\/|(\.\.\/)+)shared\/ui(\/Switch)?['"]/.test(text)) wrong.push("Switch is not imported from src/shared/ui");
  if (/(function|const|class)\s+Switch\b/.test(text)) wrong.push("the file declares a Switch of its own");
  if (/role=["']switch["']/.test(text)) wrong.push("the file hand-rolls a role=\"switch\" control");
  let found = null;
  for (const m of text.matchAll(/<Switch\b/g)) {
    const open = openingTag(text, m.index);
    if (!open) continue;
    const head = text.slice(Math.max(0, m.index - 1500), m.index);
    const gate = [...head.matchAll(/\{\s*([^{}]*?)\s*&&\s*\(/g)].pop();
    if (!gate) continue;
    const region = head.slice(gate.index) + open.tag + text.slice(open.end, open.end + 600);
    if (/input\.leanContext/.test(region)) {
      found = { tag: open.tag, gate: gate[1].trim(), region };
      break;
    }
  }
  if (!found) return broken("no <Switch> in a {gate && (...)} block beside t('input.leanContext...') in " + FILE + (wrong.length ? "; " + wrong.join("; ") : ""));
  let gateText = found.gate;
  if (/^[A-Za-z_$][\w$]*$/.test(gateText)) {
    const def = new RegExp("(?:const|let)\\s+" + esc(gateText) + "\\s*=\\s*([^;]+);").exec(text);
    if (!def) wrong.push("the switch's gate " + gateText + " is defined nowhere in the file");
    else gateText = def[1];
  }
  if (!/qwen-colab|QWEN_COLAB|isQwenColab/i.test(gateText)) wrong.push("the switch's gate (" + gateText.replace(/\s+/g, " ").slice(0, 120) + ") does not test for the local row");
  if (!/\blabel=\{\s*t\(\s*['"]input\.leanContext['"]\s*\)\s*\}/.test(found.tag)) wrong.push("the switch is not named t('input.leanContext')");
  if (!phoneOnly(spanClasses(found.region, "input.leanContextShort"))) wrong.push("t('input.leanContextShort') is not in a sm:hidden span beside the switch");
  if (!fromSm(spanClasses(found.region, "input.leanContext"))) wrong.push("t('input.leanContext') is not in a hidden sm:inline span beside the switch");
  return verdict(wrong, "the new-session screen draws the kit's Switch, named Lean context, under a gate that tests the local row (" + gateText.replace(/\s+/g, " ").slice(0, 80) + "), Lean below sm and Lean context from sm beside it");
});