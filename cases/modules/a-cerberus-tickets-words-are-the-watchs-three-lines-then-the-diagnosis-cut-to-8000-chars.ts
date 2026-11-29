// protects: server/modules/cerberus/fix/fix-words.ts, server/modules/cerberus/fix/fix-plan.ts, server/modules/cerberus/fix/fix-view.ts, server/modules/cerberus/fix/fix-pipeline.service.ts
// writes: none
//
// WHAT CERBERUS FILES SAYS WHAT ASCLEPIUS FOUND (cerberus--fix-pipeline, interface I; operator rulings 1 and 2,
// 2026-11-28). A ticket's words are the watch's three lines, then the diagnosis block with its root cause and fix and
// each piece of evidence, cut to the bug line's 8,000 characters so a long diagnosis is never refused and the red never
// left unfiled. A proposal's words open with what would be built. No word, standing or source file of the pipeline says
// the three words the operator banned. Pure module; nothing live, nothing written.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const msg = (error: unknown) => String((error as Error)?.message ?? error).split("\n")[0];
const scratch = (t: { defer: (cleanup: () => unknown) => void }, tag: string) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "case-" + tag + "-"));
  t.defer(() => fs.rmSync(dir, { recursive: true, force: true }));
  process.env.CERBERUS_DB_PATH = path.join(dir, "cerberus.db");
  process.env.CERBERUS_KEY_PATH = path.join(dir, "center.key");
  process.env.DATABASE_PATH = path.join(dir, "auth.db");
  return dir;
};

const WORDS = ROOT + "/server/modules/cerberus/fix/fix-words.ts";
const BANNED = /simple\s+code\s+fix/i;
const item = { node: "case-node", key: "svc/x", label: "Case check", status: "failing", minutes: 75, reason: "the poller has not answered", since: 1_800_000_000_000 };
const CHANGE = { size: "fixable", by: "change", why: "One builder fixes it.", rootCause: "The token is never refreshed.", fix: "Refresh it before expiry." };
const FEATURE = { size: "feature", kind: "design", why: "It changes how polling works.", title: "Rebuild the poller", words: "Build a poller that refreshes its own token." };
const diag = (evidence: string[]) => ({ id: "d", status: "done", by: "auto", startedAt: 1_800_000_000_000, error: null, endedByRestart: false, sized: true, sizing: CHANGE, summary: "The poller lost its token.", evidence });

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  scratch(t, "fix-words");
  if (!fs.existsSync(WORDS)) return broken("fix-words.ts is not on disk at " + WORDS);
  let w: any;
  try {
    w = await import(WORDS);
  } catch (error) {
    return cannotRun("fix-words.ts would not load: " + msg(error));
  }
  for (const name of ["ticketWords", "proposalWords", "ticketTitle"]) if (typeof w[name] !== "function") return broken("fix-words.ts exports no " + name);
  const wrong: string[] = [];
  const evidence = ["journal: 401 Unauthorized at 10:02", "status: token_remaining_hours 0"];
  const words = String(w.ticketWords(item, diag(evidence), CHANGE));
  const lines = words.split("\n");
  if (!lines[0]?.startsWith("Case check on case-node has been failing for ")) wrong.push("line 1 is " + JSON.stringify(lines[0]));
  if (lines[1] !== "Reason: the poller has not answered") wrong.push("line 2 is " + JSON.stringify(lines[1]));
  if (lines[2] !== "Check: case-node/svc/x") wrong.push("line 3 is " + JSON.stringify(lines[2]));
  const at = lines.findIndex((l) => /^Diagnosis \(Cerberus, read-only, .+\):$/.test(l));
  if (at < 3) wrong.push("no 'Diagnosis (Cerberus, read-only, <local time>):' line after the watch's three: " + JSON.stringify(lines.slice(0, 6)));
  else {
    const block = lines.slice(at + 1).filter((l) => l.trim() !== "");
    const want = ["The poller lost its token.", "Root cause: The token is never refreshed.", "Fix: Refresh it before expiry.", "Evidence:", "- journal: 401 Unauthorized at 10:02", "- status: token_remaining_hours 0"];
    if (JSON.stringify(block) !== JSON.stringify(want)) wrong.push("the diagnosis block reads " + JSON.stringify(block));
  }
  const long = String(w.ticketWords(item, diag(Array.from({ length: 400 }, (_v, i) => "line " + i + " " + "x".repeat(60))), CHANGE));
  if (long.length > 8000) wrong.push("a long diagnosis made words of " + long.length + " characters, past the bug line's 8,000");
  if (long.length < 7000 || !long.startsWith(lines.slice(0, 3).join("\n"))) wrong.push("the cut words lost their head or most of their body (" + long.length + " characters)");
  const proposal = String(w.proposalWords(item, diag(evidence), FEATURE));
  if (proposal.split("\n")[0] !== FEATURE.words) wrong.push("the proposal opens " + JSON.stringify(proposal.split("\n")[0]) + ", not with what would be built");
  if (!proposal.includes("Check: case-node/svc/x") || !/\nDiagnosis \(Cerberus, read-only, .+\):\n/.test(proposal)) wrong.push("the proposal lacks the check line or the diagnosis block");
  if (w.ticketTitle(item) !== "Case check on case-node is red") wrong.push("the title is " + JSON.stringify(w.ticketTitle(item)));
  const said: string[] = [words, proposal];
  for (const [name, fn] of Object.entries(w.STANDING ?? {})) {
    try { const s = (fn as any)(90, "x"); said.push(String(s?.words) + " " + String(s?.why)); } catch (error) { wrong.push("STANDING." + name + " threw " + msg(error)); }
  }
  if (said.some((text) => BANNED.test(text))) wrong.push("a word the pipeline writes says the banned three words");
  const dirs = ["/server/modules/cerberus/fix", "/server/modules/cerberus/diagnosis"];
  for (const dir of dirs) {
    for (const file of fs.readdirSync(ROOT + dir)) {
      if (BANNED.test(fs.readFileSync(ROOT + dir + "/" + file, "utf8"))) wrong.push(dir.slice(1) + "/" + file + " says the banned three words");
    }
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("ticket words: the watch's three lines, the diagnosis block with root cause, fix and evidence, cut to " + long.length + " of 8,000 for a long one; the proposal opens with what would be built; no word or source of fix/ or diagnosis/ says the banned words");
});
