// protects: server/modules/database/repositories/sessions.db.ts, server/modules/database/repositories/lean-store-deletes.db.ts, server/modules/database/index.ts
// writes: none
// The row's Lean word and the delete ledger, over a scratch database through the repositories' own doors: setSessionLean records the
// pair, a fork copies it from its source row (NULL stays NULL), and the ledger's add, list and remove keep one entry per id.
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

const HELPER = "import path from \"node:path\";\nimport { pathToFileURL } from \"node:url\";\nconst U = (p: string) => pathToFileURL(path.join(process.argv[2], p)).href;\nconst index: any = await import(U(\"server/modules/database/index.ts\"));\nawait index.initializeDatabase();\nconst sessionsDb: any = index.sessionsDb;\nconst out: Record<string, unknown> = {};\nconst lw = (id: string) => { const r = sessionsDb.getSessionById(id); return r ? [r.lean ?? null, r.lean_drop_thinking ?? null] : \"no row\"; };\n\nsessionsDb.createAppSession(\"src\", \"claude\", \"/tmp/lean-case-project\");\nsessionsDb.createAppSession(\"src2\", \"claude\", \"/tmp/lean-case-project\");\nout.fresh = lw(\"src\");\nlet setter: any = sessionsDb.setSessionLean;\nout.hasSetter = typeof setter === \"function\";\nif (out.hasSetter) {\n  sessionsDb.setSessionLean(\"src\", true, false); out.afterOn = lw(\"src\");\n  sessionsDb.setSessionLean(\"src\", false, true); out.afterOff = lw(\"src\");\n  sessionsDb.setSessionLean(\"src\", true, true);\n  sessionsDb.createForkedSession({ sessionId: \"fork1\", provider: \"claude\", projectPath: \"/tmp/lean-case-project\", customName: null, providerSessionId: \"pfork1\", jsonlPath: \"/tmp/lean-case-project/fork1.jsonl\", forkedFromSessionId: \"src\", model: null, effort: null });\n  out.fork = lw(\"fork1\");\n  sessionsDb.createForkedSession({ sessionId: \"fork2\", provider: \"claude\", projectPath: \"/tmp/lean-case-project\", customName: null, providerSessionId: \"pfork2\", jsonlPath: \"/tmp/lean-case-project/fork2.jsonl\", forkedFromSessionId: \"src2\", model: null, effort: null });\n  out.forkOfNull = lw(\"fork2\");\n}\nconst mod: any = await import(U(\"server/modules/database/repositories/lean-store-deletes.db.ts\")).catch((e: any) => ({ __err: String(e?.message ?? e).slice(0, 200) }));\nout.ledgerErr = mod.__err ?? null;\nconst fns: Record<string, any> = {};\nfor (const [k, v] of Object.entries(mod)) {\n  if (typeof v === \"function\") fns[k] = v;\n  else if (v && typeof v === \"object\") for (const [k2, v2] of Object.entries(v as any)) if (typeof v2 === \"function\") fns[k2] = v2;\n}\nconst pick = (re: RegExp) => Object.keys(fns).find((k) => re.test(k));\nconst addK = pick(/^add/i), listK = pick(/^list/i), remK = pick(/^remove/i);\nout.verbs = [addK ?? null, listK ?? null, remK ?? null];\nconst ids = (rows: any) => (Array.isArray(rows) ? rows : []).map((x: any) => typeof x === \"string\" ? x : (x?.session_id ?? x?.sessionId)).sort();\nif (addK && listK && remK) {\n  fns[addK](\"gone-1\"); fns[addK](\"gone-1\"); fns[addK](\"gone-2\");\n  out.listed = ids(fns[listK]());\n  fns[remK](\"gone-1\");\n  out.afterRemove = ids(fns[listK]());\n  fns[remK](\"gone-2\");\n  out.afterAll = ids(fns[listK]());\n}\nconsole.log(\"CASE-JSON \" + JSON.stringify(out));\nprocess.exit(0);\n";
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

runCase(async (t: any) => {
  const dir = await scratchDir(t, "lean-repo");
  const helper = path.join(dir, "probe.ts");
  await writeFile(helper, HELPER);
  const db = path.join(dir, "repo.db");
  await writeFile(db, "");
  const r = await run(TSX, [helper, ROOT], { DATABASE_PATH: db });
  const line = r.out.split("\n").find((l) => l.startsWith("CASE-JSON "));
  if (!line) return cannotRun("the probe did not finish: " + tail(r));
  const o = JSON.parse(line.slice(10));
  const wrong: string[] = [];
  if (!same(o.fresh, [null, null])) wrong.push("a session with no word reads " + JSON.stringify(o.fresh) + ", not [null,null]");
  if (!o.hasSetter) wrong.push("sessionsDb has no setSessionLean");
  else {
    if (!same(o.afterOn, [1, 0])) wrong.push("setSessionLean(true,false) left " + JSON.stringify(o.afterOn));
    if (!same(o.afterOff, [0, 1])) wrong.push("setSessionLean(false,true) left " + JSON.stringify(o.afterOff));
    if (!same(o.fork, [1, 1])) wrong.push("a fork of a row holding 1/1 reads " + JSON.stringify(o.fork));
    if (!same(o.forkOfNull, [null, null])) wrong.push("a fork of a row with no word reads " + JSON.stringify(o.forkOfNull));
  }
  if (o.ledgerErr) wrong.push("the ledger module would not load: " + o.ledgerErr);
  else if (o.verbs.some((v: unknown) => !v)) wrong.push("the ledger lacks one of add, list, remove (found " + JSON.stringify(o.verbs) + ")");
  else {
    if (!same(o.listed, ["gone-1", "gone-2"])) wrong.push("after add gone-1 twice and gone-2 the list is " + JSON.stringify(o.listed));
    if (!same(o.afterRemove, ["gone-2"])) wrong.push("after remove gone-1 the list is " + JSON.stringify(o.afterRemove));
    if (!same(o.afterAll, [])) wrong.push("after remove gone-2 the list is " + JSON.stringify(o.afterAll));
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("setSessionLean wrote 1/0 then 0/1, a fork copied 1/1 and NULL/NULL, the ledger kept one entry per id through add, list and remove");
});
