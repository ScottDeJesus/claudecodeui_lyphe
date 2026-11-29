// protects: server/modules/cerberus/fix/fix-plan.ts, server/modules/cerberus/fix/fix-words.ts, server/modules/cerberus/auto-diagnosis-plan.ts
// writes: none
//
// THE FIX PLAN TAKES THE FIRST RULE THAT HOLDS (cerberus--fix-pipeline, interface I). planFix is pure: facts in, an act
// (or none) and a standing out. (1) an open ticket or proposal holds the problem; (2) under its hour Cerberus only watches;
// (3) a cure that did not turn it green, with no diagnosis since: the first re-diagnoses, the second is not worked;
// (4) no sized diagnosis since the red began or since that cure: one running waits, the auto-diagnosis's own failure
// count stops it with the newest failure's sentence, else diagnose; (5) the size decides. A diagnosis older than the red,
// or older than the last cure, is not this trouble's reading. Pure module; nothing live, nothing written.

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

const PLAN = ROOT + "/server/modules/cerberus/fix/fix-plan.ts";
const AUTO = ROOT + "/server/modules/cerberus/auto-diagnosis-plan.ts";

const T0 = 1_800_000_000_000;
const HOUR = 3_600_000;
const NOW = T0 + 2 * HOUR;
const CERB = { id: "b-cerb", name: "Cerberus", autonomy: true, isCerberus: true };
const OTHER = { id: "b-sc", name: "shadow-connector", autonomy: false, isCerberus: false };
const CHANGE = { size: "fixable", by: "change", why: "One builder fixes it.", rootCause: "The token is never refreshed.", fix: "Refresh it before expiry." };
const FEATURE = { size: "feature", kind: "too-big", why: "It is a rebuild.", title: "Rebuild the poller", words: "Build a new poller." };
const COMMAND = { size: "fixable", by: "command", why: "A restart cures it." };
const YOU = { size: "fixable", by: "you", why: "Only he holds the key.", what: "Renew the certificate by hand." };
const AUTOMATION = { size: "fixable", by: "automation", entry: "e1", why: "An automation for it exists." };
const base = (o: any = {}) => ({ check: { node: "case-node", key: "svc/x", label: "Case check" }, redSince: T0, pastHour: true, diagnoses: [], openTicket: null, endedTickets: [], card: null, cardBoard: null, openProposal: null, entries: [{ id: "e1", name: "Renew", auto: true, capped: null }], runs: [], lastAct: null, ...o });
const diag = (o: any = {}) => ({ id: "d", status: "done", by: "auto", startedAt: T0 + HOUR + 60_000, error: null, endedByRestart: false, sized: true, sizing: null, summary: "s", evidence: ["e"], ...o });
const ticket = (o: any = {}) => ({ id: 7, state: "open", word: null, endedAt: null, boardId: "b-cerb", cardId: "c-1", ...o });
const card = (state: string, hold: string | null = null) => ({ board: "b-cerb", card: "c-1", title: "t", state, flow: "diagnosed", hold });

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  scratch(t, "fix-plan");
  if (!fs.existsSync(PLAN)) return broken("fix-plan.ts is not on disk at " + PLAN);
  let plan: any;
  let auto: any;
  try {
    plan = await import(PLAN);
    auto = await import(AUTO);
  } catch (error) {
    return cannotRun("fix-plan.ts or auto-diagnosis-plan.ts would not load: " + msg(error));
  }
  if (typeof plan.planFix !== "function") return broken("fix-plan.ts exports no planFix");
  const N = Number(auto.AUTO_DIAGNOSIS_FAILURES_PER_TROUBLE);
  if (!Number.isInteger(N) || N < 1) return cannotRun("auto-diagnosis-plan.ts exports no AUTO_DIAGNOSIS_FAILURES_PER_TROUBLE");
  const failed = (n: number) => Array.from({ length: n }, (_v, i) => diag({ id: "f" + i, status: "failed", sized: false, error: i === 0 ? "newest failure words" : "older failure words", startedAt: T0 + HOUR + 600_000 - i * 1000 }));
  const fixedAt = T0 + HOUR + 600_000;
  const rows: [string, any, string | null, string, ((s: any, a: any) => string | null)?][] = [
    ["red under its hour, nothing held", base({ pastHour: false }), null, "watching"],
    ["past its hour, never diagnosed", base(), "diagnose", "diagnosing"],
    ["an open ticket walking on Cerberus's board, never diagnosed", base({ openTicket: ticket(), card: card("walking"), cardBoard: CERB }), null, "fixing"],
    ["an open ticket walking, before its hour", base({ pastHour: false, openTicket: ticket(), card: card("walking"), cardBoard: CERB }), null, "fixing"],
    ["an open ticket whose walk asks him", base({ openTicket: ticket(), card: card("asking"), cardBoard: CERB }), null, "asking"],
    ["an open ticket queued behind a hold", base({ openTicket: ticket(), card: card("queued", "fixes: 1 of 1 walking"), cardBoard: CERB }), null, "queued", (s) => (s.why === "fixes: 1 of 1 walking" ? null : "why is " + JSON.stringify(s.why) + ", not the card's hold")],
    ["an open ticket handed back on another board", base({ openTicket: ticket({ boardId: "b-sc", word: "handed back: no case suite" }), card: { ...card("handed-back"), board: "b-sc" }, cardBoard: OTHER }), null, "not_worked", (s) => (s.can === "restart" && String(s.why).includes("handed back: no case suite") ? null : "can " + s.can + ", why " + JSON.stringify(s.why) + " (wanted restart and the ticket's own last word)")],
    ["an open proposal", base({ openProposal: { id: 3, title: "Rebuild the poller" } }), null, "suggested"],
    ["a diagnosis running since the red began", base({ diagnoses: [diag({ status: "running", sized: false })] }), null, "diagnosing"],
    [N + " auto-diagnosis failures", base({ diagnoses: failed(N) }), null, "not_worked", (s) => (s.why === "newest failure words" && s.can === "restart" ? null : "why " + JSON.stringify(s.why) + ", can " + s.can + " (wanted the newest failure's sentence and restart)")],
    ...(N > 1 ? [[(N - 1) + " auto-diagnosis failures", base({ diagnoses: failed(N - 1) }), "diagnose", "diagnosing"] as any] : []),
    ["sized a change", base({ diagnoses: [diag({ sizing: CHANGE })] }), "file", "queued"],
    ["sized a feature", base({ diagnoses: [diag({ sizing: FEATURE })] }), "propose", "suggested"],
    ["sized a command", base({ diagnoses: [diag({ sizing: COMMAND })] }), null, "offered"],
    ["sized his own hand", base({ diagnoses: [diag({ sizing: YOU })] }), null, "offered", (s) => (s.why === YOU.what ? null : "why " + JSON.stringify(s.why) + ", not what he does")],
    ["no cause found", base({ diagnoses: [diag({ sizing: null })] }), null, "not_worked"],
    ["sized an automation of the check", base({ diagnoses: [diag({ sizing: AUTOMATION })] }), "run", "fixing", (_s, a) => (a?.entryId === "e1" ? null : "the run names entry " + JSON.stringify(a?.entryId))],
    ["a size read before the red began", base({ diagnoses: [diag({ sizing: CHANGE, startedAt: T0 - 1000 })] }), "diagnose", "diagnosing"],
    ["a size read before a ticket that ended fixed", base({ diagnoses: [diag({ sizing: CHANGE, startedAt: T0 + HOUR })], endedTickets: [ticket({ state: "fixed", endedAt: fixedAt })] }), "diagnose", "diagnosing"],
    ["one cure, then read again and sized a change", base({ diagnoses: [diag({ sizing: CHANGE, startedAt: fixedAt + 100_000 }), diag({ id: "old", sizing: CHANGE, startedAt: T0 + HOUR })], endedTickets: [ticket({ state: "fixed", endedAt: fixedAt })] }), "file", "queued"],
    ["two cures that did not turn it green", base({ diagnoses: [diag({ sizing: CHANGE, startedAt: fixedAt + 100_000 })], endedTickets: [ticket({ state: "fixed", endedAt: fixedAt })], runs: [{ entry: "e1", requestedAt: fixedAt + 200_000, endedAt: fixedAt + 300_000 }] }), null, "not_worked", (s) => (s.can === "restart" ? null : "can " + s.can)],
    ["a cure ended before the red began", base({ diagnoses: [diag({ sizing: CHANGE })], endedTickets: [ticket({ state: "fixed", endedAt: T0 - 1000 })] }), "file", "queued"],
  ];
  const KINDS = new Set(["watching", "diagnosing", "queued", "fixing", "asking", "offered", "suggested", "not_worked", "fixed"]);
  const wrong: string[] = [];
  for (const [label, facts, act, kind, extra] of rows) {
    const before = JSON.stringify(facts);
    let out: any;
    try {
      out = plan.planFix(facts, NOW);
    } catch (error) {
      wrong.push(label + ": planFix threw " + msg(error));
      continue;
    }
    const got = out?.act === null ? null : out?.act?.kind;
    if (got !== act) wrong.push(label + ": act " + JSON.stringify(out?.act) + ", wanted " + (act ?? "none"));
    if (out?.standing?.kind !== kind) wrong.push(label + ": standing " + JSON.stringify(out?.standing?.kind) + ", wanted " + kind);
    if (!KINDS.has(out?.standing?.kind) || typeof out?.standing?.words !== "string" || out.standing.words.trim() === "") wrong.push(label + ": the standing is not a CerberusFixStanding: " + JSON.stringify(out?.standing));
    const more = extra ? extra(out?.standing ?? {}, out?.act) : null;
    if (more) wrong.push(label + ": " + more);
    if (JSON.stringify(facts) !== before) wrong.push(label + ": planFix changed the facts it was handed");
    if (JSON.stringify(plan.planFix(facts, NOW)) !== JSON.stringify(out)) wrong.push(label + ": a second call answered differently");
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held(rows.length + " troubles planned by the first rule that holds: held before the hour, watching, a re-read after one cure and not worked after two, waiting on a running read, stopped at " + N + " auto failures with the newest sentence, then run/offer/file/propose/no cause by the size");
});
