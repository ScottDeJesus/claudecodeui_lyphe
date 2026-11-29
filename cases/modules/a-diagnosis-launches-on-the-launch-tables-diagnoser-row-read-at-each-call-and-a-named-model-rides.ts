// protects: server/modules/cerberus/diagnosis/diagnosis-launch.ts, server/modules/agent-launch/agent-launch.service.ts, server/modules/agent-launch/index.ts, /home/lyphe/.claude/hooks/launch_table/table.py
// writes: none
//
// THE DIAGNOSER'S LAUNCH IS THE HOUSE'S ROW (cerberus--fix-pipeline, interface H). diagnosisLaunch() asks
// launch-table resolve diagnoser at each diagnosis: with no row it rides the row's shipped words, after the operator
// sets the row it rides his words at the very next call, and a model the route names (a proof on Haiku) rides alone
// with no effort. The table is a scratch file named by LAUNCH_TABLE_PATH, which the launch-table child inherits.

import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "/home/lyphe/.claude/claudecodeui_lyphe/cases/lib/case.mjs";
import { scratchDir } from "/home/lyphe/.claude/claudecodeui_lyphe/cases/lib/scratch.mjs";

const LAUNCH = "/home/lyphe/.claude/claudecodeui_lyphe/server/modules/cerberus/diagnosis/diagnosis-launch.ts";
const TABLE = `version = 1

[default]
model = "sonnet"

[default.effort]
opus = "medium"
fable = "high"
sonnet = "high"

[deepseek]
effort = "max"

[sorter]
model = "claude-haiku-5-5"
effort = "low"

[soul.argus]
model = "opus"
effort = "max"
`;
const ROW = '\n[diagnoser]\nmodel = "opus"\neffort = "medium"\n';

runCase(async (t: any) => {
  const dir = await scratchDir(t, "diagnosis-launch");
  const file = path.join(dir, "launch.toml");
  fs.writeFileSync(file, TABLE);
  const was = process.env.LAUNCH_TABLE_PATH;
  process.env.LAUNCH_TABLE_PATH = file;
  t.defer(() => {
    if (was === undefined) delete process.env.LAUNCH_TABLE_PATH;
    else process.env.LAUNCH_TABLE_PATH = was;
  });
  let diagnosisLaunch: (model?: string | null) => Promise<{ model: string; effort: string | null }>;
  try {
    ({ diagnosisLaunch } = await import(LAUNCH));
  } catch (error: any) {
    return cannotRun("diagnosis-launch.ts would not load — " + String(error?.message ?? error).split("\n")[0]);
  }
  const wrong: string[] = [];
  const same = (got: unknown, want: unknown) => JSON.stringify(got) === JSON.stringify(want);
  const ask = async (model?: string) => {
    try {
      return await diagnosisLaunch(model);
    } catch (error: any) {
      return { threw: String(error?.message ?? error).split("\n")[0] };
    }
  };

  const shipped = await ask();
  if (!same(shipped, { model: "sonnet", effort: "high" })) wrong.push("with no row it answered " + JSON.stringify(shipped) + ", not sonnet/high");
  fs.appendFileSync(file, ROW);
  const set = await ask();
  if (!same(set, { model: "opus", effort: "medium" })) wrong.push("after the row was written it answered " + JSON.stringify(set) + ", not opus/medium");
  const named = await ask("haiku");
  if (!same(named, { model: "haiku", effort: null })) wrong.push("asked for haiku it answered " + JSON.stringify(named) + ", not haiku with no effort");

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("no row rode sonnet/high; the row written rode opus/medium at the next call; a named haiku rode alone with no effort");
});
