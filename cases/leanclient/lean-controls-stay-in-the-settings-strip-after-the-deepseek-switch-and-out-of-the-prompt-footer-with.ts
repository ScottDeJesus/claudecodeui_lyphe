// The Lean controls keep their places and their words: the chip stands in the data-chat-settings strip after ComposerDeepSeekSwitch and never
// inside PromptInputFooter (INV-8443), the new-chat switches stand after the model dialog gated on the claude provider, and every Lean string of the
// three components is a t('input.lean…', { defaultValue }) call.
//
// protects: src/modules/chat/composer/ChatComposer.tsx, src/modules/chat/composer/ComposerLeanChip.tsx, src/modules/chat/transcript/ProviderSelectionEmptyState.tsx, src/modules/chat/transcript/NewChatLeanSwitches.tsx
// writes: none
//
// The source files are read as text and located by their JSX tags; nothing is run and nothing is written.

import fs from "node:fs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = "/home/lyphe/.claude/claudecodeui_lyphe";
const read = (p: string): string | null => { try { return fs.readFileSync(ROOT + "/" + p, "utf8"); } catch { return null; } };

/** The text of the element opening at `at` (a "<Tag"), to its matching close or self-close, by depth of the same tag. */
function balanced(src: string, at: number, tag: string): [number, number] {
  const open = new RegExp("<" + tag + "(?=[\\s>/])", "g");
  const close = new RegExp("</" + tag + ">", "g");
  let depth = 0;
  const events: Array<[number, number]> = [];
  for (const m of src.matchAll(open)) if (m.index! >= at) events.push([m.index!, 1]);
  for (const m of src.matchAll(close)) if (m.index! >= at) events.push([m.index!, -1]);
  events.sort((a, b) => a[0] - b[0]);
  for (const [pos, d] of events) {
    depth += d;
    if (depth === 0) return [at, pos + tag.length + 3];
  }
  return [at, src.length];
}

runCase(async () => {
  const composer = read("src/modules/chat/composer/ChatComposer.tsx");
  const empty = read("src/modules/chat/transcript/ProviderSelectionEmptyState.tsx");
  const chip = read("src/modules/chat/composer/ComposerLeanChip.tsx");
  const switches = read("src/modules/chat/transcript/NewChatLeanSwitches.tsx");
  if (composer === null || empty === null) return cannotRun("ChatComposer.tsx or ProviderSelectionEmptyState.tsx is not on disk");
  const wrong: string[] = [];

  const strip = composer.indexOf("data-chat-settings");
  const deepseek = composer.indexOf("<ComposerDeepSeekSwitch");
  const leanAt = composer.indexOf("<ComposerLeanChip");
  if (strip < 0 || deepseek < 0) return cannotRun("ChatComposer.tsx has no data-chat-settings strip or no ComposerDeepSeekSwitch to stand after");
  if (leanAt < 0) wrong.push("ChatComposer.tsx draws no <ComposerLeanChip");
  else {
    if (!(leanAt > deepseek && deepseek > strip)) wrong.push("the chip does not stand after ComposerDeepSeekSwitch inside the settings strip");
    const between = composer.slice(deepseek, leanAt);
    if (/<(PromptInputButton|ComposerModelMenu|ComposerPermissionMenu)\b/.test(between)) wrong.push("another control stands between the DeepSeek switch and the Lean chip");
    for (const m of composer.matchAll(/<PromptInputFooter\b/g)) {
      const [a, b] = balanced(composer, m.index!, "PromptInputFooter");
      if (/Lean/.test(composer.slice(a, b))) wrong.push("a Lean control stands inside PromptInputFooter (INV-8443)");
    }
    const strips = [...composer.matchAll(/data-chat-settings/g)].map((m) => m.index!);
    const last = strips[strips.length - 1];
    if (leanAt < strips[0]) wrong.push("the chip stands before the settings strip opens");
    void last;
  }

  const sw = empty.indexOf("<NewChatLeanSwitches");
  if (sw < 0) wrong.push("ProviderSelectionEmptyState.tsx draws no <NewChatLeanSwitches");
  else {
    const gate = empty.slice(Math.max(0, sw - 160), sw);
    if (!/provider\s*===\s*["']claude["']/.test(gate)) wrong.push("the new-chat switches are not gated on provider === \"claude\"");
    const dialogs = [...empty.matchAll(/<\/Dialog>/g)].map((m) => m.index!).filter((i) => i < sw);
    if (dialogs.length === 0) wrong.push("the new-chat switches stand before every Dialog (the model's)");
    const newChat = empty.indexOf("if (isNewChat)");
    if (newChat >= 0 && sw < newChat) wrong.push("the new-chat switches stand outside the new-chat screen");
  }

  for (const [name, src] of [["ComposerLeanChip.tsx", chip], ["NewChatLeanSwitches.tsx", switches]] as const) {
    if (src === null) { wrong.push(name + " is not on disk"); continue; }
    const calls = [...src.matchAll(/\bt\(\s*['"]([^'"]+)['"]\s*,\s*\{[^}]*defaultValue/g)].map((m) => m[1]);
    if (calls.length === 0) wrong.push(name + " has no t('input.lean…', { defaultValue }) call");
    for (const key of calls) if (!/^input\.lean/.test(key)) wrong.push(name + " keys a string '" + key + "', not input.lean…");
    // JSX text that is a bare Lean word, outside a t() call.
    const bare = src.split("\n").filter((l) => /^\s*[^/*{<\s][^{}]*\bLean\b[^{}]*$/.test(l) && !/^\s*(\*|\/\/|import|export|type|\/\*)/.test(l) && !/defaultValue|\bt\(/.test(l) && /^\s*[A-Z][^;=()]*$/.test(l));
    if (bare.length) wrong.push(name + " has bare JSX text with the word Lean: " + bare[0].trim());
  }

  if (wrong.length) return broken("the Lean controls' places or strings are wrong: " + wrong.join("; "));
  return held("the chip stands in the settings strip after the DeepSeek switch and outside PromptInputFooter, the new-chat switches stand after the model dialog gated on claude, and the strings go through t('input.lean…', { defaultValue })");
});
