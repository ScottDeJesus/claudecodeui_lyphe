// protects: server/modules/cerberus/diagnosis/diagnosis-audit.ts, server/modules/cerberus/diagnosis/diagnosis-sizing.ts, server/modules/cerberus/diagnosis/diagnosis-deps.ts, server/modules/cerberus/diagnosis/diagnosis-tools.ts, server/shared/cerberus-fix-types.ts
// writes: none
//
// THE SIZE IS HIS, AND THE TOOL HOLDS IT TO WHAT CAN BE ACTED ON (cerberus--fix-pipeline, rulings 2 and 3). submit_diagnosis
// takes sizing: CerberusSizing | null and refuses, in words the agent can act on: an automation naming an id that is not one
// of this check's live catalog entries, a command with proposal null, a null sizing beside a non-empty evidence list, and an
// empty string anywhere. A sound sizing is kept whole: nothing after him re-sizes.
//
// The tool is built over the service's own deps (buildDiagnosisToolDeps), as a running diagnosis builds it; the evidence is a
// line a history_read of the scratch store returned, so the evidence gate passes; the diagnosis's signal is handed
// already aborted, so the summary audit (unsupportedClauses, a Haiku launch) returns null before it launches and the submission goes
// through unaudited, as the deps let it. Its zod shape is applied as the MCP server applies it, then its handler is called.
// No model, no node, scratch stores.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const msg = (error: unknown) => String((error as Error)?.message ?? error).split("\n")[0];
const NODE = "case-node";
const KEY = "svc/case";
const UNKNOWN = "case-no-such-entry";
const canon = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "case-sizing-tool-"));
  t.defer(() => fs.rmSync(dir, { recursive: true, force: true }));
  process.env.CERBERUS_DB_PATH = path.join(dir, "cerberus.db");
  process.env.CERBERUS_KEY_PATH = path.join(dir, "center.key");
  process.env.DATABASE_PATH = path.join(dir, "auth.db");
  let tools: any;
  let depsOf: any;
  let launchAccount: any;
  let db: any;
  let z: any;
  try {
    tools = await import(ROOT + "/server/modules/cerberus/diagnosis/diagnosis-tools.ts");
    depsOf = await import(ROOT + "/server/modules/cerberus/diagnosis/diagnosis-deps.ts");
    launchAccount = (await import(ROOT + "/server/modules/providers/index.ts")).launchAccountEnv;
    db = await import(ROOT + "/server/modules/database/index.ts");
    z = await import("zod").then((m: any) => m.z ?? m.default ?? m, () => createRequire(ROOT + "/package.json")("zod"));
    z = z.z ?? z;
  } catch (error) {
    return cannotRun("the diagnosis modules or zod would not load: " + msg(error));
  }
  const T = Date.now();
  try {
    const row = db.getCerberusConnection().prepare("INSERT INTO results (node, check_key, at, status, value, kind) VALUES (?, ?, ?, ?, ?, 'change')");
    row.run(NODE, KEY, T - 3600000, "ok", "token fresh, next refresh scheduled");
    row.run(NODE, KEY, T - 600000, "failing", "token refresh failed: 401 expired since 09:12");
  } catch (error) {
    return cannotRun("the scratch store would not take the check's results: " + msg(error));
  }
  const QUERY = { node: NODE, check: KEY, sinceMin: 120, limit: 50 };
  const depsFor = (kept: any[]) => {
    const real = depsOf.buildDiagnosisToolDeps({
      diagId: "case-diag", launchAccount, node: NODE, check: KEY, checkKey: KEY, key: KEY, linked: false, canRunFixes: true,
      steps: { say: () => {} }, isOver: () => false, signal: AbortSignal.abort(), told: { prompt: "" },
    });
    const submit = real.submit;
    return { ...real, submit: async (s: any) => { await submit(s); kept.push(s); } };
  };
  let line = "";
  try {
    const answer = String(await depsFor([]).historyRead(QUERY));
    line = answer.split("\n").map((l) => l.trim()).filter((l) => l.length >= 20).sort((a, b) => b.length - a.length)[0] ?? "";
    if (!line) return cannotRun("the scratch history_read returned no line to quote: " + JSON.stringify(answer.slice(0, 200)));
  } catch (error) {
    return cannotRun("history_read over the scratch store failed: " + msg(error));
  }
  const attempt = async (args: Record<string, unknown>) => {
    const kept: any[] = [];
    const deps = depsFor(kept);
    await deps.historyRead(QUERY);
    const def = tools.buildDiagnosisTools(deps).find((d: any) => d.name === "submit_diagnosis");
    if (!def) throw new Error("buildDiagnosisTools holds no submit_diagnosis");
    const shape = def.inputSchema;
    const schema = typeof shape?.safeParse === "function" ? shape : z.object(shape);
    const parsed = schema.safeParse(args);
    if (!parsed.success) return { refused: true, text: parsed.error.issues.map((i: any) => i.path.join(".") + ": " + i.message).join("; "), kept: kept[0] ?? null };
    try {
      const result = await def.handler(parsed.data, {});
      const text = (result?.content ?? []).map((c: any) => c.text).join(" ");
      return { refused: Boolean(result?.isError), text, kept: kept[0] ?? null };
    } catch (error) {
      return { refused: true, text: msg(error), kept: kept[0] ?? null };
    }
  };
  const base = { summary: "The connector's token refresh is refused, so the check is red.", evidence: [line], proposal: null };
  const proposal = { name: "Restart the connector", cmd: "systemctl restart connector", general: "systemctl restart connector" };
  const sound: Array<[string, Record<string, unknown>]> = [
    ["a change", { ...base, sizing: { size: "fixable", by: "change", why: "One builder can make it in a sitting.", rootCause: "The refresh job never runs after a reboot.", fix: "Start the refresh job with the service." } }],
    ["a feature", { ...base, sizing: { size: "feature", kind: "design", why: "It changes how tokens are meant to be kept.", title: "Keep tokens in one vault", words: "Build one token vault every service reads; a fix cannot give the services a shared source." } }],
    ["a command with its proposal", { ...base, proposal, sizing: { size: "fixable", by: "command", why: "One restart reloads the token." } }],
    ["no cause found", { summary: "No cause was found in the history of the check.", evidence: [], proposal: null, sizing: null }],
  ];
  const faulty: Array<[string, Record<string, unknown>, RegExp | null]> = [
    ["an automation naming an unknown id", { ...base, sizing: { size: "fixable", by: "automation", entry: UNKNOWN, why: "An automation cures it." } }, new RegExp(UNKNOWN)],
    ["a command with proposal null", { ...base, sizing: { size: "fixable", by: "command", why: "One restart reloads the token." } }, null],
    ["a null sizing beside evidence", { ...base, sizing: null }, null],
    ["an empty string in the sizing", { ...base, sizing: { size: "fixable", by: "change", why: "One builder makes it.", rootCause: "The refresh job never runs.", fix: "" } }, null],
    ["no sizing at all", { ...base }, null],
  ];
  const wrong: string[] = [];
  try {
    for (const [label, args] of sound) {
      const r = await attempt(args);
      if (r.refused || !r.kept) wrong.push(label + " was refused: " + r.text.slice(0, 220));
      else if (canon((r.kept as any).sizing) !== canon(args.sizing)) wrong.push(label + " was kept with sizing " + canon((r.kept as any).sizing) + ", not " + canon(args.sizing));
    }
    for (const [label, args, names] of faulty) {
      const r = await attempt(args);
      if (r.kept) wrong.push(label + " was kept");
      else if (!r.refused) wrong.push(label + " was not refused: " + r.text.slice(0, 160));
      else if (names && !names.test(r.text)) wrong.push(label + " was refused without naming it: " + r.text.slice(0, 200));
    }
  } catch (error) {
    return cannotRun("the submit tool could not be built over the service's deps: " + msg(error));
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the four sound diagnoses were kept with their sizing whole; the five faulty ones were refused in the tool's answer, the unknown automation by its id");
});
