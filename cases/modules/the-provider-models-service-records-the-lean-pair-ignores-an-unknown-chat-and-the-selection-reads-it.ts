// protects: server/modules/providers/services/provider-models.service.ts, server/modules/database/repositories/sessions.db.ts
// writes: none
// providerModelsService.setSessionLean(provider, id, lean, dropThinking) writes the pair to the chat's row and ignores an id with no row (as
// setSessionModel does); the recorded selection the client loads answers lean and leanDropThinking as null before any word and booleans after.
// When the service exports no door for the selection, the verdict says so and judges the writes alone.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const OWN_TSX = path.join(os.homedir(), ".claude", "scripts", "cloudcli-tsx");
const TSX = existsSync(OWN_TSX) ? OWN_TSX : "cloudcli-tsx";
type Ran = { code: number; out: string; err: string };
function run(cmd: string, args: string[], env: Record<string, string> = {}): Promise<Ran> {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd: ROOT, env: { ...process.env, ...env }, timeout: 150000, maxBuffer: 32 * 1024 * 1024 }, (error: any, stdout, stderr) => {
      resolve({ code: error ? (typeof error.code === "number" ? error.code : 1) : 0, out: String(stdout), err: String(stderr) });
    });
  });
}
const tail = (r: Ran) => (r.err || r.out).trim().split("\n").slice(-3).join(" | ").slice(0, 400);

const HELPER = "import path from \"node:path\";\nimport { pathToFileURL } from \"node:url\";\nconst U = (p: string) => pathToFileURL(path.join(process.argv[2], p)).href;\nconst index: any = await import(U(\"server/modules/database/index.ts\"));\nawait index.initializeDatabase();\nconst sessionsDb: any = index.sessionsDb;\nconst out: Record<string, unknown> = {};\nconst lw = (id: string) => { const r = sessionsDb.getSessionById(id); return r ? [r.lean ?? null, r.lean_drop_thinking ?? null] : \"no row\"; };\n\nawait import(U(\"server/modules/providers/index.ts\"));\nconst { providerModelsService: svc } = await import(U(\"server/modules/providers/services/provider-models.service.ts\")) as any;\nsessionsDb.createAppSession(\"sel1\", \"claude\", \"/tmp/lean-case-project\");\nout.fresh = lw(\"sel1\");\nout.hasSetter = typeof svc.setSessionLean === \"function\";\nconst selection = async () => {\n  const door = svc.readRecordedSessionSelection ?? svc.getSessionSelection ?? svc.readSessionSelection;\n  if (typeof door === \"function\") return await door(\"sel1\");\n  return \"no door\";\n};\nout.selFresh = await selection();\nif (out.hasSetter) {\n  svc.setSessionLean(\"claude\", \"sel1\", true, true);\n  out.afterOn = lw(\"sel1\");\n  out.selOn = await selection();\n  svc.setSessionLean(\"claude\", \"sel1\", false, false);\n  out.afterOff = lw(\"sel1\");\n  out.selOff = await selection();\n  try { svc.setSessionLean(\"claude\", \"no-such-chat\", true, true); out.unknownThrew = false; } catch (e: any) { out.unknownThrew = String(e?.message ?? e).slice(0, 120); }\n  out.stillNoRow = lw(\"no-such-chat\");\n}\nconsole.log(\"CASE-JSON \" + JSON.stringify(out));\nprocess.exit(0);\n";
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

runCase(async (t: any) => {
  const dir = await scratchDir(t, "lean-models");
  const helper = path.join(dir, "probe.ts");
  await writeFile(helper, HELPER);
  const db = path.join(dir, "models.db");
  await writeFile(db, "");
  const r = await run(TSX, [helper, ROOT], { DATABASE_PATH: db });
  const line = r.out.split("\n").find((l) => l.startsWith("CASE-JSON "));
  if (!line) return cannotRun("the probe did not finish: " + tail(r));
  const o = JSON.parse(line.slice(10));
  const wrong: string[] = [];
  const pairOf = (s: any) => (s && typeof s === "object" ? [s.lean ?? "absent", s.leanDropThinking ?? "absent"] : s);
  if (!o.hasSetter) wrong.push("providerModelsService has no setSessionLean");
  else {
    if (!same(o.afterOn, [1, 1])) wrong.push("setSessionLean(true,true) left the row " + JSON.stringify(o.afterOn));
    if (!same(o.afterOff, [0, 0])) wrong.push("setSessionLean(false,false) left the row " + JSON.stringify(o.afterOff));
    if (o.unknownThrew) wrong.push("an unknown chat threw: " + o.unknownThrew);
    if (o.stillNoRow !== "no row") wrong.push("an unknown chat gained a row: " + JSON.stringify(o.stillNoRow));
  }
  const sel = o.selFresh;
  let door = "";
  if (sel === "no door") door = " (the selection has no exported door on the service; its lean fields are the reviewer's to read in the code)";
  else if (o.hasSetter) {
    if (!same(pairOf(sel), [null, null])) wrong.push("the selection before any word reads lean/leanDropThinking " + JSON.stringify(pairOf(sel)) + ", not null/null");
    if (!same(pairOf(o.selOn), [true, true])) wrong.push("the selection after setSessionLean(true,true) reads " + JSON.stringify(pairOf(o.selOn)));
    if (!same(pairOf(o.selOff), [false, false])) wrong.push("the selection after setSessionLean(false,false) reads " + JSON.stringify(pairOf(o.selOff)));
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("the service wrote 1/1 then 0/0, ignored an unknown chat" + door);
});
