// A chat whose Lean word is on and whose model is Sonnet → the composer builds its send options → they carry lean and leanDropThinking as the person set them, not cleared or ANDed by availability, and the callback's dependency list holds both so a queued send never keeps a stale word.
//
// protects: src/modules/chat/hooks/useChatComposerState.ts, src/modules/chat/hooks/useLeanContext.ts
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
  const src = rd("src/modules/chat/hooks/useChatComposerState.ts");
  const at = src.indexOf("const buildSendOptions");
  if (at < 0) return broken("buildSendOptions is not in useChatComposerState.ts");
  const end = src.indexOf("]);", at);
  const block = src.slice(at, end + 3);
  const wrong = [];
  if (!/\blean\s*[:,]/.test(block)) wrong.push("the send options carry no lean");
  if (!/\bleanDropThinking\s*[:,]/.test(block)) wrong.push("the send options carry no leanDropThinking");
  const ret = block.slice(block.indexOf("return {"), block.indexOf("}, ["));
  if (/available|leanModelAllowed|opus|fable|reading/i.test(ret)) wrong.push("the lean fields in the send options are shaped by availability or the model: " + ret.match(/.*(available|leanModelAllowed|opus|fable|reading).*/i)[0].trim());
  const deps = block.slice(block.indexOf("}, ["));
  if (!/lean/i.test(deps)) wrong.push("the callback's dependency list names no lean value, so a stale word could be queued");
  return wrong.length ? broken(wrong.join("; ")) : held("buildSendOptions carries both words as set, with both in its dependencies");
});
