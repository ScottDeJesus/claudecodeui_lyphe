// The Codex indexer's per-event path reads ~/.codex/session_index.jsonl only on the branch that uses it (card "Background
// tracking re-reads the full activity log on every chat update"): synchronizeFile on a session that already holds a
// real stored name opens session_index.jsonl zero times; a new session still reads it and takes its thread_name.
// Runs over a scratch HOME (~/.codex) and a scratch DATABASE_PATH, with every fs door that can open a file counted by path.
//
// protects: server/modules/providers/list/codex/codex-session-synchronizer.provider.ts, server/shared/utils.ts
// writes: none

import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SYNC_MODULE = path.join(REPO, "server/modules/providers/list/codex/codex-session-synchronizer.provider.ts");
const DB_MODULE = path.join(REPO, "server/modules/database/index.ts");
const PLACE = "server/modules/providers/list/codex/codex-session-synchronizer.provider.ts synchronizeFile";

const firstLine = (error: any) => [error?.code, error?.errorCode, String(error?.message ?? error).split("\n")[0]].filter(Boolean).join(" ");
const sid = (n: number) => "c1530000-0000-4000-8000-00000000130" + n;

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
  const dir = await scratchDir(t, "session-index-read-guard");
  const home = path.join(dir, "home");
  const codexHome = path.join(home, ".codex");
  const day = path.join(codexHome, "sessions", "2026", "11", "30");
  fs.mkdirSync(day, { recursive: true });
  const index = path.join(codexHome, "session_index.jsonl");
  const rollout = path.join(day, "rollout-2026-11-30T06-00-01-" + sid(1) + ".jsonl");
  const stamp = "2026-11-30T06:00:01.000Z";
  fs.writeFileSync(rollout, [
    { timestamp: stamp, type: "session_meta", payload: { id: sid(1), timestamp: stamp, cwd: "/tmp/athena-codex-guard", originator: "codex_cli_rs", cli_version: "0.0.0", source: "cli" } },
    { timestamp: stamp, type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "hello" }] } },
  ].map((row) => JSON.stringify(row)).join("\n") + "\n");
  fs.writeFileSync(index, JSON.stringify({ id: sid(1), thread_name: "Codex index 1", updated_at: stamp }) + "\n");

  const saved = { HOME: process.env.HOME, DATABASE_PATH: process.env.DATABASE_PATH };
  const databasePath = path.join(dir, "auth.db");
  fs.writeFileSync(databasePath, "");
  process.env.HOME = home;
  process.env.DATABASE_PATH = databasePath;
  const counter = countOpens(path.resolve(index));
  try {
    const database: any = await import(DB_MODULE);
    await database.initializeDatabase();
    const connection = database.getConnection();
    if (path.resolve(String(connection.name)) !== path.resolve(databasePath)) return cannotRun("the database opened " + connection.name + ", not the scratch DATABASE_PATH");
    const indexer: any = await import(SYNC_MODULE);
    if (typeof indexer.CodexSessionSynchronizer !== "function") return cannotRun("the codex module exports no CodexSessionSynchronizer");
    const sync = new indexer.CodexSessionSynchronizer();
    if (path.resolve(String(sync.codexHome)) !== path.resolve(codexHome)) return cannotRun("the synchronizer's codexHome is " + sync.codexHome + ", not the scratch " + codexHome);

    const nameOf = (s: string) => {
      const row = connection.prepare("SELECT * FROM sessions").all().find((r: any) => Object.values(r).includes(s));
      return row ? row.custom_name : undefined;
    };
    const event = async () => {
      const before = counter.opens.length;
      try { await sync.synchronizeFile(rollout); } catch (error) { return { opens: counter.opens.length - before, error: firstLine(error) }; }
      return { opens: counter.opens.length - before, error: "" };
    };
    const wrong: string[] = [];

    const fresh = await event();
    if (fresh.error) return broken(PLACE + ": the first event of a new session rejected: " + fresh.error);
    if (nameOf(sid(1)) !== "Codex index 1") return broken(PLACE + ": a new session is named " + JSON.stringify(nameOf(sid(1))) + ", not its thread_name \"Codex index 1\"");
    if (fresh.opens === 0) return cannotRun("the new session took its thread_name but the counter saw no open of session_index.jsonl: the read goes through a door the counter does not watch");
    const stored = database.sessionsDb.getSessionByProviderSessionId(sid(1)) ?? database.sessionsDb.getSessionById(sid(1));
    if (stored?.custom_name !== "Codex index 1") return cannotRun("the store does not hand the stored name back by the provider id (" + JSON.stringify(stored?.custom_name) + "): the named branch cannot be reached");

    fs.appendFileSync(rollout, JSON.stringify({ timestamp: stamp, type: "response_item", payload: { type: "message", role: "assistant", content: [{ type: "output_text", text: "hi" }] } }) + "\n");
    const named = await event();
    if (named.error) wrong.push("the event of the named session rejected: " + named.error);
    else if (named.opens !== 0) wrong.push("an event of a session with a real stored name opened session_index.jsonl " + named.opens + " times (" + counter.opens.slice(-named.opens).join(", ") + ")");
    if (nameOf(sid(1)) !== "Codex index 1") wrong.push("the named session's name moved to " + JSON.stringify(nameOf(sid(1))));

    if (wrong.length) return broken(PLACE + ": " + wrong.join("; "));
    return held(PLACE + ": a new session opened session_index.jsonl " + fresh.opens + " time(s) and took \"Codex index 1\"; the named session's event opened it 0 times and kept its name");
  } finally {
    counter.stop();
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
