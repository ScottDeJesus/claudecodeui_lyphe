// protects: server/modules/settings/custom-compaction-switch.ts, server/modules/settings/deepseek-flash-switch.ts
// writes: none
// The call-lines switch of compaction-call-lines (seam D): a flag file of its own beside Custom compaction's, its path the
// COMPACTION_CALL_LINES_FLAG_PATH override, written and read through the twin's flag helpers. A non-boolean is a 400 that
// moves nothing, and the Custom compaction file is never touched. Both overrides point at this case's scratch folder, so
// the operator's own files are only looked at, never written.
import { readFile, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const MODULE = path.join(ROOT, "server/modules/settings/custom-compaction-switch.ts");
const OPERATOR_FLAG = path.join(os.homedir(), ".claude", "state", "compaction_call_lines.flag");

async function word(file: string): Promise<string> {
  try { return (await readFile(file, "utf8")).trim(); } catch { return "(absent)"; }
}

async function fingerprint(file: string): Promise<string> {
  try { const s = await stat(file); return String(s.mtimeMs) + ":" + (await word(file)); } catch { return "(absent)"; }
}

runCase(async (t: any) => {
  const dir = await scratchDir(t, "call-lines-switch");
  const twin = path.join(dir, "custom_compaction.flag");
  const own = path.join(dir, "compaction_call_lines.flag");
  await writeFile(twin, "off\n");
  process.env.CUSTOM_COMPACTION_FLAG_PATH = twin;
  process.env.COMPACTION_CALL_LINES_FLAG_PATH = own;
  const operatorBefore = await fingerprint(OPERATOR_FLAG);
  let mod: any;
  try { mod = await import(pathToFileURL(MODULE).href); }
  catch (e: any) { return cannotRun("custom-compaction-switch.ts would not load: " + String(e?.message ?? e).split("\n")[0]); }
  if (typeof mod.readCallLinesSwitch !== "function" || typeof mod.setCallLinesState !== "function") {
    return broken("custom-compaction-switch.ts exports no readCallLinesSwitch and setCallLinesState");
  }
  const wrong: string[] = [];
  if ((await mod.readCallLinesSwitch()) !== false) wrong.push("with no file the switch did not read off");
  const on = await mod.setCallLinesState(true);
  const afterOn = await word(own);
  if (afterOn !== "on") wrong.push("setCallLinesState(true) left the scratch file holding " + JSON.stringify(afterOn) + ", not on");
  if (on?.callLines !== true) wrong.push("the state answered after true carries callLines " + JSON.stringify(on?.callLines));
  if (on?.enabled !== false) wrong.push("the state answered after true carries enabled " + JSON.stringify(on?.enabled) + " while the Custom compaction file says off");
  if (!on || !("linesEffort" in on) || !(on.linesEffort === null || typeof on.linesEffort === "string")) wrong.push("the state carries no linesEffort string or null (" + JSON.stringify(on?.linesEffort) + ")");
  if ((await mod.readCallLinesSwitch()) !== true) wrong.push("after true the switch did not read on");
  let refusal = "no refusal";
  try { await mod.setCallLinesState("true"); } catch (e: any) { refusal = String(e?.statusCode ?? e?.status ?? "no status"); }
  if (refusal !== "400") wrong.push("setCallLinesState(\"true\") answered " + refusal + ", not a 400");
  if ((await word(own)) !== "on") wrong.push("the refused non-boolean moved the file");
  const off = await mod.setCallLinesState(false);
  if ((await word(own)) !== "off" || off?.callLines !== false || (await mod.readCallLinesSwitch()) !== false) wrong.push("setCallLinesState(false) did not leave off in the file, the state and the read");
  if ((await word(twin)) !== "off") wrong.push("the Custom compaction file beside it was written");
  if ((await fingerprint(OPERATOR_FLAG)) !== operatorBefore) wrong.push("the operator's own compaction_call_lines.flag changed while both overrides pointed at scratch files");
  if (wrong.length) return broken(wrong.join("; "));
  return held("the scratch file read absent as off, then on, then off; a string was a 400 that moved nothing; the state carried callLines and linesEffort " + JSON.stringify(on.linesEffort) + "; the twin and the operator's file untouched");
});
