// The Single session row is a row of the launch table (INV-5703): one home for the model and effort of Usage-saving mode's one session,
// and for the automatic pick's rule. A bare table carries the shipped row (opus, xhigh, [single.auto] 38 / fable / opus); `set single`
// writes [single] and keeps [single.auto]; a later save of another row keeps both; an unknown model is refused and moves nothing;
// single_effort answers the row's effort for the row's own model only; a hand-edited [single.auto] word out of its vocabulary is a
// problem sentence in `show`, never a crash. A scratch table (LAUNCH_TABLE_PATH): the operator's launch.toml is never written.
//
// protects: /home/lyphe/.claude/hooks/launch_table/single.py, /home/lyphe/.claude/hooks/launch_table/change.py, /home/lyphe/.claude/hooks/launch_table/write.py, /home/lyphe/.claude/hooks/launch_table/table.py, /home/lyphe/.claude/hooks/launch_table/census.py, /home/lyphe/.claude/charters/launch.toml
// writes: none

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { HOOKS } from "../lib/house_live.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const TABLE = [
  "version = 1", "", "[default]", 'model = "sonnet"', "", "[default.effort]", 'opus = "medium"', 'fable = "high"', 'sonnet = "high"', "",
  "[deepseek]", 'effort = "max"', "", "[tweak]", 'model = "opus"', "", "[soul.argus]", 'model = "opus"', 'effort = "max"', "",
].join("\n");

function run(file, dir, args) {
  const ran = spawnSync("python3", args, {
    cwd: dir, encoding: "utf8", timeout: 60000, maxBuffer: 64 * 1024 * 1024,
    env: Object.assign({}, process.env, { PYTHONPATH: HOOKS, LAUNCH_TABLE_PATH: file }),
  });
  let json = null;
  try { json = JSON.parse(String(ran.stdout || "").trim().split("\n").pop()); } catch (e) { /* judged by the caller */ }
  return { status: ran.status, json: json, out: String(ran.stdout || "").trim().split("\n").pop(), stderr: String(ran.stderr || "").trim().split("\n").pop() };
}
const cli = (file, dir, args) => run(file, dir, ["-m", "launch_table"].concat(args));
function body(text, section) {
  const lines = text.split("\n");
  const at = lines.indexOf("[" + section + "]");
  if (at === -1) return null;
  const out = {};
  for (const line of lines.slice(at + 1)) {
    if (line.startsWith("[")) break;
    const m = line.match(/^(\w+) = "?([^"]*)"?$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const rowOf = (shown) => (shown.json && Array.isArray(shown.json.rows) ? shown.json.rows.find((r) => r.name === "single") : undefined);

runCase(async (t) => {
  const dir = await scratchDir(t, "single-row");
  const file = path.join(dir, "launch.toml");
  fs.writeFileSync(file, TABLE);
  const wrong = [];
  const AUTO = { at: 38, large: "fable", small: "opus" };

  const bare = cli(file, dir, ["show"]);
  const bareRow = rowOf(bare);
  if (!bareRow) return broken("launch-table show on a table with no [single] lists no single row (exit " + bare.status + ")");
  if (bareRow.kind !== "single" || bareRow.model !== "opus" || bareRow.effort !== "xhigh" || !same(bareRow.auto, AUTO)) wrong.push("the bare single row was " + JSON.stringify({ kind: bareRow.kind, model: bareRow.model, effort: bareRow.effort, auto: bareRow.auto }) + ", not single/opus/xhigh with auto " + JSON.stringify(AUTO));
  if (!(bare.json.choices && Array.isArray(bare.json.choices.single_models) && bare.json.choices.single_models.indexOf("fable") !== -1)) wrong.push("show carries no choices.single_models naming fable");

  const s1 = cli(file, dir, ["set", "single", "--model", "fable", "--effort", "medium"]);
  if (s1.status !== 0 || (s1.json && s1.json.error)) return broken("set single --model fable --effort medium answered exit " + s1.status + ": " + (s1.out || s1.stderr).slice(0, 200));
  const afterSet = rowOf(s1);
  if (!afterSet || afterSet.model !== "fable" || afterSet.effort !== "medium" || !same(afterSet.auto, AUTO)) wrong.push("the census after the set read " + JSON.stringify(afterSet && { model: afterSet.model, effort: afterSet.effort, auto: afterSet.auto }) + ", not fable/medium with auto " + JSON.stringify(AUTO));
  let text = fs.readFileSync(file, "utf8");
  if (!same(body(text, "single"), { model: "fable", effort: "medium" })) wrong.push("[single] in the file is " + JSON.stringify(body(text, "single")));
  if (!same(body(text, "single.auto"), { at: "38", large: "fable", small: "opus" })) wrong.push("[single.auto] in the file is " + JSON.stringify(body(text, "single.auto")));

  const s2 = cli(file, dir, ["set", "tweak", "--model", "sonnet"]);
  text = fs.readFileSync(file, "utf8");
  if (s2.status !== 0) wrong.push("set tweak --model sonnet answered exit " + s2.status);
  if (!same(body(text, "single"), { model: "fable", effort: "medium" }) || !body(text, "single.auto")) wrong.push("a later save of the tweak row lost the single sections: " + JSON.stringify([body(text, "single"), body(text, "single.auto")]));
  if (!same(body(text, "soul.argus"), { model: "opus", effort: "max" })) wrong.push("[soul.argus] became " + JSON.stringify(body(text, "soul.argus")));

  const frozen = fs.readFileSync(file, "utf8");
  const bad = cli(file, dir, ["set", "single", "--model", "haiku"]);
  if (bad.status === 0 || fs.readFileSync(file, "utf8") !== frozen) wrong.push("set single --model haiku answered exit " + bad.status + " and " + (fs.readFileSync(file, "utf8") === frozen ? "kept" : "changed") + " the file, not a refusal that moves nothing");

  const eff = run(file, dir, ["-c", "from launch_table import single_effort as e; print(e('fable'), e('sonnet'), e('opus'))"]);
  if (eff.status !== 0 || eff.out !== "medium high medium") wrong.push("single_effort(fable, sonnet, opus) printed " + JSON.stringify(eff.out || eff.stderr) + ", not 'medium high medium' (the row's own effort for its model, the table's default for any other)");

  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace(/large = "[a-z]+"/, 'large = "haiku"'));
  const sour = cli(file, dir, ["show"]);
  const problems = sour.json && Array.isArray(sour.json.problems) ? sour.json.problems : null;
  if (sour.status !== 0 || !problems || problems.length === 0 || !problems.some((p) => /haiku|single/.test(String(p)))) wrong.push("a [single.auto] large = haiku showed exit " + sour.status + " and problems " + JSON.stringify(problems) + ", not a problem sentence naming it");

  if (wrong.length) return broken(wrong.join("; ").slice(0, 900));
  return held("the bare table showed single/opus/xhigh with auto 38/fable/opus; set single fable/medium wrote both sections; a tweak save kept them; haiku was refused with the file unchanged; single_effort read medium/high/medium; large = haiku was a problem sentence");
});