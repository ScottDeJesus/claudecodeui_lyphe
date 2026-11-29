// protects: /home/lyphe/.claude/hooks/launch_table/table.py, /home/lyphe/.claude/hooks/launch_table/change.py, /home/lyphe/.claude/hooks/launch_table/write.py, /home/lyphe/.claude/hooks/launch_table/__main__.py, /home/lyphe/.claude/hooks/launch_table/roster.py
// writes: none
//
// CERBERUS'S DIAGNOSER IS A RUNNER ROW OF THE LAUNCH TABLE (cerberus--fix-pipeline, ruling 5). With no [diagnoser]
// section the row reads its shipped words, sonnet and high; one set writes both words and keeps every other section;
// the DeepSeek side is refused (it is a Claude launch), and so are a model of default (both words always stand) and an
// effort outside the vocabulary, each leaving the file byte for byte. CASE_HOOKS, when set, names an older copy of the
// hooks to run against (to show the case failing); unset, the live hooks.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { HOOKS } from "../lib/house_live.mjs";
import { scratchDir } from "../lib/scratch.mjs";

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

function cli(file, dir, ...args) {
  const ran = spawnSync("python3", ["-m", "launch_table", ...args], {
    cwd: dir, encoding: "utf8", timeout: 60000,
    env: { ...process.env, PYTHONPATH: process.env.CASE_HOOKS || HOOKS, LAUNCH_TABLE_PATH: file },
  });
  let json = null;
  try { json = JSON.parse(String(ran.stdout || "").trim().split("\n").pop()); } catch { /* judged by the caller */ }
  return { status: ran.status, json, stderr: String(ran.stderr || "").trim().split("\n").pop() };
}

function body(text, section) {
  const lines = text.split("\n");
  const at = lines.indexOf("[" + section + "]");
  if (at === -1) return null;
  const out = {};
  for (const line of lines.slice(at + 1)) {
    if (line.startsWith("[")) break;
    const m = line.match(/^(\w+) = "([^"]*)"$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

runCase(async (t) => {
  const dir = await scratchDir(t, "diagnoser-row");
  const file = path.join(dir, "launch.toml");
  fs.writeFileSync(file, TABLE);
  const wrong = [];
  const same = (got, want) => JSON.stringify(got) === JSON.stringify(want);
  const resolve = () => cli(file, dir, "resolve", "diagnoser", "--side", "claude");

  const shipped = resolve();
  if (shipped.status !== 0 || !same(shipped.json, { name: "diagnoser", side: "claude", model: "sonnet", effort: "high" })) {
    wrong.push("with no [diagnoser] row resolve answered exit " + shipped.status + " " + (JSON.stringify(shipped.json) || shipped.stderr) + ", not sonnet/high");
  }
  const set = cli(file, dir, "set", "diagnoser", "--model", "opus", "--effort", "medium");
  const text = fs.readFileSync(file, "utf8");
  if (set.status !== 0 || (set.json && set.json.error)) wrong.push("set diagnoser --model opus --effort medium answered exit " + set.status + " " + (JSON.stringify(set.json) || set.stderr));
  if (!same(body(text, "diagnoser"), { model: "opus", effort: "medium" })) wrong.push("[diagnoser] holds " + JSON.stringify(body(text, "diagnoser")) + ", not opus/medium");
  if (!same(body(text, "soul.argus"), { model: "opus", effort: "max" }) || !same(body(text, "sorter"), { model: "claude-haiku-5-5", effort: "low" })) {
    wrong.push("the save did not keep [soul.argus] and [sorter]");
  }
  const moved = resolve();
  if (moved.status !== 0 || !same(moved.json, { name: "diagnoser", side: "claude", model: "opus", effort: "medium" })) {
    wrong.push("after the set resolve answered " + (JSON.stringify(moved.json) || moved.stderr));
  }

  const before = fs.readFileSync(file, "utf8");
  const refusals = [
    ["the DeepSeek side", ["resolve", "diagnoser", "--side", "deepseek"]],
    ["--model default", ["set", "diagnoser", "--model", "default"]],
    ["an unknown effort", ["set", "diagnoser", "--effort", "turbo"]],
  ];
  for (const [label, args] of refusals) {
    const got = cli(file, dir, ...args);
    if (got.status === 0) wrong.push(label + " was not refused: " + JSON.stringify(got.json));
  }
  if (fs.readFileSync(file, "utf8") !== before) wrong.push("a refused ask changed the file");

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("no row resolved sonnet/high; one set wrote [diagnoser] opus/medium keeping the rest and resolved so; the DeepSeek side, default and a bad effort were refused, the file byte for byte");
});
