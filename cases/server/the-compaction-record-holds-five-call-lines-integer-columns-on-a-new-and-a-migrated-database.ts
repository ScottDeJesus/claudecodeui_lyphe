// protects: server/modules/database/migrations.ts, server/modules/database/schema.ts, __CARRIERS__
// writes: none
// The record's five call-lines columns (compaction-call-lines, seam D): a new database and one of the earlier shape (a
// copy of the live one with the five taken out) both end with call_lines_calls, call_lines_written, call_lines_carried,
// call_lines_carried_tokens and call_lines_ms as INTEGER on superseded_provider_sessions, NULL on every earlier row;
// schema.ts names them, and every file that carries summarizer_chunks carries all five. The live database is only read
// (.backup); every database this case initialises is in its scratch folder.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const COLUMNS = ["call_lines_calls", "call_lines_written", "call_lines_carried", "call_lines_carried_tokens", "call_lines_ms"];
const CAMEL = ["callLinesCalls", "callLinesWritten", "callLinesCarried", "callLinesCarriedTokens", "callLinesMs"];
const CARRIERS = ["server/modules/database/repositories/session-compactions.db.ts","server/modules/providers/list/claude/claude-compacted-history.ts","server/modules/compaction/compaction-frames.ts"];
const LIVE_DB = path.join(os.homedir(), ".cloudcli", "auth.db");
const OWN_TSX = path.join(os.homedir(), ".claude", "scripts", "cloudcli-tsx");
const TSX = existsSync(OWN_TSX) ? OWN_TSX : "cloudcli-tsx";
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

async function columns(db: string): Promise<Map<string, string>> {
  const r = await run("sqlite3", [db, "SELECT name, type FROM pragma_table_info('superseded_provider_sessions')"]);
  const map = new Map<string, string>();
  for (const line of r.out.split("\n")) { const [name, type] = line.trim().split("|"); if (name) map.set(name, (type || "").toUpperCase()); }
  return map;
}

runCase(async (t: any) => {
  const dir = await scratchDir(t, "call-lines-columns");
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
  const had = await columns(earlier);
  if (had.size === 0) return cannotRun("the live database's copy holds no superseded_provider_sessions table");
  for (const c of COLUMNS) {
    if (!had.has(c)) continue;
    const d = await run("sqlite3", [earlier, "ALTER TABLE superseded_provider_sessions DROP COLUMN " + c]);
    if (d.code !== 0) return cannotRun("the copy would not drop " + c + ": " + tail(d));
  }
  const m = await run(TSX, [helper, ROOT], { DATABASE_PATH: earlier });
  if (!m.out.includes("CASE-INIT-DONE")) return cannotRun("the copy of the earlier shape would not initialise: " + tail(m));

  for (const [label, db] of [["the new database", fresh], ["the migrated copy", earlier]]) {
    const cols = await columns(db);
    for (const c of COLUMNS) {
      if (!cols.has(c)) wrong.push(label + " has no " + c);
      else if (cols.get(c) !== "INTEGER") wrong.push(label + "'s " + c + " is " + cols.get(c) + ", not INTEGER");
    }
  }
  let rows = "?";
  if (!wrong.some((w) => w.startsWith("the migrated copy"))) {
    const n = await run("sqlite3", [earlier, "SELECT count(*), sum(" + COLUMNS.map((c) => c + " IS NOT NULL").join(" OR ") + ") FROM superseded_provider_sessions"]);
    const [count, filled] = n.out.trim().split("|");
    rows = count;
    if (filled !== "" && filled !== "0") wrong.push("the migrated copy's earlier rows hold " + filled + " non-NULL call-lines values");
  }

  const schema = await readFile(path.join(ROOT, "server/modules/database/schema.ts"), "utf8").catch(() => "");
  for (const c of COLUMNS) if (!schema.includes(c)) wrong.push("schema.ts does not name " + c);
  for (const file of CARRIERS) {
    const text = await readFile(path.join(ROOT, file), "utf8").catch(() => null);
    if (text === null) { wrong.push(file + " is not on disk"); continue; }
    if (!/summarizer_chunks|summarizerChunks/.test(text)) continue;
    const lacking = COLUMNS.filter((c, i) => !text.includes(c) && !text.includes(CAMEL[i]));
    if (lacking.length) wrong.push(file + " carries summarizer_chunks but not " + lacking.join(", "));
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("both databases hold the five as INTEGER, the migrated copy's " + rows + " earlier rows NULL in all five; schema.ts and the summarizer_chunks carriers name them");
});
