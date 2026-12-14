// protects: server/modules/accounts/usage-windows.ts, docs/MANUAL.md, src/modules/accounts/claude-accounts-fake.ts
// writes: none
// card-b-153-c-2604: commit fc0ab51b8 (2026-11-24) made the client's windowPastReset draw a window past its reset with its
// figure unknown (percent null, drawn "—"), because a row read 0% "this week" while the account was past 50%. The prose
// that restates the rule elsewhere kept the 11-03 wording (drawn at 0%), which invites the false-safe 0% back. This case
// reads each of those places and fails, naming each, while any still says a rolled / past-reset window draws as 0%.
// markRolled's comment must also say the figure is unknown and keep the clause that a weekly reset steps in whole weeks.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const read = (rel) => {
  try { return fs.readFileSync(path.join(REPO, rel), "utf8"); } catch (error) { return cannotRun(`${rel} would not read: ${error.message}`); }
};

runCase(async () => {
  const server = read("server/modules/accounts/usage-windows.ts");
  const manual = read("docs/MANUAL.md");
  const fake = read("src/modules/accounts/claude-accounts-fake.ts");

  const start = server.indexOf("`rolled` IS THE SERVER'S FACT");
  const end = server.indexOf("export function markRolled");
  if (start < 0 || end < start) return cannotRun("usage-windows.ts: markRolled's `rolled` IS THE SERVER'S FACT paragraph or its export line is gone");
  const comment = server.slice(start, end);

  const fails = [];
  if (/0 ?% used/.test(comment)) fails.push("usage-windows.ts markRolled: still says the client draws the window '0 % used'");
  if (/figure moves only when something uses/.test(comment)) fails.push("usage-windows.ts markRolled: still gives the 11-03 reason 'a figure moves only when something uses the account'");
  if (!/unknown/i.test(comment)) fails.push("usage-windows.ts markRolled: does not say the figure is unknown");
  if (!/whole weeks/.test(comment)) fails.push("usage-windows.ts markRolled: lost the clause that a weekly reset steps forward in whole weeks");
  if (/at 0% \(`windowPastReset`/.test(manual)) fails.push("MANUAL.md usage panel: 'at 0% (`windowPastReset`'");
  if (/carried to 0%/.test(manual)) fails.push("MANUAL.md account rows: 'a week past its reset carried to 0%'");
  if (/A carried week is a real `0`/.test(manual)) fails.push("MANUAL.md account rows: 'A carried week is a real `0`'");
  if (/past its reset as 0%/.test(manual)) fails.push("MANUAL.md fallback frames: 'a week past its reset as 0%'");
  if (/began at that reset \(0%\)/.test(fake)) fails.push("claude-accounts-fake.ts past-reset frame: 'began at that reset (0%)'");

  if (fails.length) return broken(`${fails.length} place(s) still draw a past-reset window at 0%: ${fails.join(" | ")}`);
  return held("markRolled's comment says the figure is unknown and keeps whole weeks; MANUAL.md's panel, account-rows and fallback lines and the fake's past-reset comment name no 0% for a window past its reset");
});