// protects: server/modules/websocket/services/chat-websocket.service.ts, server/modules/providers/services/provider-models.service.ts, server/modules/database/repositories/sessions.db.ts
// writes: none
// The send records the Lean word beside model, effort and permission mode: dispatchRun (reached here through runDetachedChatTurn, the door
// chat.send and chat.edit-send share) writes options.lean and options.leanDropThinking when lean is a boolean, and a send that carries none,
// or a non-boolean, leaves the row as it was. A stub runtime stands in for the CLI: no model is called, the database is scratch.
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

const HELPER = "import path from \"node:path\";\nimport { pathToFileURL } from \"node:url\";\nconst U = (p: string) => pathToFileURL(path.join(process.argv[2], p)).href;\nconst index: any = await import(U(\"server/modules/database/index.ts\"));\nawait index.initializeDatabase();\nconst sessionsDb: any = index.sessionsDb;\nconst out: Record<string, unknown> = {};\nconst lw = (id: string) => { const r = sessionsDb.getSessionById(id); return r ? [r.lean ?? null, r.lean_drop_thinking ?? null] : \"no row\"; };\n\nawait import(U(\"server/modules/providers/index.ts\"));\nconst ws: any = await import(U(\"server/modules/websocket/services/chat-websocket.service.ts\"));\nconst { providerModelsService } = await import(U(\"server/modules/providers/services/provider-models.service.ts\")) as any;\nsessionsDb.createAppSession(\"send1\", \"claude\", \"/tmp/lean-case-project\");\nconst calls: unknown[] = [];\nconst runtime: any = {\n  hasRuntime: () => true,\n  run: async (_p: string, _c: string, options: any) => { calls.push({ lean: options.lean, leanDropThinking: options.leanDropThinking }); },\n  abort: async () => false, activity: () => ({ state: \"not live\" }), steer: async () => \"not_running\",\n  resolveToolApproval: () => {}, getPendingApprovalsForSession: () => [],\n};\nconst deps: any = { runtime, models: providerModelsService };\nconst send = async (options: any) => { const r = await ws.runDetachedChatTurn({ sessionId: \"send1\", userId: null, content: \"hi\", options }, deps); return r.started && !r.error ? lw(\"send1\") : \"send failed: \" + JSON.stringify(r); };\nout.fresh = lw(\"send1\");\nout.onOff = await send({ model: \"claude-haiku-4-5\", lean: true, leanDropThinking: false });\nout.noWord = await send({ model: \"claude-haiku-4-5\" });\nout.nonBoolean = await send({ lean: \"yes\", leanDropThinking: \"no\" });\nout.offOn = await send({ lean: false, leanDropThinking: true });\nout.noWordAfterOff = await send({});\nout.runtimeSaw = calls.length;\nconsole.log(\"CASE-JSON \" + JSON.stringify(out));\nprocess.exit(0);\n";
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

runCase(async (t: any) => {
  const dir = await scratchDir(t, "lean-send");
  const helper = path.join(dir, "probe.ts");
  await writeFile(helper, HELPER);
  const db = path.join(dir, "send.db");
  await writeFile(db, "");
  const r = await run(TSX, [helper, ROOT], { DATABASE_PATH: db });
  const line = r.out.split("\n").find((l) => l.startsWith("CASE-JSON "));
  if (!line) return cannotRun("the probe did not finish: " + tail(r));
  const o = JSON.parse(line.slice(10));
  const wrong: string[] = [];
  const want: [string, unknown][] = [["fresh", [null, null]], ["onOff", [1, 0]], ["noWord", [1, 0]], ["nonBoolean", [1, 0]], ["offOn", [0, 1]], ["noWordAfterOff", [0, 1]]];
  const label: Record<string, string> = { fresh: "before any send", onOff: "after lean:true,leanDropThinking:false", noWord: "after a send with a model and no lean", nonBoolean: "after a send with lean:\"yes\"", offOn: "after lean:false,leanDropThinking:true", noWordAfterOff: "after a send with no options" };
  for (const [k, w] of want) if (!same(o[k], w)) wrong.push(label[k] + " the row reads " + JSON.stringify(o[k]) + ", not " + JSON.stringify(w));
  if (wrong.length) return broken(wrong.join("; "));
  return held("five sends over a stub runtime: the row read 1/0, then stayed 1/0 for a send with no lean and for a non-boolean one, then 0/1, then stayed 0/1");
});
