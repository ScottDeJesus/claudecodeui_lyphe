// A browser with no leanContextDefaults preference → a chat's chip is pressed, and later the new-chat switch → the default reads { lean:false, dropThinking:false } until set, one preference holds both, the key is written in one place of the hook, and neither ChatComposer nor the chip touches it.
//
// protects: src/modules/chat/hooks/useLeanContext.ts, src/modules/chat/transcript/ProviderSelectionEmptyState.tsx, src/modules/chat/composer/ChatComposer.tsx, src/shared/userSettings.ts
// writes: none
//
// No model call, no server: the source files are read as text. A file the fill has not made yet is a break, not a crash.

import fs from "node:fs";
import path from "node:path";
import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = "/home/lyphe/.claude/claudecodeui_lyphe";
const rd = (f) => { try { return fs.readFileSync(path.join(ROOT, f), "utf8"); } catch { return null; } };
const ls = (dir) => fs.readdirSync(path.join(ROOT, dir), { recursive: true }).map((f) => dir + "/" + f).filter((f) => { try { return fs.statSync(path.join(ROOT, f)).isFile(); } catch { return false; } });

runCase(async () => {
  const hook = rd("src/modules/chat/hooks/useLeanContext.ts");
  if (hook === null) return broken("src/modules/chat/hooks/useLeanContext.ts does not exist yet");
  const wrong = [];
  const KEY = "leanContextDefaults";
  const users = ls("src").filter((f) => /\.(ts|tsx)$/.test(f) && rd(f).includes(KEY)).filter((f) => !f.endsWith("src/shared/userSettings.ts"));
  if (users.join() !== "src/modules/chat/hooks/useLeanContext.ts") wrong.push("files other than the hook name the key: " + users.join(", "));
  if (!/readUserPreference[\s\S]{0,200}leanContextDefaults|leanContextDefaults[\s\S]{0,200}readUserPreference/.test(hook)) wrong.push("the hook does not read the key with readUserPreference");
  if (!/lean:\s*false[\s\S]{0,40}dropThinking:\s*false/.test(hook)) wrong.push("no fallback of both false");
  const writes = (hook.match(/writeUserPreference(Entries|s)?\(\s*['"]leanContextDefaults/g) || []).length;
  if (writes !== 1) wrong.push("the key is written " + writes + " times in the hook, want one");
  if (!/leanContextDefaults/.test(rd("src/shared/userSettings.ts"))) wrong.push("userSettings.ts does not know the key");
  return wrong.length ? broken(wrong.join("; ")) : held("one preference, both false until set, one write, held by the hook alone");
});
