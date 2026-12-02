// protects: server/modules/compaction/compaction-children.ts, server/modules/compaction/compaction-procedure.ts, server/modules/compaction/compaction-oneshot.ts
// writes: none
// The verb's two arguments (compaction-call-lines, seam D): summarizeVerbArgs adds --call-lines when the call-lines switch is
// on, and --calls-tokens <n> only beside it (the verb refuses it alone); with the switch off the argv is the earlier one.
// Step 5 of the procedure reads the switch at the compaction and sizes the block at a tenth of the window; the handover's
// one-shot passes neither.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DIR = path.join(ROOT, "server/modules/compaction");
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

runCase(async () => {
  let mod: any;
  try { mod = await import(pathToFileURL(path.join(DIR, "compaction-children.ts")).href); }
  catch (e: any) { return cannotRun("compaction-children.ts would not load: " + String(e?.message ?? e).split("\n")[0]); }
  if (typeof mod.summarizeVerbArgs !== "function") return broken("compaction-children.ts exports no summarizeVerbArgs, the one builder of the verb's argv");
  const base = { transcriptPath: "/tmp/case-transcript.jsonl", providerSessionId: "case-session", instructions: null };
  const head = ["--transcript", base.transcriptPath, "--session", base.providerSessionId];
  const asks: Array<[string, unknown, string[]]> = [
    ["neither argument", base, head],
    ["callLines false beside a callsTokens", { ...base, callLines: false, callsTokens: 5000 }, head],
    ["callLines true alone", { ...base, callLines: true }, [...head, "--call-lines"]],
    ["callLines true, callsTokens 20000 and instructions", { ...base, instructions: "keep the ids", callLines: true, callsTokens: 20000 }, [...head, "--instructions", "-", "--call-lines", "--calls-tokens", "20000"]],
  ];
  const wrong: string[] = [];
  for (const [label, input, want] of asks) {
    const got = mod.summarizeVerbArgs(input);
    if (!same(got, want)) wrong.push(label + ": argv " + JSON.stringify(got) + ", not " + JSON.stringify(want));
  }
  let procedure = "";
  let oneshot = "";
  try {
    procedure = await readFile(path.join(DIR, "compaction-procedure.ts"), "utf8");
    oneshot = await readFile(path.join(DIR, "compaction-oneshot.ts"), "utf8");
  } catch (e: any) { return cannotRun("the procedure or the one-shot is not on disk: " + String(e?.message ?? e).split("\n")[0]); }
  if (!/CALLS_WINDOW_FRACTION\s*=\s*0\.1\b/.test(procedure)) wrong.push("compaction-procedure.ts sets no CALLS_WINDOW_FRACTION of 0.1");
  if (!/Math\.floor\([^)]*CALLS_WINDOW_FRACTION\s*\)/.test(procedure)) wrong.push("compaction-procedure.ts does not floor the window times CALLS_WINDOW_FRACTION");
  if (!/await readCallLinesSwitch\(\)/.test(procedure)) wrong.push("compaction-procedure.ts does not read the call-lines switch at the compaction");
  if (/callLines|callsTokens|--call-lines/.test(oneshot)) wrong.push("compaction-oneshot.ts passes a call-lines argument");
  if (wrong.length) return broken(wrong.join("; "));
  return held("argv: today's with neither and with callLines false, --call-lines alone, then --call-lines --calls-tokens 20000; step 5 reads the switch and floors a tenth of the window; the one-shot passes neither");
});
