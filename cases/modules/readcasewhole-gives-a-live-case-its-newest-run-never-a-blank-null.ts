// readCaseWhole (server/shared/cases-door.ts) reads `cases show NAME --suite SUITE --json` into a CaseWhole, which is a
// CaseListed and so carries newest_run (test-suite-screen, seam B). The show body prints no newest_run key; its runs are
// printed newest first. A live active lyphecli case with a run must read with newest_run equal to the door's own newest
// check (runs[0]: at, trigger, word, saw), never a blank null that says "never checked"; a whole with no run reads null.
//
// protects: server/shared/cases-door.ts
// writes: none

import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const CASES = path.join(os.homedir(), ".claude", "scripts", "cases");
const MAX = 64 * 1024 * 1024;
const firstLine = (error: unknown): string => String((error as any)?.message ?? error).split("\n")[0].slice(0, 160);
const checkOf = (run: any): string => (run ? [run.at, run.trigger, run.word, run.saw ?? "null"].join(" | ").slice(0, 140) : "null");

runCase(async () => {
  let door: any;
  try {
    door = await import("../../server/shared/cases-door.ts");
  } catch (error) {
    return broken("server/shared/cases-door.ts would not load: " + firstLine(error));
  }
  if (typeof door.readCaseWhole !== "function") return broken("server/shared/cases-door.ts exports no readCaseWhole");
  const listed = JSON.parse(execFileSync(CASES, ["list", "--suite", "lyphecli", "--json"], { encoding: "utf8", maxBuffer: MAX, timeout: 120000 }));
  const pick = Array.isArray(listed) ? listed.find((row: any) => row.state === "active" && row.newest_run) : undefined;
  if (!pick) return broken("cases list --suite lyphecli --json answered no active case with a run");
  const document = "cases show " + pick.name + " --suite lyphecli --json";
  const body = JSON.parse(execFileSync(CASES, ["show", pick.name, "--suite", "lyphecli", "--json"], { encoding: "utf8", maxBuffer: MAX, timeout: 120000 }));
  if (!Array.isArray(body.runs) || body.runs.length === 0) return broken(document + " printed no runs for a case the list says has one");
  let whole: any;
  try {
    whole = door.readCaseWhole(body, document);
  } catch (error) {
    return broken("the live whole of " + pick.name + " was refused: " + firstLine(error));
  }
  const newest = checkOf(body.runs[0]);
  const got = checkOf(whole.newest_run);
  if (got !== newest) return broken("the whole of " + pick.name + " (" + body.runs.length + " runs) reads newest_run " + got + " where the door's newest check is " + newest);
  const empty = structuredClone(body);
  empty.runs = [];
  if ("newest_run" in empty) empty.newest_run = null;
  let none: any;
  try {
    none = door.readCaseWhole(empty, document);
  } catch (error) {
    return broken("a whole with no run was refused: " + firstLine(error));
  }
  if (none.newest_run !== null) return broken("a whole with no run reads newest_run " + checkOf(none.newest_run));
  return held("the whole of " + pick.name + " reads newest_run " + got + ", the door's newest check; a whole with no run reads null");
});
