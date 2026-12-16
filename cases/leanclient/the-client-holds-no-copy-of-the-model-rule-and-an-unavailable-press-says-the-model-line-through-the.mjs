// A chat on a model Lean does not take → the reading answers available:false → the client draws the chip refused from that answer alone (no opus, fable or sonnet test in the hook), and a press says the model line where the composer says its other refusals, not nothing.
//
// protects: src/modules/chat/hooks/useLeanContext.ts, src/modules/chat/composer/ChatComposer.tsx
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
  const comp = rd("src/modules/chat/composer/ChatComposer.tsx");
  const wrong = [];
  if (hook === null) wrong.push("useLeanContext.ts does not exist yet");
  else {
    const code = hook.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    if (/opus|fable|sonnet|haiku|leanModelAllowed|\[1m\]/i.test(code)) wrong.push("the hook names a model or the rule: " + code.match(/.*(opus|fable|sonnet|haiku|leanModelAllowed|\[1m\]).*/i)[0].trim());
    if (!/available/.test(code)) wrong.push("the hook does not carry the reading's availability");
  }
  const press = /onRefused=\{([^\n]*)\}/.exec(comp);
  if (!press) wrong.push("ChatComposer passes no onRefused");
  else if (/fakePress|noop|undefined/.test(press[1])) wrong.push("onRefused is still the stand-in: " + press[1].trim());
  else if (!/leanModelLine|\bwhy\b/.test(comp.replace(/\/\/.*$/gm, ""))) wrong.push("no sign in ChatComposer that a refused press says the model line (leanModelLine or the reading's why)");
  return wrong.length ? broken(wrong.join("; ")) : held("availability from the reading alone; a refused press is answered");
});
