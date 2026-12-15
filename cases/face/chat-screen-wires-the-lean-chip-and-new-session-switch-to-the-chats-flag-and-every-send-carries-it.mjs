// protects: src/modules/chat/ChatInterface.tsx, src/modules/chat/hooks/useChatProviderState.ts, src/modules/chat/hooks/useChatComposerState.ts, src/modules/chat/transcript/ProviderSelectionEmptyState.tsx, src/shared/hooks/useLeanContextNewChatPreference.ts, src/shared/userSettings.ts
// writes: none
//
// Where the Lean controls meet the chat's flag (lean-context-mode, phase 5: "the chip's value is the chat's flag, read from
// leanContext on the session object the server returns ... a click flips the chat's flag in the composer's state, and
// buildSendOptions carries it on the next send as leanContext. The new-session Switch reads and writes the user preference
// leanContextNewChat"). ChatInterface feeds useChatLeanContext the chat's model, its id and the leanContext its session
// carries, hands the composer the flag, its toggle and its availability from that one hook, hands useChatComposerState the
// same flag, and adopts the new-chat choice for a minted chat; buildSendOptions returns leanContext and lists it among its
// deps, with Plain's applyPlainMode and plainModeEnabled gone; the new-session Switch is checked from and writes
// useLeanContextNewChatPreference, which reads and writes leanContextNewChat; and leanContextNewChat is a user preference born
// after the legacy migration (no localStorage key). How the hook behaves is its own case's; this reads the files as text,
// comments left out, nothing imported or run.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CHAT = "src/modules/chat/ChatInterface.tsx";
const COMPOSER_STATE = "src/modules/chat/hooks/useChatComposerState.ts";
const NEW_SESSION = "src/modules/chat/transcript/ProviderSelectionEmptyState.tsx";
const PREFERENCE_HOOK = "src/shared/hooks/useLeanContextNewChatPreference.ts";
const SETTINGS = "src/shared/userSettings.ts";
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const read = (file) => readFile(path.join(REPO, file), "utf8").then(code, () => null);
const verdict = (wrong, said) => (wrong.length > 0 ? broken(wrong.slice(0, 8).join("; ") + (wrong.length > 8 ? " (+" + (wrong.length - 8) + ")" : "")) : held(said));

// The text inside the bracket that opens at `open`, to its match; strings and template literals honoured.
function inside(text, open) {
  let depth = 0;
  let quote = null;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") quote = c;
    else if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) {
      depth--;
      if (depth === 0) return text.slice(open + 1, i);
    }
  }
  return null;
}

// A bracket's inside split on its top-level commas.
function topLevel(text) {
  const parts = [];
  let depth = 0;
  let quote = null;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") quote = c;
    else if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
    else if (c === "," && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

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

// Whether the hook's fourth argument is the session's leanContext: read off it there, a const declared from it, or the value
// a hook of the app hands back after reading it off the session (followed one step, through its '@/' import).
async function readsSessionFlag(text, arg) {
  if (/\.\s*leanContext\b/.test(arg)) return true;
  if (!/^[A-Za-z_$][\w$]*$/.test(arg)) return false;
  const declared = new RegExp(`\\b(?:const|let)\\s+${esc(arg)}\\b[^;]*;`).exec(text);
  if (declared && /\bleanContext\b/.test(declared[0])) return true;
  if (new RegExp(`\\bleanContext\\s*:\\s*${esc(arg)}\\b`).test(text)) return true;
  const from = new RegExp(`const\\s*\\{[^}]*\\b${esc(arg)}\\b[^}]*\\}\\s*=\\s*(use[\\w$]+)\\s*\\(`).exec(text);
  const imported = from && new RegExp(`import\\s*\\{[^}]*\\b${esc(from[1])}\\b[^}]*\\}\\s*from\\s*['"]@/([^'"]+)['"]`).exec(text);
  if (!imported) return false;
  for (const ext of [".ts", ".tsx"]) {
    const hook = await read("src/" + imported[1] + ext);
    if (hook !== null) return new RegExp(`\\b${esc(arg)}\\b`).test(hook) && /\.\s*leanContext\b/.test(hook);
  }
  return false;
}

runCase(async () => {
  const names = [CHAT, COMPOSER_STATE, NEW_SESSION, PREFERENCE_HOOK, SETTINGS];
  const texts = await Promise.all(names.map(read));
  const missing = names.filter((_, i) => texts[i] === null);
  if (missing.length > 0) return broken("not on disk: " + missing.join(", "));
  const [chat, state, newSession, preferenceHook, settings] = texts;
  const wrong = [];

  // ChatInterface: one useChatLeanContext call, fed the chat's model, id and its session's flag, feeding the rest.
  const hookAt = chat.search(/\buseChatLeanContext\s*\(/);
  if (hookAt < 0) wrong.push(CHAT + " never calls useChatLeanContext");
  else {
    const taken = /const\s*\{([^}]*)\}\s*=\s*$/.exec(chat.slice(Math.max(0, hookAt - 400), hookAt))?.[1] ?? "";
    for (const name of ["leanContext", "toggleLeanContext", "leanContextAvailable", "adoptNewChatLeanContext"]) {
      if (!new RegExp(`(^|[\\s,{])${name}\\s*(,|$)`).test(taken)) wrong.push(`${CHAT} does not take ${name} from useChatLeanContext`);
    }
    const args = topLevel(inside(chat, chat.indexOf("(", hookAt)) ?? "");
    if (args.length !== 4) wrong.push(`useChatLeanContext is called with ${args.length} arguments, not the provider, the model, the chat's id and its session's flag`);
    else {
      if (!/model/i.test(args[1])) wrong.push(`useChatLeanContext's model argument is ${args[1]}`);
      if (!/session/i.test(args[2])) wrong.push(`useChatLeanContext's chat argument is ${args[2]}`);
      if (!(await readsSessionFlag(chat, args[3]))) wrong.push(`useChatLeanContext's fourth argument, ${args[3]}, is not read from the session's leanContext`);
    }
  }
  if ((chat.match(/\badoptNewChatLeanContext\b/g) ?? []).length < 2) wrong.push(CHAT + " never uses adoptNewChatLeanContext, so a minted chat loses its first send's choice");
  const stateAt = chat.search(/\buseChatComposerState\s*\(/);
  const stateArgs = stateAt < 0 ? null : inside(chat, chat.indexOf("(", stateAt));
  if (!stateArgs || !/(^|[\s,{])leanContext\s*(,|:|\}|$)/m.test(stateArgs)) wrong.push(CHAT + " does not hand useChatComposerState the chat's leanContext");
  for (const [prop, value] of [["leanContext", "leanContext"], ["onToggleLeanContext", "toggleLeanContext"], ["leanContextAvailable", "leanContextAvailable"]]) {
    if (!new RegExp(`\\b${prop}=\\{\\s*${value}\\s*\\}`).test(chat)) wrong.push(`${CHAT} does not hand the composer ${prop}={${value}}`);
  }
  if (/plainMode|PlainMode/.test(chat)) wrong.push(CHAT + " still names Plain");

  // useChatComposerState: the flag arrives as an argument and every send's options carry it.
  const fnAt = state.search(/export function useChatComposerState\s*\(/);
  const params = fnAt < 0 ? null : inside(state, state.indexOf("(", fnAt));
  if (!params || !/(^|[\s,{])leanContext\s*(,|=|\}|$)/m.test(params)) wrong.push(COMPOSER_STATE + " does not take leanContext");
  if (!/\bleanContext\??\s*:\s*boolean\b/.test(state)) wrong.push(COMPOSER_STATE + " types no leanContext: boolean");
  const buildAt = state.search(/\bbuildSendOptions\s*=\s*useCallback\s*\(/);
  if (buildAt < 0) wrong.push(COMPOSER_STATE + " has no buildSendOptions = useCallback(...)");
  else {
    const parts = topLevel(inside(state, state.indexOf("(", buildAt)) ?? "");
    const body = parts[0] ?? "";
    const deps = parts[parts.length - 1] ?? "";
    const returned = body.lastIndexOf("return {");
    const options = returned < 0 ? null : inside(body, returned + "return ".length);
    if (!options || !/(^|[\s,{])leanContext\s*(,|:|$)/m.test(options)) wrong.push("buildSendOptions's options carry no leanContext");
    if (!/^\[[\s\S]*\bleanContext\b[\s\S]*\]$/.test(deps)) wrong.push("buildSendOptions does not list leanContext among its deps");
  }
  if (/applyPlainMode|plainModeEnabled|PlainMode|plainMode/.test(state)) wrong.push(COMPOSER_STATE + " still holds Plain's code");

  // The new-session Switch: checked from the preference hook, and its change writes it.
  let enabledRef = null;
  let setterRef = null;
  const bound = /const\s+([A-Za-z_$][\w$]*)\s*=\s*useLeanContextNewChatPreference\s*\(\s*\)/.exec(newSession);
  const spread = /const\s*\{([^}]*)\}\s*=\s*useLeanContextNewChatPreference\s*\(\s*\)/.exec(newSession);
  if (bound) {
    enabledRef = bound[1] + ".enabled";
    setterRef = bound[1] + ".setEnabled";
  } else if (spread) {
    enabledRef = /\benabled\s*:\s*([\w$]+)/.exec(spread[1])?.[1] ?? (/\benabled\b/.test(spread[1]) ? "enabled" : null);
    setterRef = /\bsetEnabled\s*:\s*([\w$]+)/.exec(spread[1])?.[1] ?? (/\bsetEnabled\b/.test(spread[1]) ? "setEnabled" : null);
  }
  if (!enabledRef || !setterRef) wrong.push(NEW_SESSION + " does not read useLeanContextNewChatPreference()");
  else {
    let lean = null;
    for (const m of newSession.matchAll(/<Switch\b/g)) {
      const tag = openingTag(newSession, m.index);
      if (tag && /input\.leanContext/.test(newSession.slice(Math.max(0, m.index - 300), tag.end + 600))) {
        lean = tag.tag;
        break;
      }
    }
    if (!lean) wrong.push(NEW_SESSION + " draws no Switch beside t('input.leanContext...')");
    else {
      if (!new RegExp(`\\bchecked=\\{\\s*${esc(enabledRef)}\\s*\\}`).test(lean)) wrong.push(`the Lean switch is not checked={${enabledRef}}`);
      if (!new RegExp(`\\bon(?:Checked)?Change=\\{[^}]*\\b${esc(setterRef)}\\b`).test(lean)) wrong.push(`the Lean switch's change does not call ${setterRef}`);
    }
  }
  if (!/readUserPreference\s*\(\s*['"]leanContextNewChat['"]/.test(preferenceHook)) wrong.push(PREFERENCE_HOOK + " does not read leanContextNewChat");
  if (!/writeUserPreference\s*\(\s*['"]leanContextNewChat['"]/.test(preferenceHook)) wrong.push(PREFERENCE_HOOK + " does not write leanContextNewChat");
  if (!/\bleanContextNewChat\s*:\s*boolean\s*;/.test(settings)) wrong.push(SETTINGS + "'s UserPreferences holds no leanContextNewChat: boolean");
  if (!/\bleanContextNewChat\s*:\s*null\s*,/.test(settings)) wrong.push(SETTINGS + "'s LEGACY_STORAGE_KEYS holds no leanContextNewChat: null");
  if (/plainMode/.test(settings)) wrong.push(SETTINGS + " still holds plainMode");

  return verdict(wrong, "ChatInterface feeds useChatLeanContext the model, the chat's id and its session's leanContext, hands the composer leanContext, onToggleLeanContext and leanContextAvailable and useChatComposerState the flag, and adopts it for a minted chat; buildSendOptions returns leanContext and lists it in its deps; the new-session Switch is checked from and writes useLeanContextNewChatPreference (leanContextNewChat, no legacy key)");
});
