// protects: server/modules/compaction/compaction-children.ts, /home/lyphe/.claude/hooks/plan_runner/summarize/__main__.py
// writes: none
// compaction-call-lines, phase 6 (the join): the argv words CloudCLI sends (summarizeVerbArgs, the one builder the
// procedure's step 5 calls) are the words the house verb's parser takes. Every argv the switch and the window can make is
// parsed by summarize/__main__.parse itself, imported, never run: nothing is summarized and nothing is spent.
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
  "import contextlib, importlib, json, sys",
  "sys.path.insert(0, sys.argv[1])",
  "with contextlib.redirect_stdout(sys.stderr):",
  "    verb_main = importlib.import_module('plan_runner.summarize.__main__')",
  "answers = []",
  "for argv in json.loads(sys.argv[2]):",
  "    try:",
  "        with contextlib.redirect_stdout(sys.stderr):",
  "            got = verb_main.parse(argv)",
  "        answers.append({'call_lines': bool(got.call_lines), 'calls_tokens': got.calls_tokens, 'transcript': got.transcript, 'session': got.session, 'instructions': got.instructions})",
  "    except SystemExit as exc:",
  "        answers.append({'refused': exc.code})",
  "print('CASE:' + json.dumps(answers))",
].join("\n");
const WINDOW = 200000;
const FRACTION = 0.1;

runCase(async () => {
  let mod: any;
  try { mod = await load("server/modules/compaction/compaction-children.ts"); }
  catch (e: any) { return cannotRun("compaction-children.ts would not load: " + String(e?.message ?? e).split("\n")[0]); }
  if (typeof mod.summarizeVerbArgs !== "function") return broken("compaction-children.ts exports no summarizeVerbArgs");
  const base = { transcriptPath: "/tmp/case-old-transcript.jsonl", providerSessionId: "case-old-session", instructions: null as string | null };
  const asks: Array<{ label: string; input: any; want: any }> = [
    { label: "switch on, window known", input: { ...base, callLines: true, callsTokens: Math.floor(WINDOW * FRACTION) }, want: { call_lines: true, calls_tokens: 20000, instructions: null } },
    { label: "switch on, window unknown", input: { ...base, callLines: true }, want: { call_lines: true, calls_tokens: null, instructions: null } },
    { label: "switch on with instructions", input: { ...base, instructions: "keep the ids", callLines: true, callsTokens: 100000 }, want: { call_lines: true, calls_tokens: 100000, instructions: "-" } },
    { label: "switch off beside a window", input: { ...base, callLines: false, callsTokens: 5000 }, want: { call_lines: false, calls_tokens: null, instructions: null } },
    { label: "neither argument", input: base, want: { call_lines: false, calls_tokens: null, instructions: null } },
  ];
  const argvs: string[][] = asks.map((ask) => mod.summarizeVerbArgs(ask.input));
  const control = ["--transcript", base.transcriptPath, "--session", base.providerSessionId, "--calls-tokens", "5000"];
  const parsed = python(PY, JSON.stringify([...argvs, control]));
  if (!parsed.out) return cannotRun("the house verb's parser would not run: " + parsed.why);
  const wrong: string[] = [];
  asks.forEach((ask, index) => {
    const got = parsed.out[index];
    if (!got || "refused" in got) { wrong.push(ask.label + ": the verb refused " + JSON.stringify(argvs[index])); return; }
    const want = { ...ask.want, transcript: base.transcriptPath, session: base.providerSessionId };
    const seen = { call_lines: got.call_lines, calls_tokens: got.calls_tokens, instructions: got.instructions, transcript: got.transcript, session: got.session };
    if (!same(seen, want)) wrong.push(ask.label + ": " + JSON.stringify(argvs[index]) + " parsed as " + JSON.stringify(seen) + ", not " + JSON.stringify(want));
  });
  const last = parsed.out[asks.length];
  if (!last || !("refused" in last)) wrong.push("the verb's parser took --calls-tokens without --call-lines, so the control no longer proves the parser is the real one");
  if (wrong.length) return broken(wrong.join("; "));
  return held("five argvs of summarizeVerbArgs parsed by summarize/__main__.parse with none refused; --calls-tokens 20000 for a 200000 window only beside --call-lines; --calls-tokens alone refused");
});
