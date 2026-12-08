// protects: server/modules/dispatcher/dispatcher-plan.reader.ts, server/modules/dispatcher/dispatcher-state.transport.ts, server/shared/types.ts
// writes: none
//
// The plan reader teaches CloudCLI the dispatcher's crew fields (modular-pipelines--settings-row, phase 2): a phase's
// work, case, reviewers and crew_by are read as written, and a phase cut before types (no keys) or one carrying them as
// null and [] reads null, null, [] and null, so it draws exactly as it did. The plan is a live plan from
// dispatcher status --json whose first phase is copied three ways; planOf is the reader's exported door.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MODULE = path.join(REPO, "server/modules/dispatcher/dispatcher-plan.reader.ts");
const DISPATCHER = path.join(process.env.HOME ?? "", ".claude/scripts/dispatcher");
const CREW = ["work", "case", "reviewers", "crew_by"];
const firstLine = (e: unknown): string => String((e as Error)?.message ?? e).split("\n")[0];
const crewOf = (ph: any) => (ph == null ? null : Object.fromEntries(CREW.map((k) => [k, ph[k]])));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

runCase(async () => {
  let doc: any;
  try {
    doc = JSON.parse(execFileSync(DISPATCHER, ["status", "--json"], { encoding: "utf8", timeout: 90000, maxBuffer: 512 * 1024 * 1024 }));
  } catch (e) {
    return cannotRun("dispatcher status --json did not answer: " + firstLine(e));
  }
  const base = (doc?.plans ?? []).find((p: any) => Array.isArray(p?.phases) && p.phases.length > 0);
  if (base == null) return cannotRun("the dispatcher's document holds no plan with a phase");
  let mod: any;
  try { mod = await import(pathToFileURL(MODULE).href); }
  catch (e) { return cannotRun("dispatcher-plan.reader.ts would not load: " + firstLine(e)); }
  if (typeof mod.planOf !== "function") return cannotRun("dispatcher-plan.reader.ts exports no planOf");
  const bare = (key: string, at: number) => { const c: any = { ...base.phases[0], key, position: at }; for (const k of CREW) delete c[k]; return c; };
  const typed = { ...bare("athena-crew-typed", 1), work: "screen", case: "new-flow", reviewers: ["athena", "argus"], crew_by: "script" };
  const untyped = bare("athena-crew-untyped", 2);
  const nulls = { ...bare("athena-crew-nulls", 3), work: null, case: null, reviewers: [], crew_by: null };
  let read: any;
  try { read = mod.planOf({ ...base, phases: [typed, untyped, nulls] }); }
  catch (e) { return broken("a plan whose phases carry, lack and null the crew fields would not read: " + firstLine(e)); }
  const byKey = new Map<string, any>((read?.phases ?? []).map((p: any) => [p.key, p]));
  const wrong: string[] = [];
  const want = { work: "screen", case: "new-flow", reviewers: ["athena", "argus"], crew_by: "script" };
  const got = crewOf(byKey.get("athena-crew-typed"));
  if (!same(got, want)) wrong.push("a typed phase read " + JSON.stringify(got) + ", not " + JSON.stringify(want));
  const none = { work: null, case: null, reviewers: [], crew_by: null };
  for (const key of ["athena-crew-untyped", "athena-crew-nulls"]) {
    const g = crewOf(byKey.get(key));
    if (!same(g, none)) wrong.push(key + " read " + JSON.stringify(g) + ", not " + JSON.stringify(none));
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("a typed phase read screen/new-flow/[athena,argus]/script; an untyped and a nulled phase read null/null/[]/null");
});
