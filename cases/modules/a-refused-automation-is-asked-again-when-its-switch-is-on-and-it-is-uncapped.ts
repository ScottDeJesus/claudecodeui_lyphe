// protects: server/modules/cerberus/fix/fix-plan.ts, server/modules/cerberus/fix/fix-pipeline.service.ts, server/modules/cerberus/auto-run.ts
// writes: none
//
// A REFUSED AUTOMATION IS ASKED AGAIN (cerberus--fix-pipeline, interface I). Rule 5 of the design runs an automation "when
// the auto-run rule allows that entry now, else no act (offered)". The rule's answer moves with time: a limit's window
// passes, a run of the check ends, he switches "Run it on its own" on. One refusal must not latch the whole trouble as
// offered: an entry switched on and uncapped is asked again at the next plan, and runOnItsOwn decides. An entry switched
// off stays offered with no act. Pure module; nothing live, nothing written.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const msg = (error: unknown) => String((error as Error)?.message ?? error).split("\n")[0];
const PLAN = ROOT + "/server/modules/cerberus/fix/fix-plan.ts";
const WORDS = ROOT + "/server/modules/cerberus/fix/fix-words.ts";

const T0 = 1_800_000_000_000;
const HOUR = 3_600_000;
const NOW = T0 + 8 * HOUR;
const AUTOMATION = { size: "fixable", by: "automation", entry: "e1", why: "An automation for it exists." };

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "case-fix-autorun-"));
  t.defer(() => fs.rmSync(dir, { recursive: true, force: true }));
  process.env.CERBERUS_DB_PATH = path.join(dir, "cerberus.db");
  process.env.CERBERUS_KEY_PATH = path.join(dir, "center.key");
  process.env.DATABASE_PATH = path.join(dir, "auth.db");
  if (!fs.existsSync(PLAN)) return broken("fix-plan.ts is not on disk at " + PLAN);
  let plan: any;
  let words: any;
  try {
    plan = await import(PLAN);
    words = await import(WORDS);
  } catch (error) {
    return cannotRun("fix-plan.ts or fix-words.ts would not load: " + msg(error));
  }
  if (typeof plan.planFix !== "function" || typeof words.NOT_RUN_SAID !== "string") return broken("fix-plan.ts exports no planFix, or fix-words.ts no NOT_RUN_SAID");
  const facts = (entry: any) => ({
    check: { node: "case-node", key: "svc/x", label: "Case check" }, redSince: T0, pastHour: true,
    diagnoses: [{ id: "d", status: "done", by: "auto", startedAt: T0 + HOUR + 60_000, error: null, endedByRestart: false, sized: true, sizing: AUTOMATION, summary: "s", evidence: [] }],
    openTicket: null, endedTickets: [], card: null, cardBoard: null, openProposal: null,
    entries: [entry], runs: [],
    lastAct: { act: "run", at: T0 + HOUR + 120_000, said: words.NOT_RUN_SAID },
  });
  const off = plan.planFix(facts({ id: "e1", name: "Restart it", auto: false, capped: null }), NOW);
  if (off.act !== null || off.standing?.kind !== "offered") {
    return broken("an entry switched off, refused once, planned act " + JSON.stringify(off.act) + " standing " + off.standing?.kind + ": wanted no act, offered");
  }
  const on = plan.planFix(facts({ id: "e1", name: "Restart it", auto: true, capped: null }), NOW);
  if (on.act?.kind !== "run" || on.act?.entryId !== "e1") {
    return broken("an entry switched on and uncapped, refused once by the auto-run rule 7 hours ago, is never asked again: act " + JSON.stringify(on.act) + ", standing " + on.standing?.kind + " — why \"" + on.standing?.why + "\"");
  }
  return held("a refused automation switched on and uncapped is asked to run again (act run e1); one switched off stays offered with no act");
});
