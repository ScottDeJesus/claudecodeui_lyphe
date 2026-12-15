// protects: server/modules/database/migrations.ts
// writes: none
// sessions.lean_context (lean-context-mode, interface D): the per-chat Lean flag a Qwen chat's launch reads, added the way
// code_mode was, INTEGER NOT NULL DEFAULT 0 so every chat that existed before reads 0; the same migration deletes the
// plainMode preference rows Plain left behind, and no other row. Two scratch databases: a new one, and a copy of the live
// auth.db (read with .backup, never written) with lean_context dropped and a plainMode and a second preference planted,
// the shape a database had before this build.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const LIVE_DB = path.join(os.homedir(), ".cloudcli", "auth.db");
const OWN_TSX = path.join(os.homedir(), ".claude", "scripts", "cloudcli-tsx");
const TSX = existsSync(OWN_TSX) ? OWN_TSX : "cloudcli-tsx";
const WANT = "INTEGER|1|0";
const KEPT = "caseLeanKeepThisPreference";
const HELPER = [
  'import path from "node:path";',
  'import { pathToFileURL } from "node:url";',
  'const index = await import(pathToFileURL(path.join(process.argv[2], "server/modules/database/index.ts")).href);',
  'await index.initializeDatabase();',
  'console.log("CASE-INIT-DONE");',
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
const sql = async (db: string, query: string) => (await run("sqlite3", [db, query])).out.trim();

// type|notnull|default of sessions.lean_context, "" when the column is absent.
const leanColumn = (db: string) =>
  sql(db, "SELECT type || '|' || \"notnull\" || '|' || ifnull(dflt_value, 'NULL') FROM pragma_table_info('sessions') WHERE name = 'lean_context'");

// Plants a plainMode row and a row of another key in user_preferences, filling whatever columns the table requires.
async function plant(db: string): Promise<string | null> {
  const listing = await sql(db, "SELECT name || '|' || type || '|' || \"notnull\" || '|' || ifnull(dflt_value, '') || '|' || pk FROM pragma_table_info('user_preferences')");
  const cols = listing.split("\n").filter(Boolean).map((line) => {
    const [name, type, notnull, dflt, pk] = line.split("|");
    return { name, type: (type || "").toUpperCase(), required: notnull === "1" && dflt === "", pk: pk !== "0" };
  });
  if (!cols.some((c) => c.name === "preference_key")) return "the copy's user_preferences has no preference_key column";
  const user = (await sql(db, "SELECT id FROM users ORDER BY id LIMIT 1")) || "1";
  for (const key of ["plainMode", KEPT]) {
    const names: string[] = [];
    const values: string[] = [];
    for (const c of cols) {
      let value: string | null = null;
      if (c.name === "preference_key") value = `'${key}'`;
      else if (/user/i.test(c.name)) value = user;
      else if (c.pk && c.type.includes("INT")) value = null;
      else if (/value/i.test(c.name) || c.required) value = c.type.includes("INT") ? "1" : "'true'";
      if (value !== null) { names.push(`"${c.name}"`); values.push(value); }
    }
    const r = await run("sqlite3", [db, `INSERT OR REPLACE INTO user_preferences (${names.join(", ")}) VALUES (${values.join(", ")})`]);
    if (r.code !== 0) return `the copy would not take a ${key} preference row: ${tail(r)}`;
  }
  return null;
}

runCase(async (t: any) => {
  const dir = await scratchDir(t, "lean-context-column");
  const helper = path.join(dir, "init.ts");
  await writeFile(helper, HELPER);
  const wrong: string[] = [];

  const fresh = path.join(dir, "fresh.db");
  await writeFile(fresh, "");
  const a = await run(TSX, [helper, ROOT], { DATABASE_PATH: fresh });
  if (!a.out.includes("CASE-INIT-DONE")) return cannotRun("a new database would not initialise: " + tail(a));
  const freshColumn = await leanColumn(fresh);
  if (freshColumn !== WANT) wrong.push(`the new database's sessions.lean_context reads ${JSON.stringify(freshColumn || "(absent)")}, not type|notnull|default ${WANT}`);

  const earlier = path.join(dir, "earlier.db");
  const b = await run("sqlite3", [LIVE_DB, ".backup '" + earlier + "'"]);
  if (b.code !== 0) return cannotRun("the live database would not copy: " + tail(b));
  if (await leanColumn(earlier)) {
    const d = await run("sqlite3", [earlier, "ALTER TABLE sessions DROP COLUMN lean_context"]);
    if (d.code !== 0) return cannotRun("the copy would not drop lean_context: " + tail(d));
  }
  const planted = await plant(earlier);
  if (planted) return cannotRun(planted);
  const rows = await sql(earlier, "SELECT count(*) FROM sessions");
  const m = await run(TSX, [helper, ROOT], { DATABASE_PATH: earlier });
  if (!m.out.includes("CASE-INIT-DONE")) return cannotRun("the copy of the earlier shape would not initialise: " + tail(m));
  const migrated = await leanColumn(earlier);
  if (migrated !== WANT) wrong.push(`the migrated copy's sessions.lean_context reads ${JSON.stringify(migrated || "(absent)")}, not ${WANT}`);
  else {
    const lit = await sql(earlier, "SELECT count(*) FROM sessions WHERE lean_context IS NOT 0");
    if (lit !== "0") wrong.push(`${lit} of the copy's ${rows} earlier chats read a lean_context other than 0`);
  }
  const plain = await sql(earlier, "SELECT count(*) FROM user_preferences WHERE preference_key = 'plainMode'");
  if (plain !== "0") wrong.push(`the migrated copy still holds ${plain} plainMode preference row(s)`);
  const kept = await sql(earlier, `SELECT count(*) FROM user_preferences WHERE preference_key = '${KEPT}'`);
  if (kept !== "1") wrong.push(`the planted ${KEPT} row reads ${kept} after the migration, not 1: the delete took more than plainMode`);
  if (wrong.length) return broken(wrong.join("; "));
  return held(`both databases hold sessions.lean_context INTEGER NOT NULL DEFAULT 0; the copy's ${rows} earlier chats read 0, its plainMode row is gone and the other preference stayed`);
});