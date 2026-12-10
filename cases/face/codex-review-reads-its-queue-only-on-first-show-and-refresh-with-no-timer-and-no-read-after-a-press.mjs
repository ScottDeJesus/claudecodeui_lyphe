// protects: src/modules/proving-views/codex-review, src/modules/proving-views/hooks/useCodexQueue.ts, src/modules/proving-views/hooks/useCodexCurate.ts, src/modules/proving-views/utils/codexReviewModel.ts
// writes: none
// Starting from the Codex review's source (its folder, useCodexQueue, useCodexCurate, codexReviewModel) → it is read → the queue is asked in useCodexQueue alone through useLaneRead, nothing there holds a timer, poll, stream or focus listener, and the press path never reads the queue again or retries the lane.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const codeOf = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const read = (p) => { const f = path.join(ROOT, p); return fs.existsSync(f) ? codeOf(fs.readFileSync(f, "utf8")) : null; };

const VIEW = "src/modules/proving-views/codex-review";
const CLOCKS = /\bset(Interval|Timeout)\s*\(|new\s+EventSource\b|new\s+WebSocket\b|useServerFrame|refetchInterval|visibilitychange|addEventListener\(\s*['"]focus/;

runCase(async () => {
  const dir = path.join(ROOT, VIEW);
  const files = [...(fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.tsx?$/.test(f)).map((f) => VIEW + "/" + f) : []),
    "src/modules/proving-views/hooks/useCodexQueue.ts", "src/modules/proving-views/hooks/useCodexCurate.ts", "src/modules/proving-views/utils/codexReviewModel.ts"];
  const wrong = [];
  const askers = [];
  for (const f of files) {
    const code = read(f);
    if (code === null) { wrong.push(f + " is not on disk"); continue; }
    const clock = code.match(CLOCKS);
    if (clock) wrong.push(path.basename(f) + " holds " + clock[0]);
    if (/codexReview\.queue\s*\(/.test(code)) askers.push(path.basename(f));
  }
  if (askers.join() !== "useCodexQueue.ts") wrong.push("the queue is asked in [" + askers.join(", ") + "], want useCodexQueue.ts alone");
  const queue = read("src/modules/proving-views/hooks/useCodexQueue.ts") ?? "";
  if (!/useLaneRead\s*</.test(queue) && !/useLaneRead\s*\(/.test(queue)) wrong.push("useCodexQueue does not read through useLaneRead");
  for (const f of ["src/modules/proving-views/hooks/useCodexCurate.ts", "src/modules/proving-views/utils/codexReviewModel.ts"]) {
    const code = read(f) ?? "";
    if (/useCodexQueue|\.retry\s*\(|\brefresh\s*\(/.test(code)) wrong.push(path.basename(f) + " reads the queue again on a press");
  }
  if (wrong.length) return broken(wrong.slice(0, 5).join("; "));
  return held(files.length + " files: the queue asked once, in useCodexQueue through useLaneRead; no timer, poll, stream or focus read; no read after a press");
});
