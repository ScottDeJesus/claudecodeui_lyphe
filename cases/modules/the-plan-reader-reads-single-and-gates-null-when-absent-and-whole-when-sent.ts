// protects: server/modules/dispatcher/dispatcher-plan.reader.ts, server/shared/types.ts, src/shared/types.ts
// writes: none
// The single session's plan keys (`single`, `gates`, report_gates on the house side) are read tolerantly like `posture`: a document
// that does not carry them (today's, or an older build's) reads null for both, an explicit null reads null, a pair that is sent is
// carried whole, and a `single` that is not an object is refused by name. The plans are today's own, from the live
// dispatcher status --json (read only), with the keys taken out or put in, so the case holds whichever side lands first.

import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const BIN = path.join(os.homedir(), ".claude", "scripts", "dispatcher");
const firstLine = (error: unknown): string => String((error as Error)?.message ?? error).split("\n")[0];
const canon = (value: unknown): unknown =>
  Array.isArray(value) ? value.map(canon)
    : value !== null && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map((k) => [k, canon((value as any)[k])]))
      : value;

const SINGLE = { files: 7, pick: { by: "auto", model: "fable", effort: "xhigh", files: 7, at: 38 } };
const gate = (name: string, state: string, launch: string | null) => ({ gate: name, state, launch_id: launch, sent_back: false, runtime_s: 12, cost_usd: 0, paid_vendor: null, tokens: 300, tokens_in: 100, tokens_out: 50, tokens_cache_read: 150 });
const GATES = [gate("scenarios", "done", "dispatch-a-1"), gate("build", "live", "dispatch-b-2"), gate("review", "next", null), gate("docs", "next", null)];

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const folder: string = await scratchDir(t, "plan-single-gates");
  process.env.DATABASE_PATH = path.join(folder, "auth.db");
  let document: any;
  try {
    document = await new Promise((resolve, reject) => execFile(BIN, ["status", "--json"], { cwd: os.homedir(), timeout: 60000, maxBuffer: 64 * 1024 * 1024 }, (error, stdout) => {
      if (error) return reject(error);
      try { resolve(JSON.parse(String(stdout))); } catch { reject(new Error("dispatcher status --json printed no JSON")); }
    }));
  } catch (error) { return cannotRun("dispatcher status --json did not answer: " + firstLine(error)); }
  const plans: any[] = Array.isArray(document?.plans) ? document.plans : [];
  if (plans.length === 0) return cannotRun("today's status document holds no plan to read");
  const reader: any = await import("../../server/modules/dispatcher/dispatcher-plan.reader.ts");
  const wrong: string[] = [];
  const clone = (plan: any) => JSON.parse(JSON.stringify(plan));
  const read = (plan: any, label: string): any => { try { return reader.planOf(plan); } catch (error) { wrong.push(label + " refused: " + firstLine(error)); return null; } };

  for (const original of plans.slice(0, 8)) {
    const bare = clone(original); delete bare.single; delete bare.gates;
    const a = read(bare, original.name + " without the keys");
    if (a && (a.single !== null || a.gates !== null)) wrong.push(original.name + " without the keys reads single " + JSON.stringify(a.single) + " gates " + JSON.stringify(a.gates));
    const nulled = clone(original); nulled.single = null; nulled.gates = null;
    const b = read(nulled, original.name + " with null keys");
    if (b && (b.single !== null || b.gates !== null)) wrong.push(original.name + " with null keys reads single " + JSON.stringify(b.single));
    if (wrong.length >= 3) break;
  }
  const sent = clone(plans[0]); sent.single = clone(SINGLE); sent.gates = clone(GATES);
  const c = read(sent, plans[0].name + " with the pair");
  if (c) {
    if (JSON.stringify(canon(c.single)) !== JSON.stringify(canon(SINGLE))) wrong.push("single sent " + JSON.stringify(SINGLE) + " reads " + JSON.stringify(c.single));
    if (JSON.stringify(canon(c.gates)) !== JSON.stringify(canon(GATES))) wrong.push("gates sent whole read " + JSON.stringify(c.gates));
  }
  const before = clone(plans[0]); before.single = { files: 3, pick: null }; before.gates = null;
  const d = read(before, "a single before launch (pick null)");
  if (d && JSON.stringify(canon(d.single)) !== JSON.stringify({ files: 3, pick: null })) wrong.push("a pick still null reads " + JSON.stringify(d.single));
  const bad = clone(plans[0]); bad.single = "oops";
  let refused = "";
  try { reader.planOf(bad); } catch (error) { refused = firstLine(error); }
  if (refused === "") wrong.push("a single that is a string was read, not refused");
  else if (!/single/.test(refused)) wrong.push("a single that is a string was refused without naming it: " + refused);
  if (wrong.length > 0) return broken(wrong.slice(0, 3).join("; "));
  return held("today's plans read single and gates null whether the keys are absent or null, a sent pair reads back whole (also a pick still null), and a string single is refused naming single");
});
