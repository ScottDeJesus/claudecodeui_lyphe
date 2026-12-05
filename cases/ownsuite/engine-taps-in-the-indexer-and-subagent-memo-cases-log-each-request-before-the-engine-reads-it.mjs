// protects: cases/modules/claude-indexer-names-sessions-from-one-engine-titles-read-per-sync-and-fails-without-the-engine.ts, cases/modules/a-chat-subagent-reload-sends-the-engine-only-the-files-whose-stat-moved-and-reused-records-still-age.ts, cases/modules/an-unreadable-subagent-path-is-asked-of-the-engine-again-and-the-end-window-is-memoised-under-its.ts
// writes: none
//
// Card b-153 c-2012 (a chat memo check failed for no real reason): GNU tee writes each chunk to the engine before it appends it to the
// log, so a request the engine answers at once (a missing path's {error}) can come back before its log line lands and the case reads the
// log one request late. Every engine tap in these three cases must log a request line BEFORE it passes it on: no tee, and each streaming
// tap a while-read loop whose append to the log comes before the statement that hands the line on. Reads the three case files' source.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FILES = [
  "cases/modules/claude-indexer-names-sessions-from-one-engine-titles-read-per-sync-and-fails-without-the-engine.ts",
  "cases/modules/a-chat-subagent-reload-sends-the-engine-only-the-files-whose-stat-moved-and-reused-records-still-age.ts",
  "cases/modules/an-unreadable-subagent-path-is-asked-of-the-engine-again-and-the-end-window-is-memoised-under-its.ts"
];

// A while-read loop as it stands in the TS/JS source (quotes may be escaped): its variable and body up to "done".
const LOOP = /while\s+IFS=\s*read\s+-r\s+(\w+)\s*;\s*do\s+([\s\S]*?)\s*;?\s*done\b/g;

function loopsLogFirst(src) {
  const loops = [...src.matchAll(LOOP)];
  const bad = [];
  for (const [, v, loopBody] of loops) {
    const stmts = loopBody.split(";").map((s) => s.trim()).filter(Boolean);
    const logAt = stmts.findIndex((s) => />>/.test(s));
    const passAt = stmts.findIndex((s) => !/>>?/.test(s) && /\b(printf|echo|cat)\b/.test(s) && s.includes("$" + v));
    if (logAt < 0 || passAt < 0 || passAt < logAt) bad.push("its while-read loop does not append the line to the log before passing it on (" + stmts.join("; ").slice(0, 120) + ")");
  }
  return { count: loops.length, bad };
}

runCase(async () => {
  const wrong = [];
  const seen = [];
  for (const rel of FILES) {
    const file = path.join(REPO, rel);
    if (!fs.existsSync(file)) return cannotRun("no file " + rel);
    const src = fs.readFileSync(file, "utf8");
    const code = src.split("\n").filter((l) => !/^\s*(\/\/|\*)/.test(l)).join("\n");
    const short = path.basename(rel).slice(0, 48);
    const tees = code.split("\n").filter((l) => /(^|[|"'\s])tee(\s|$)/.test(l));
    if (tees.length) wrong.push(short + ": an engine tap still runs tee, which hands the engine the line before the log holds it (" + tees[0].trim().slice(0, 100) + ")");
    const { count, bad } = loopsLogFirst(code);
    if (count === 0) wrong.push(short + ": no while-read tap that logs each request line before the engine reads it");
    for (const b of bad) wrong.push(short + ": " + b);
    seen.push(short + " " + count + " log-first loop(s)");
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("no tee in any engine tap; " + seen.join(", "));
});
