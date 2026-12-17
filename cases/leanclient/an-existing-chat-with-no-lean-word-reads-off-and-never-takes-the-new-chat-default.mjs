// An existing chat (it has an id) whose row holds no Lean word, with the new-chat switch on → its chip and its next send carry Lean off: the remembered default is what a NEW chat starts with, and a chat from before the feature never asked for it.
//
// protects: src/modules/chat/hooks/useLeanContext.ts, src/modules/chat/hooks/useChatProviderState.ts
// writes: none
//
// No model call, no server: the hook's own source is read as text. In useLeanState the word is looked up as pick ?? row ?? default; the default may stand there only where the chat has no id.

import fs from "node:fs";
import path from "node:path";
import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = "/home/lyphe/.claude/claudecodeui_lyphe";
const rd = (f) => { try { return fs.readFileSync(path.join(ROOT, f), "utf8"); } catch { return null; } };

runCase(async () => {
  const hook = rd("src/modules/chat/hooks/useLeanContext.ts");
  if (hook === null) return broken("src/modules/chat/hooks/useLeanContext.ts does not exist");
  const m = hook.match(/const word\s*=([^;]*);/);
  if (!m) return broken("useLeanState has no 'const word =' statement to read");
  // Take the pick lookup out: it names chatId only to find the chat's own pick, which says nothing about the default.
  const rest = m[1].replace(/chatPicks\.get\([^)]*\)/, "PICK");
  if (!/defaults/.test(rest)) return held("the default is not in the word's fallback chain at all");
  if (!/chatId/.test(rest)) return broken("the word falls to the remembered default for any chat, an older chat with a NULL row included: " + m[1].trim());
  return held("the default stands in the word only where the chat has no id");
});
