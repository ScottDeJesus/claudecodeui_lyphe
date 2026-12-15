// protects: server/modules/schedules/schedules-sync.service.ts, server/modules/schedules/schedules-reconcile.ts
// writes: none
//
// The sync hands reconcile() the stored rows (so a run the journal no longer holds can be kept from them), and the window it asks
// the journal for is stated as what it is: a bound that journald's retention can cut short (on this box about two days, not seven).
// Read from the source file; nothing is run, nothing written.

import { readFile } from "node:fs/promises";
import { runCase, held, broken } from "../lib/case.mjs";

const SYNC = "/home/lyphe/.claude/claudecodeui_lyphe/server/modules/schedules/schedules-sync.service.ts";
const PLACE = "schedules-sync.service.ts";

await runCase(async () => {
  const src = await readFile(SYNC, "utf8");
  const wrong = [];
  const listed = /const\s+(\w+)\s*=\s*cronJobsDb\.listJobs\(\)/.exec(src);
  if (!listed) wrong.push(PLACE + " reads no stored rows with cronJobsDb.listJobs()");
  else if (!new RegExp("reconcile\\(\\s*" + listed[1] + "\\s*,").test(src))
    wrong.push(PLACE + " does not hand the stored rows (" + listed[1] + ") to reconcile() as its first argument");
  const at = src.search(/const\s+JOURNAL_WINDOW\s*=/);
  if (at === -1) wrong.push(PLACE + " declares no JOURNAL_WINDOW");
  else {
    const before = src.slice(0, at);
    const open = before.lastIndexOf("/**");
    const close = before.lastIndexOf("*/");
    const doc = open !== -1 && close > open && before.slice(close + 2).trim() === "" ? before.slice(open, close) : "";
    if (!/retention|retain|rotat/i.test(doc))
      wrong.push(PLACE + " JOURNAL_WINDOW's doc comment does not say the journal's retention can cut the window short: " + JSON.stringify(doc.replace(/\s+/g, " ").trim()));
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("the sync hands reconcile() the stored rows and JOURNAL_WINDOW's comment names the journal's retention as its real limit");
});