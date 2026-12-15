// protects: src/modules/chat/composer/ChatComposer.tsx, src/shared/ui/Chip.tsx
// writes: none
//
// The composer's Lean chip (lean-context-mode, phase 4: "the Lean chip takes the Plain chip's place"). It is the app's own
// Chip (Astrolabe: a screen composes the kit and never builds its own), drawn only while leanContextAvailable says the chat
// runs on the local row, selected from leanContext and pressed through onToggleLeanContext, titled by input.leanContextTooltip,
// and worded the DeepSeek chip's phone way: input.leanContextShort ("Lean") in a span hidden from sm up, input.leanContext
// ("Lean context") in a span shown from sm up. The props type carries the three props; Plain's props and doc line are gone.
// The file is read as text, comments left out for the shape and kept for the Plain check; nothing is imported or run.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FILE = "src/modules/chat/composer/ChatComposer.tsx";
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
  if (!/import\s*\{[^}]*\bChip\b[^}]*\}\s*from\s*['"](@\/|(\.\.\/)+)shared\/ui(\/Chip)?['"]/.test(text)) wrong.push("Chip is not imported from src/shared/ui");
  if (/(function|const|class)\s+Chip\b/.test(text)) wrong.push("the file declares a Chip of its own");
  let chip = null;
  for (const m of text.matchAll(/<Chip\b/g)) {
    const open = openingTag(text, m.index);
    if (!open) continue;
    const close = text.indexOf("</Chip>", open.end);
    if (close < 0) continue;
    const body = text.slice(open.end, close);
    if (/input\.leanContext/.test(body)) {
      chip = { at: m.index, tag: open.tag, body };
      break;
    }
  }
  if (!chip) return broken("no <Chip> in " + FILE + " says t('input.leanContext...')" + (wrong.length ? "; " + wrong.join("; ") : ""));
  if (!/\bselected=\{\s*leanContext\s*\}/.test(chip.tag)) wrong.push("the chip is not selected={leanContext}");
  if (!/\bonClick=\{\s*(\(\)\s*=>\s*)?onToggleLeanContext(\(\))?\s*\}/.test(chip.tag)) wrong.push("the chip's click is not onToggleLeanContext");
  if (!/\btitle=\{\s*t\(\s*['"]input\.leanContextTooltip['"]\s*\)\s*\}/.test(chip.tag)) wrong.push("the chip's title is not t('input.leanContextTooltip')");
  if (!phoneOnly(spanClasses(chip.body, "input.leanContextShort"))) wrong.push("t('input.leanContextShort') is not in a sm:hidden span inside the chip");
  if (!fromSm(spanClasses(chip.body, "input.leanContext"))) wrong.push("t('input.leanContext') is not in a hidden sm:inline span inside the chip");
  const before = text.slice(Math.max(0, chip.at - 300), chip.at);
  if (!/\{\s*leanContextAvailable\s*&&\s*\(?\s*$/.test(before)) wrong.push("the chip is not drawn under {leanContextAvailable && ...}");
  if (!/\bleanContext\??\s*:\s*boolean\b/.test(text)) wrong.push("the props type declares no leanContext: boolean");
  if (!/\bonToggleLeanContext\??\s*:\s*\(\s*\)\s*=>\s*void\b/.test(text)) wrong.push("the props type declares no onToggleLeanContext: () => void");
  if (!/\bleanContextAvailable\??\s*:\s*boolean\b/.test(text)) wrong.push("the props type declares no leanContextAvailable: boolean");
  const plain = /plainMode|PlainMode/.exec(raw);
  if (plain) wrong.push("the file still names " + plain[0]);
  return verdict(wrong, "ChatComposer.tsx draws the kit's Chip under leanContextAvailable, selected={leanContext}, pressed through onToggleLeanContext, titled leanContextTooltip, Lean below sm and Lean context from sm; the three props typed; no plainMode left");
});