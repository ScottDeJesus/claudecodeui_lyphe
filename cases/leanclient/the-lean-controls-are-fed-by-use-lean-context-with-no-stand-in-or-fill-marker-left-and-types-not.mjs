// The scaffold's chip and new-chat switches → the fill lands → ChatComposer and ProviderSelectionEmptyState take their word, reading and setters from useLeanContext (imported through @/), no Lean FILL marker or leanContextFake remains in src, and the hook declares types, not interfaces.
//
// protects: src/modules/chat/composer/ChatComposer.tsx, src/modules/chat/transcript/ProviderSelectionEmptyState.tsx, src/modules/chat/hooks/useLeanContext.ts, src/modules/chat/composer/leanContextFake.ts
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
  const wrong = [];
  for (const f of ["src/modules/chat/composer/ChatComposer.tsx", "src/modules/chat/transcript/ProviderSelectionEmptyState.tsx"]) {
    const t = rd(f);
    if (/FILL:\s*(lean|onToggleLean|onToggleDropThinking|onLeanRefused|onLeanDefault|onDropThinkingDefault)/.test(t)) wrong.push(f + " still holds a Lean FILL marker");
    if (/leanContextFake|fakeLean|fakePress/.test(t)) wrong.push(f + " still uses the stand-in");
    if (!/from\s+['"]@\/modules\/chat\/hooks\/useLeanContext['"]/.test(t)) wrong.push(f + " does not import useLeanContext through @/");
  }
  if (fs.existsSync(ROOT + "/src/modules/chat/composer/leanContextFake.ts")) wrong.push("leanContextFake.ts is still on disk");
  const hook = rd("src/modules/chat/hooks/useLeanContext.ts");
  if (hook === null) wrong.push("useLeanContext.ts does not exist yet");
  else {
    if (/^\s*(export\s+)?interface\s/m.test(hook)) wrong.push("the hook declares an interface");
    if (/from\s+['"]\.\.?\//.test(hook)) wrong.push("the hook imports by a relative path");
  }
  return wrong.length ? broken(wrong.join("; ")) : held("controls fed by the hook, the stand-in gone");
});
