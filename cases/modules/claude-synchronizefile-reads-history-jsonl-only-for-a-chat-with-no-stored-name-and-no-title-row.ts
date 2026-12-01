// The Claude indexer's per-event path reads ~/.claude/history.jsonl only on the branch that uses it (card "Background
// tracking re-reads the full activity log on every chat update"): synchronizeFile on a chat that already has a stored
// name, or on a transcript holding a custom-title or ai-title row, opens history.jsonl zero times; a new chat with
// neither still opens it and takes its display as its name. Runs over a scratch HOME (projects root and history.jsonl)
// and a scratch DATABASE_PATH, with every fs door that can open a file counted by path.
//
// protects: server/modules/providers/list/claude/claude-session-synchronizer.provider.ts, server/shared/utils.ts
// writes: none

import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const REAL_ENGINE = process.env.TRANSCRIPT_ENGINE_BIN || path.join(REPO, "rust/target/release/transcript-engine");
const SYNC_MODULE = path.join(REPO, "server/modules/providers/list/claude/claude-session-synchronizer.provider.ts");
const DB_MODULE = path.join(REPO, "server/modules/database/index.ts");
const PLACE = "server/modules/providers/list/claude/claude-session-synchronizer.provider.ts synchronizeFile";

const firstLine = (error: any) => [error?.code, error?.errorCode, String(error?.message ?? error).split("\n")[0]].filter(Boolean).join(" ");
const sid = (n: number) => "b1530000-0000-4000-8000-00000000130" + n;
const head = (s: string) => ({ type: "user", sessionId: s, cwd: "/tmp/athena-history-guard", uuid: "u-" + s, timestamp: "2026-11-30T00:00:00.000Z", message: { role: "user", content: "hello" } });

/** Counts every open of watched through the fs doors a reader can take, until stop() puts them back. */
function countOpens(watched: string) {
  const opens: string[] = [];
  const restore: Array<() => void> = [];
  const hits = (target: unknown) => {
    try {
      const p = target instanceof URL ? fileURLToPath(target) : typeof target === "string" ? target : Buffer.isBuffer(target) ? target.toString() : "";
      return p !== "" && path.resolve(p) === watched;
    } catch { return false; }
  };
  const wrap = (owner: any, name: string, label: string) => {
    const real = owner[name];
    if (typeof real !== "function") return;
    owner[name] = function (this: unknown, target: unknown, ...rest: unknown[]) {
      if (hits(target)) opens.push(label);
      return real.call(this, target, ...rest);
    };
    restore.push(() => { owner[name] = real; });
  };
  for (const name of ["createReadStream", "readFile", "readFileSync", "open", "openSync"]) wrap(fs, name, "fs." + name);
  for (const name of ["readFile", "open"]) wrap(fs.promises, name, "fs.promises." + name);
  syncBuiltinESMExports();
  return { opens, stop: () => { for (const undo of restore) undo(); syncBuiltinESMExports(); } };
}

runCase(async (t: any) => {
  if (!fs.existsSync(REAL_ENGINE)) return cannotRun("no engine at " + REAL_ENGINE + ": npm run build:engine builds it");
  const dir = await scratchDir(t, "history-read-guard");
  const home = path.join(dir, "home");
  const project = path.join(home, ".claude", "projects", "-tmp-athena-history-guard");
  fs.mkdirSync(project, { recursive: true });
  const history = path.join(home, ".claude", "history.jsonl");
  const at = (n: number) => path.join(project, sid(n) + ".jsonl");
  const transcript = (n: number, rows: object[]) => fs.writeFileSync(at(n), rows.map((row) => JSON.stringify(row)).join("\n") + "\n");

  transcript(1, [head(sid(1))]);
  transcript(2, [head(sid(2)), { type: "custom-title", sessionId: sid(2), customTitle: "Custom 2" }]);
  transcript(3, [head(sid(3)), { type: "ai-title", sessionId: sid(3), aiTitle: "AI 3" }]);
  fs.writeFileSync(history, [1, 2, 3].map((n) => JSON.stringify({ display: "display " + n, sessionId: sid(n), timestamp: 1 })).join("\n") + "\n");

  const saved = { HOME: process.env.HOME, DATABASE_PATH: process.env.DATABASE_PATH, TRANSCRIPT_ENGINE_BIN: process.env.TRANSCRIPT_ENGINE_BIN };
  const databasePath = path.join(dir, "auth.db");
  fs.writeFileSync(databasePath, "");
  process.env.HOME = home;
  process.env.DATABASE_PATH = databasePath;
  process.env.TRANSCRIPT_ENGINE_BIN = REAL_ENGINE;
  const counter = countOpens(path.resolve(history));
  try {
    const database: any = await import(DB_MODULE);
    await database.initializeDatabase();
    const connection = database.getConnection();
    if (path.resolve(String(connection.name)) !== path.resolve(databasePath)) return cannotRun("the database opened " + connection.name + ", not the scratch DATABASE_PATH");
    const indexer: any = await import(SYNC_MODULE);
    if (!String(indexer.CLAUDE_PROJECTS_ROOT).startsWith(home + path.sep)) return cannotRun("the projects root resolved to " + indexer.CLAUDE_PROJECTS_ROOT + ", not under the scratch HOME");

    const nameOf = (s: string) => {
      const row = connection.prepare("SELECT * FROM sessions").all().find((r: any) => Object.values(r).includes(s));
      return row ? row.custom_name : undefined;
    };
    const sync = new indexer.ClaudeSessionSynchronizer();
    const event = async (n: number) => {
      const before = counter.opens.length;
      try { await sync.synchronizeFile(at(n)); } catch (error) { return { opens: counter.opens.length - before, error: firstLine(error) }; }
      return { opens: counter.opens.length - before, error: "" };
    };
    const wrong: string[] = [];

    const fresh = await event(1);
    if (fresh.error) return broken(PLACE + ": the first event of a new chat rejected: " + fresh.error);
    if (nameOf(sid(1)) !== "display 1") wrong.push("a new chat with no title row is named " + JSON.stringify(nameOf(sid(1))) + ", not its history display \"display 1\"");
    else if (fresh.opens === 0) return cannotRun("session 1 took its history display but the counter saw no open of history.jsonl: the read goes through a door the counter does not watch");

    fs.appendFileSync(at(1), JSON.stringify({ type: "assistant", sessionId: sid(1), message: { role: "assistant", content: [{ type: "text", text: "hi" }] } }) + "\n");
    const named = await event(1);
    if (named.error) wrong.push("the event of the named chat rejected: " + named.error);
    else if (named.opens !== 0) wrong.push("an event of a chat with a stored name opened history.jsonl " + named.opens + " times (" + counter.opens.slice(-named.opens).join(", ") + ")");
    if (nameOf(sid(1)) !== "display 1") wrong.push("the named chat's name moved to " + JSON.stringify(nameOf(sid(1))));

    for (const [n, title] of [[2, "Custom 2"], [3, "AI 3"]] as const) {
      const titled = await event(n);
      if (titled.error) { wrong.push("the event of new chat " + n + " rejected: " + titled.error); continue; }
      if (nameOf(sid(n)) !== title) wrong.push("new chat " + n + " is named " + JSON.stringify(nameOf(sid(n))) + ", not its title row " + JSON.stringify(title));
      if (titled.opens !== 0) wrong.push("an event of new chat " + n + ", whose transcript holds a title row, opened history.jsonl " + titled.opens + " times");
    }

    if (wrong.length) return broken(PLACE + ": " + wrong.join("; "));
    return held(PLACE + ": a new chat with no title opened history.jsonl " + fresh.opens + " time(s) and took \"display 1\"; the named chat's event and the two title-row chats' events opened it 0 times and kept their names");
  } finally {
    counter.stop();
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
