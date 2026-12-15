// protects: server/modules/providers/services/provider-models.service.ts, server/modules/database/repositories/sessions.db.ts
// writes: none
// The per-chat Lean flag (lean-context-mode, interface D): a send's leanContext is recorded on the chat's row through
// providerModelsService.setSessionLeanContext, beside the model and the effort; the launch reads the row's lean_context
// with === 1 (claude-runtime.provider.js, leanChatIdOf), and the session model answer the client reads carries leanContext
// as a boolean. Run in a child process on a new scratch database (DATABASE_PATH), so the operator's database is never opened.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const OWN_TSX = path.join(os.homedir(), ".claude", "scripts", "cloudcli-tsx");
const TSX = existsSync(OWN_TSX) ? OWN_TSX : "cloudcli-tsx";
const NO_ROW = "case-lean-flag-no-row";
const HELPER = [
  'import path from "node:path";',
  'import { pathToFileURL } from "node:url";',
  'const at = (file) => pathToFileURL(path.join(process.argv[2], file)).href;',
  'const database = await import(at("server/modules/database/index.ts"));',
  'await database.initializeDatabase();',
  'const { providerModelsService: svc } = await import(at("server/modules/providers/services/provider-models.service.ts"));',
  'const rows = database.sessionsDb;',
  'const id = "case-lean-flag-" + process.pid;',
  'rows.createAppSession(id, "claude", process.argv[3]);',
  'svc.setSessionModel("claude", id, "qwen-colab");',
  'const read = async () => ({ row: rows.getSessionById(id)?.lean_context ?? null, answer: (await svc.resolveSessionModel("claude", { sessionId: id })).leanContext ?? null });',
  'const out = { setter: typeof svc.setSessionLeanContext === "function", fresh: await read() };',
  'if (out.setter) {',
  '  svc.setSessionLeanContext("claude", id, true);',
  '  out.on = await read();',
  '  svc.setSessionLeanContext("claude", id, false);',
  '  out.off = await read();',
  `  out.missingAnswer = svc.setSessionLeanContext("claude", "${NO_ROW}", true) ?? null;`,
  `  out.missingRow = rows.getSessionById("${NO_ROW}") ?? null;`,
  '}',
  'console.log("CASE-RESULT " + JSON.stringify(out));',
  'process.exit(0);',
].join("\n");

type Ran = { code: number; out: string; err: string };
function run(cmd: string, args: string[], env: Record<string, string> = {}): Promise<Ran> {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd: ROOT, env: { ...process.env, ...env }, timeout: 150000, maxBuffer: 32 * 1024 * 1024 }, (error: any, stdout, stderr) => {
      resolve({ code: error ? (typeof error.code === "number" ? error.code : 1) : 0, out: String(stdout), err: String(stderr) });
    });
  });
}
const tail = (r: Ran) => (r.err || r.out).trim().split("\n").slice(-2).join(" | ").slice(0, 300);

runCase(async (t: any) => {
  const dir = await scratchDir(t, "lean-context-flag");
  const helper = path.join(dir, "flag.ts");
  await writeFile(helper, HELPER);
  const db = path.join(dir, "auth.db");
  await writeFile(db, "");
  const project = path.join(dir, "project");
  await mkdir(project);
  const r = await run(TSX, [helper, ROOT, project], { DATABASE_PATH: db });
  const line = r.out.split("\n").find((l) => l.startsWith("CASE-RESULT "));
  if (!line) return cannotRun("the scratch chat would not be made and read: " + tail(r));
  const got = JSON.parse(line.slice("CASE-RESULT ".length));
  const show = (v: unknown) => JSON.stringify(v ?? null);
  const wrong: string[] = [];
  if (got.fresh?.row !== 0) wrong.push(`a new chat's row reads lean_context ${show(got.fresh?.row)}, not 0`);
  if (got.fresh?.answer !== false) wrong.push(`a new chat's session model answer carries leanContext ${show(got.fresh?.answer)}, not false`);
  if (!got.setter) wrong.push("providerModelsService has no setSessionLeanContext: a send's leanContext is recorded nowhere");
  else {
    if (got.on?.row !== 1) wrong.push(`after true the row reads ${show(got.on?.row)}, not the number 1 the launch tests with === 1`);
    if (got.on?.answer !== true) wrong.push(`after true the session model answer carries leanContext ${show(got.on?.answer)}, not true`);
    if (got.off?.row !== 0) wrong.push(`after false the row reads ${show(got.off?.row)}, not 0`);
    if (got.off?.answer !== false) wrong.push(`after false the answer carries leanContext ${show(got.off?.answer)}, not false`);
    if (got.missingAnswer !== null) wrong.push(`an id with no row answered ${show(got.missingAnswer)}, not null`);
    if (got.missingRow !== null) wrong.push("recording the flag for an id with no row made a row");
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("a new qwen-colab chat read 0 and false; true wrote 1 and read back true, false wrote 0 and read back false; an id with no row answered null and made none");
});