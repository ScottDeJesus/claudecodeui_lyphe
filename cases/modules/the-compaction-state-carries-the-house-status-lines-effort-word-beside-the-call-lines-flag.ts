// protects: server/modules/settings/custom-compaction-switch.ts, /home/lyphe/.claude/hooks/plan_runner/summarize/verb.py, /home/lyphe/.claude/hooks/launch_table/table.py
// writes: none
// compaction-call-lines, phase 6 (the join): the row's state carries the call-lines position from its own flag file and
// the lines' effort word from the house's summarize --status (INV-5703: CloudCLI parses no table). Both flags point at
// this case's scratch folder; the operator's own files are only looked at. summarize --status spends nothing.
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

import { scratchDir } from "../lib/scratch.mjs";

const SUMMARIZE = path.join(os.homedir(), ".claude", "scripts", "summarize");
const OPERATOR = ["compaction_call_lines.flag", "custom_compaction.flag"].map((name) => path.join(os.homedir(), ".claude", "state", name));

async function fingerprint(file: string): Promise<string> {
  try { const s = await stat(file); return s.size + ":" + s.mtimeMs; } catch { return "absent"; }
}

runCase(async (t: any) => {
  const dir = await scratchDir(t, "lines-effort-state");
  const twin = path.join(dir, "custom_compaction.flag");
  const own = path.join(dir, "compaction_call_lines.flag");
  await writeFile(twin, "off\n");
  process.env.CUSTOM_COMPACTION_FLAG_PATH = twin;
  process.env.COMPACTION_CALL_LINES_FLAG_PATH = own;
  const before = await Promise.all(OPERATOR.map(fingerprint));
  const asked = spawnSync(SUMMARIZE, ["--status"], { encoding: "utf8", timeout: 60000, cwd: os.homedir() });
  const line = String(asked.stdout ?? "").trim().split("\n").pop() ?? "";
  let status: any;
  try { status = JSON.parse(line); } catch { return cannotRun("summarize --status printed no JSON (exit " + asked.status + "): " + line.slice(0, 200)); }
  const want = status.lines_effort;
  if (typeof want !== "string" || !want) return broken("the house's summarize --status prints no lines_effort word: " + line.slice(0, 300));
  let mod: any;
  try { mod = await load("server/modules/settings/custom-compaction-switch.ts"); }
  catch (e: any) { return cannotRun("custom-compaction-switch.ts would not load: " + String(e?.message ?? e).split("\n")[0]); }
  if (typeof mod.setCallLinesState !== "function") return broken("custom-compaction-switch.ts exports no setCallLinesState");
  const wrong: string[] = [];
  const on = await mod.setCallLinesState(true);
  const off = await mod.setCallLinesState(false);
  for (const [label, state, position] of [["on", on, true], ["off", off, false]] as Array<[string, any, boolean]>) {
    if (state?.callLines !== position) wrong.push("after setCallLinesState(" + position + ") callLines reads " + JSON.stringify(state?.callLines));
    if (state?.linesEffort !== want) wrong.push("with the switch " + label + " linesEffort reads " + JSON.stringify(state?.linesEffort) + ", not the verb's " + JSON.stringify(want));
    if (state?.effort !== status.effort || state?.model !== status.model) wrong.push("with the switch " + label + " model/effort read " + state?.model + "/" + state?.effort + ", not the verb's " + status.model + "/" + status.effort);
    if (state?.enabled !== false) wrong.push("with the switch " + label + " Custom compaction reads " + JSON.stringify(state?.enabled) + " though its scratch file says off");
  }
  const after = await Promise.all(OPERATOR.map(fingerprint));
  if (!same(before, after)) wrong.push("an operator flag file changed: " + JSON.stringify(before) + " -> " + JSON.stringify(after));
  if (wrong.length) return broken(wrong.join("; "));
  return held("summarize --status says lines_effort " + want + " (" + status.model + " · " + status.effort + "); the state read callLines true then false, linesEffort " + want + " both times; the operator's files untouched");
});
