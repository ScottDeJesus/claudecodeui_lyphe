// A Lean chat open in the composer → the chat or model changes, or a turn ends → the hook asks api.leanContext.reading with provider, model and sessionId, and it holds no interval, no repeating timeout and no polling, so a quiet chat asks nothing.
//
// protects: src/modules/chat/hooks/useLeanContext.ts, src/shared/api.ts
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
  const api = rd("src/shared/api.ts");
  const wrong = [];
  const m = /leanContext\s*:\s*\{[\s\S]{0,600}?\}\s*,?/.exec(api);
  if (!m || !/reading/.test(m[0]) || !/api\/lean-context\/reading/.test(api)) wrong.push("api.ts has no leanContext.reading for /api/lean-context/reading");
  else if (!/provider/.test(m[0]) || !/model/.test(m[0]) || !/sessionId/.test(m[0])) wrong.push("api.leanContext.reading does not take provider, model and sessionId");
  if (hook === null) wrong.push("src/modules/chat/hooks/useLeanContext.ts does not exist yet");
  else {
    if (!/api\.leanContext\.reading\(/.test(hook)) wrong.push("the hook never calls api.leanContext.reading");
    if (/setInterval|setTimeout|refetchInterval|requestAnimationFrame|useInterval|usePolling/.test(hook)) wrong.push("the hook holds a timer: " + hook.match(/.*(setInterval|setTimeout|refetchInterval|requestAnimationFrame|useInterval|usePolling).*/)[0].trim());
    const effects = [...hook.matchAll(/useEffect\([\s\S]*?\},\s*\[([^\]]*)\]\)/g)].map((e) => e[1]);
    if (!effects.some((d) => /model/i.test(d))) wrong.push("no effect asks on a model change");
    if (!effects.some((d) => /session|chat/i.test(d))) wrong.push("no effect asks on a chat change");
    if (!/isLoading|isProcessing|turn|streaming|running|complete/i.test(effects.join(" "))) wrong.push("no effect is keyed on a turn ending");
  }
  return wrong.length ? broken(wrong.join("; ")) : held("asked on chat, model and turn end through the api, no timer");
});
