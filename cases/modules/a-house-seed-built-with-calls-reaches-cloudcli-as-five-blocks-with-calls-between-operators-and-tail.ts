// protects: /home/lyphe/.claude/hooks/plan_runner/summarize/seed.py, /home/lyphe/.claude/hooks/plan_runner/summarize/words.py, server/modules/compaction/compaction-facts.ts
// writes: none
// compaction-call-lines, phase 6 (the join): the fifth block rides CloudCLI's seed path with no change to it (MAN-9217):
// the house builds the calls block between the operator block and the tail, CloudCLI keeps every block as it came and in
// order, and a seed built without calls is today's seed. Pure: nothing is spawned but python3, nothing is written.
import { spawnSync } from "node:child_process";
import { readFile, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const HOOKS = path.join(os.homedir(), ".claude", "hooks");
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Run one Python program with the house's hooks importable; its answer is its last stdout line opening CASE:. */
function python(code: string, ...args: string[]): { out: any; why: string } {
  const run = spawnSync("python3", ["-I", "-c", code, HOOKS, ...args], { encoding: "utf8", timeout: 60000, cwd: os.tmpdir() });
  const line = String(run.stdout ?? "").split("\n").reverse().find((l) => l.startsWith("CASE:"));
  if (run.status !== 0 || !line) return { out: null, why: "python3 exit " + run.status + ": " + String(run.stderr || run.error || "").trim().split("\n").pop() };
  return { out: JSON.parse(line.slice(5)), why: "" };
}

async function load(rel: string): Promise<any> {
  return import(pathToFileURL(path.join(ROOT, rel)).href);
}

const PY = [
  "import json, sys",
  "sys.path.insert(0, sys.argv[1])",
  "from plan_runner.summarize import seed, words",
  "blocks = seed.build('the case summary', '/tmp/case-old.jsonl', 'OPERATOR TEXT', 'TAIL TEXT', 'CALLS TEXT')",
  "plain = seed.build('the case summary', '/tmp/case-old.jsonl', 'OPERATOR TEXT', 'TAIL TEXT')",
  "back = seed.read(blocks)",
  "print('CASE:' + json.dumps({'blocks': blocks, 'plain': plain, 'calls': getattr(back, 'calls', None), 'heads': {'operators': words.OPERATORS, 'calls': words.CALLS, 'tail': words.TAIL}}))",
].join("\n");

runCase(async () => {
  const built = python(PY);
  if (!built.out) return cannotRun("the house's seed would not build: " + built.why);
  const got = built.out;
  let mod: any;
  try { mod = await load("server/modules/compaction/compaction-facts.ts"); }
  catch (e: any) { return cannotRun("compaction-facts.ts would not load: " + String(e?.message ?? e).split("\n")[0]); }
  const wrong: string[] = [];
  const blocks: string[] = got.blocks;
  if (!String(got.heads.calls).startsWith("The tool calls made before this point")) wrong.push("words.CALLS does not open as shipped: " + String(got.heads.calls).slice(0, 80));
  if (blocks.length !== 5) wrong.push("seed.build with calls made " + blocks.length + " blocks, not 5");
  const order: Array<[number, string]> = [[1, "operators"], [2, "calls"], [3, "tail"]];
  for (const [index, head] of order) {
    if (!String(blocks[index] ?? "").startsWith(got.heads[head])) wrong.push("block " + index + " does not open with the " + head + " head: " + String(blocks[index] ?? "").slice(0, 80));
  }
  if (got.calls !== "CALLS TEXT") wrong.push("seed.read found the calls as " + JSON.stringify(got.calls) + ", not word for word");
  const success = mod.readVerbSuccess({ seed: blocks, model: "claude-haiku-4-5", served: ["claude-haiku-4-5"], effort: "low", chunks: 1, tokens_in: 1200, tokens_out: 300 });
  if (!success) wrong.push("readVerbSuccess refused the house's five-block seed");
  else if (!same(success.seed, blocks)) wrong.push("readVerbSuccess did not keep the five blocks as they came and in order");
  const without = blocks.filter((_, index) => index !== 2);
  if (!same(got.plain, without)) wrong.push("a seed built without calls is not the same blocks with the calls block left out");
  if (wrong.length) return broken(wrong.join("; "));
  return held("seed.build made summary, operators, calls, tail, handover; readVerbSuccess kept all five in order; seed.read found the calls word for word; without calls the seed is the other four");
});
