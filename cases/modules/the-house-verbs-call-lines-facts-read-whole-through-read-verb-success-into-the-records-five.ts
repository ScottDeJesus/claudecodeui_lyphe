// protects: server/modules/compaction/compaction-facts.ts, /home/lyphe/.claude/hooks/plan_runner/summarize/liner.py, /home/lyphe/.claude/hooks/plan_runner/summarize/verb.py
// writes: none
// compaction-call-lines, phase 6 (the join): the facts the house verb's call-lines pass says (liner.write, then
// liner.carry, in the order verb._run runs them) are the facts CloudCLI reads off json.lines. The pass is run over an
// empty prefix, so no child is asked and nothing is spent and no lines.json is written; its facts are handed to
// readVerbSuccess and factsOf exactly as the verb hands them on.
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

const VERB = path.join(HOOKS, "plan_runner", "summarize", "verb.py");
const KEYS = ["calls", "written", "carried", "carried_tokens", "duration_ms"];
const PY = [
  "import contextlib, json, sys, types",
  "sys.path.insert(0, sys.argv[1])",
  "from plan_runner.summarize import liner",
  "handoff = types.SimpleNamespace(signum=None, on_child=lambda pid: None, done=lambda pid: None)",
  "with contextlib.redirect_stdout(sys.stderr):",
  "    found, facts = liner.write([], 'case-model', 'low', 'case-call-lines-facts', handoff)",
  "    liner.carry([], found, 20000, facts)",
  "print('CASE:' + json.dumps(facts))",
].join("\n");

runCase(async () => {
  const pass = python(PY);
  if (!pass.out) return cannotRun("the house's call-lines pass would not run: " + pass.why);
  const facts = pass.out;
  const wrong: string[] = [];
  for (const key of KEYS) {
    if (!Number.isInteger(facts[key]) || facts[key] < 0) wrong.push("the pass's facts hold no count " + key + " (" + JSON.stringify(facts[key]) + ")");
  }
  let mod: any;
  try { mod = await load("server/modules/compaction/compaction-facts.ts"); }
  catch (e: any) { return cannotRun("compaction-facts.ts would not load: " + String(e?.message ?? e).split("\n")[0]); }
  const success = mod.readVerbSuccess({ seed: ["the summary", "the handover"], model: "claude-haiku-4-5", served: ["claude-haiku-4-5"], effort: "low", chunks: 1, tokens_in: 1200, tokens_out: 300, lines: facts });
  if (!success) return broken("readVerbSuccess refused a success carrying the house's lines facts " + JSON.stringify(facts).slice(0, 300));
  const want = { calls: facts.calls, written: facts.written, carried: facts.carried, carriedTokens: facts.carried_tokens, ms: facts.duration_ms };
  if (!same(success.callLines, want)) wrong.push("readVerbSuccess read callLines " + JSON.stringify(success.callLines) + " off the house's facts, not " + JSON.stringify(want));
  const record = mod.factsOf(success, "manual", null);
  const five = [record.callLinesCalls, record.callLinesWritten, record.callLinesCarried, record.callLinesCarriedTokens, record.callLinesMs];
  const wantFive = [want.calls, want.written, want.carried, want.carriedTokens, want.ms];
  if (!same(five, wantFive)) wrong.push("factsOf carried " + JSON.stringify(five) + ", not " + JSON.stringify(wantFive));
  let verb = "";
  try { verb = await readFile(VERB, "utf8"); } catch (e: any) { return cannotRun("verb.py is not on disk: " + String(e?.message ?? e).split("\n")[0]); }
  if (!/["']lines["']/.test(verb)) wrong.push("verb.py names no lines key for its JSON");
  if (wrong.length) return broken(wrong.join("; "));
  return held("the house's facts " + JSON.stringify(Object.fromEntries(KEYS.map((k) => [k, facts[k]]))) + " read as callLines " + JSON.stringify(success.callLines) + " and the record's five " + JSON.stringify(five));
});
