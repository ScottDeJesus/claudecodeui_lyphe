// protects: server/modules/cerberus/red-watch.service.ts, server/modules/cerberus/fix/fix-pipeline.service.ts, server/modules/cerberus/MANUAL.md, server/modules/cerberus/INVARIANTS.md
// writes: none
//
// THE WATCH HANDS OVER, AND THE OLD FILING IS GONE (cerberus--fix-pipeline, interface I; "Healed means deleted"). The
// red watch's tick calls the fix pipeline's takeTick where tellTickets was, before the pages-halted return, so a red
// check is never left unfiled while the phone is halted; red-watch-tickets.ts is deleted with its call, and no file of
// the repo (outside the cases, which name what they guard against) nor any row governing the watch or the pipeline
// names it or tellTickets. Read only: the files, git grep and the docstore door.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DOCSTORE = path.join(os.homedir(), ".claude/scripts/docstore");
const OLD = /red-watch-tickets|tellTickets/;
const WATCH = ROOT + "/server/modules/cerberus/red-watch.service.ts";
const PIPE = ROOT + "/server/modules/cerberus/fix/fix-pipeline.service.ts";

runCase(async () => {
  const wrong = [];
  let watch;
  try { watch = fs.readFileSync(WATCH, "utf8"); } catch (error) { return cannotRun("red-watch.service.ts would not read: " + String(error?.message ?? error)); }
  if (!/import \{[^}]*\btakeTick\b[^}]*\} from '\.\/fix\/fix-pipeline\.service\.js'/.test(watch)) wrong.push("red-watch.service.ts does not import takeTick from ./fix/fix-pipeline.service.js");
  const tick = watch.slice(watch.indexOf("export function tickRedWatch"));
  const call = tick.search(/\btakeTick\(applied\)/);
  const halt = tick.indexOf("if (PAGES_HALTED)");
  if (call === -1) wrong.push("tickRedWatch does not call takeTick(applied)");
  else if (halt !== -1 && call > halt) wrong.push("tickRedWatch calls takeTick after the pages-halted return");
  if (/await\s+takeTick/.test(tick)) wrong.push("tickRedWatch awaits takeTick");
  if (!fs.existsSync(PIPE)) wrong.push("fix/fix-pipeline.service.ts is not on disk");
  if (fs.existsSync(ROOT + "/server/modules/cerberus/red-watch-tickets.ts")) wrong.push("red-watch-tickets.ts is still on disk");
  let hits = "";
  try {
    hits = execFileSync("git", ["grep", "-n", "-E", "red-watch-tickets|tellTickets", "--", ".", ":!cases"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    if (error?.status !== 1) return cannotRun("git grep would not run: " + String(error?.message ?? error).split("\n")[0]);
  }
  const lines = hits.split("\n").filter(Boolean);
  if (lines.length > 0) wrong.push(lines.length + " tracked line(s) still name it: " + lines.slice(0, 4).map((l) => l.slice(0, 90)).join(" | "));
  const tokens = new Set();
  for (const file of [WATCH, PIPE]) {
    try {
      const out = execFileSync(DOCSTORE, ["govern", file, "--touch", "write", "--limit", "80", "--text"], { encoding: "utf8", timeout: 60_000, stdio: ["ignore", "pipe", "pipe"] });
      for (const line of out.split("\n")) { const m = line.match(/^((?:MAN|INV)-\d+)\s/); if (m) tokens.add(m[1]); }
    } catch (error) {
      if (error?.code === "ENOENT") return cannotRun("the docstore door is not at " + DOCSTORE);
      return cannotRun("docstore govern would not answer: " + String(error?.message ?? error).split("\n")[0]);
    }
  }
  const rows = [];
  for (const token of tokens) {
    try {
      const body = execFileSync(DOCSTORE, ["get", token, "--text"], { encoding: "utf8", timeout: 30_000, stdio: ["ignore", "pipe", "pipe"] });
      if (OLD.test(body)) rows.push(token);
    } catch { /* a row retired between the two calls says nothing */ }
  }
  if (rows.length > 0) wrong.push("governing row(s) still name it: " + rows.join(", "));
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("tickRedWatch calls takeTick(applied) from fix/ before the pages-halted return, unawaited; red-watch-tickets.ts is gone; no tracked line and none of " + tokens.size + " governing rows names it or tellTickets");
});
