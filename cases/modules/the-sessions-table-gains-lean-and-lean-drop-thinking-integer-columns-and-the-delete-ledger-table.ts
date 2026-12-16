// protects: server/modules/database/migrations-lean-context.ts, server/modules/database/migrations.ts
// writes: none
// The Lean word's two columns and the delete ledger: a new database and a copy of the live one with them taken out both end
// with sessions.lean and sessions.lean_drop_thinking as INTEGER, NULL on every earlier row, and lean_store_deletes as
// (session_id TEXT PRIMARY KEY, deleted_at TEXT). The live database is only read (.backup); every database initialised is scratch.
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

const COLUMNS = ["lean", "lean_drop_thinking"];
const LIVE_DB = path.join(os.homedir(), ".cloudcli", "auth.db");
const HELPER = [
  'import path from "node:path";',
  'import { pathToFileURL } from "node:url";',
  'const index = await import(pathToFileURL(path.join(process.argv[2], "server/modules/database/index.ts")).href);',
  'await index.initializeDatabase();',
  'console.log("CASE-INIT-DONE");',
  'process.exit(0);',
].join("\n");

async function info(db: string, table: string): Promise<Map<string, { type: string; pk: boolean }>> {
  const r = await run("sqlite3", [db, "SELECT name, type, pk FROM pragma_table_info('" + table + "')"]);
  const map = new Map<string, { type: string; pk: boolean }>();
  for (const line of r.out.split("\n")) { const [name, type, pk] = line.trim().split("|"); if (name) map.set(name, { type: (type || "").toUpperCase(), pk: pk === "1" }); }
  return map;
}

runCase(async (t: any) => {
  const dir = await scratchDir(t, "lean-columns");
  const helper = path.join(dir, "init.ts");
  await writeFile(helper, HELPER);
  const wrong: string[] = [];

  const fresh = path.join(dir, "fresh.db");
  await writeFile(fresh, "");
  const a = await run(TSX, [helper, ROOT], { DATABASE_PATH: fresh });
  if (!a.out.includes("CASE-INIT-DONE")) return cannotRun("a new database would not initialise: " + tail(a));

  const earlier = path.join(dir, "earlier.db");
  const b = await run("sqlite3", [LIVE_DB, ".backup '" + earlier + "'"]);
  if (b.code !== 0) return cannotRun("the live database would not copy: " + tail(b));
  const had = await info(earlier, "sessions");
  if (had.size === 0) return cannotRun("the live database's copy holds no sessions table");
  for (const c of COLUMNS) {
    if (!had.has(c)) continue;
    const d = await run("sqlite3", [earlier, "ALTER TABLE sessions DROP COLUMN " + c]);
    if (d.code !== 0) return cannotRun("the copy would not drop " + c + ": " + tail(d));
  }
  await run("sqlite3", [earlier, "DROP TABLE IF EXISTS lean_store_deletes"]);
  const before = (await run("sqlite3", [earlier, "SELECT count(*) FROM sessions"])).out.trim();
  const m = await run(TSX, [helper, ROOT], { DATABASE_PATH: earlier });
  if (!m.out.includes("CASE-INIT-DONE")) return cannotRun("the copy of the earlier shape would not initialise: " + tail(m));

  for (const [label, db] of [["the new database", fresh], ["the migrated copy", earlier]]) {
    const cols = await info(db, "sessions");
    for (const c of COLUMNS) {
      if (!cols.has(c)) wrong.push(label + " has no sessions." + c);
      else if (cols.get(c)!.type !== "INTEGER") wrong.push(label + "'s sessions." + c + " is " + cols.get(c)!.type + ", not INTEGER");
    }
    const led = await info(db, "lean_store_deletes");
    if (led.size === 0) wrong.push(label + " has no lean_store_deletes table");
    else {
      if (led.get("session_id")?.type !== "TEXT" || !led.get("session_id")?.pk) wrong.push(label + "'s lean_store_deletes.session_id is not TEXT PRIMARY KEY");
      if (led.get("deleted_at")?.type !== "TEXT") wrong.push(label + "'s lean_store_deletes.deleted_at is not TEXT");
    }
  }
  const after = (await run("sqlite3", [earlier, "SELECT count(*), sum(lean IS NOT NULL OR lean_drop_thinking IS NOT NULL) FROM sessions"])).out.trim().split("|");
  if (after[0] !== before) wrong.push("the migrated copy held " + before + " sessions and holds " + after[0]);
  if (after[1] && after[1] !== "0") wrong.push("the migrated copy's earlier rows hold " + after[1] + " non-NULL Lean words (a backfill)");
  if (wrong.length) return broken(wrong.join("; "));
  return held("both databases hold lean and lean_drop_thinking as INTEGER and the ledger as TEXT keys; the migrated copy's " + before + " earlier rows are NULL in both");
});
