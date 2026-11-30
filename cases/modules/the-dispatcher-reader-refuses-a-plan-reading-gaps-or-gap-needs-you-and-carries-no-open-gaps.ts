// protects: server/modules/dispatcher/dispatcher-plan.reader.ts, server/shared/types.ts, src/shared/types.ts
// writes: none
// gaps-finish-in-the-feature, phase 6: the dispatcher no longer says a plan finished with gaps, so CloudCLI's plan reader
// knows nine statuses and no tenth. A plan of today's own (live dispatcher status --json, read only) is read with each of
// the nine; gaps and gap-needs-you are now words outside the list, which the reader refuses; and an open_gaps list a stale
// document might still carry is not read through: the plan the reader hands on has no open_gaps key at all.

import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const BIN = path.join(os.homedir(), ".claude", "scripts", "dispatcher");
const NINE = ["idle", "parked", "queued", "scheduled", "paused", "stalled", "live", "hidden", "complete"];
const WITHDRAWN = ["gaps", "gap-needs-you"];
const firstLine = (error: unknown): string => String((error as Error)?.message ?? error).split("\n")[0];
const copy = (value: unknown): any => JSON.parse(JSON.stringify(value));

/** One read-only dispatcher verb whose stdout is JSON. */
function dispatcherJson(args: string[]): Promise<any> {
  return new Promise((resolve, reject) => {
    execFile(BIN, args, { cwd: os.homedir(), timeout: 60000, maxBuffer: 64 * 1024 * 1024 }, (error, stdout) => {
      if (error) return reject(error);
      try { resolve(JSON.parse(String(stdout))); } catch { reject(new Error("dispatcher " + args.join(" ") + " printed no JSON")); }
    });
  });
}

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const folder: string = await scratchDir(t, "reader-no-gaps");
  process.env.DATABASE_PATH = path.join(folder, "auth.db");
  let document: any;
  try { document = await dispatcherJson(["status", "--json"]); } catch (error) { return cannotRun("dispatcher status --json did not answer: " + firstLine(error)); }
  const plans: any[] = Array.isArray(document?.plans) ? document.plans : [];
  if (plans.length === 0) return cannotRun("today's status document holds no plan to read");
  const original = plans[0];
  const reader: any = await import("../../server/modules/dispatcher/dispatcher-plan.reader.ts");
  const wrong: string[] = [];
  for (const status of NINE) {
    try {
      const got = reader.planOf({ ...copy(original), status });
      if (got.status !== status) wrong.push(status + " read back as " + JSON.stringify(got.status));
    } catch (error) { wrong.push(status + " was refused: " + firstLine(error)); }
  }
  for (const status of WITHDRAWN) {
    let got: any = null;
    try { got = reader.planOf({ ...copy(original), status }); } catch { continue; }
    wrong.push(status + " was read (status " + JSON.stringify(got?.status) + ") where it is a word the dispatcher no longer says");
  }
  const stale = { ...copy(original), status: "complete", open_gaps: [{ task: "athena case task", title: "athena case finding", ticket: 1, priority: "high" }] };
  try {
    const got = reader.planOf(stale);
    if (Object.prototype.hasOwnProperty.call(got, "open_gaps")) wrong.push("a plan carrying open_gaps is handed on with open_gaps " + JSON.stringify(got.open_gaps).slice(0, 120));
  } catch (error) { wrong.push("a complete plan carrying a stray open_gaps was refused: " + firstLine(error)); }
  if (wrong.length > 0) return broken(wrong.slice(0, 3).join("; "));
  return held(original.name + " read with each of the nine statuses, gaps and gap-needs-you refused, and a stray open_gaps not carried through");
});
