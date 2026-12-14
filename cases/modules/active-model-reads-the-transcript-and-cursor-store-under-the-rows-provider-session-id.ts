// protects: server/modules/providers/list/claude/claude-models.provider.ts, server/modules/providers/list/cursor/cursor-models.provider.ts
// writes: none
//
// THE ACTIVE-MODEL LOOKUP READS THE CHAT UNDER ITS PROVIDER ID (card "Active-model lookup ignores the transcript for chats
// whose app id differs from Claude's session id"). getCurrentActiveModel is handed the APP session id; Claude writes its own
// session id on every transcript line and Cursor keeps its store under ~/.cursor/chats/<ws>/<its own id>. For a row whose
// app id differs from provider_session_id, Claude must answer the transcript's model (and still skip a line of a foreign
// session), Cursor the store's lastUsedModel; rows whose two ids are equal answer their own model as before.
// Runs over a scratch HOME (~/.cursor) and a scratch DATABASE_PATH; nothing real is read or written.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DB_MODULE = path.join(REPO, "server/modules/database/index.ts");
const CLAUDE_MODULE = path.join(REPO, "server/modules/providers/list/claude/claude-models.provider.ts");
const CURSOR_MODULE = path.join(REPO, "server/modules/providers/list/cursor/cursor-models.provider.ts");
const CLAUDE_PLACE = "server/modules/providers/list/claude/claude-models.provider.ts getCurrentActiveModel";
const CURSOR_PLACE = "server/modules/providers/list/cursor/cursor-models.provider.ts getCurrentActiveModel";

const id = (n: number) => "c2552000-0000-4000-8000-00000000000" + n;
const STAMP = "2026-12-13T02:00:00.000Z";
const firstLine = (error: any) => String(error?.message ?? error).split("\n")[0];

/** One sessions row: the named values, and a stand-in for every NOT NULL column with no default. */
function insertRow(connection: any, values: Record<string, unknown>) {
  const columns = connection.prepare("PRAGMA table_info(sessions)").all() as any[];
  const row: Record<string, unknown> = {};
  for (const column of columns) {
    if (column.name in values) row[column.name] = values[column.name];
    else if (column.notnull && column.dflt_value === null && !column.pk) {
      row[column.name] = /int|real|num/i.test(String(column.type)) ? 0 : /_at$/.test(column.name) ? STAMP : "case";
    }
  }
  const names = Object.keys(row);
  connection.prepare(`INSERT INTO sessions (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`).run(...names.map((n) => row[n]));
}

const within = <T,>(promise: Promise<T>, ms: number) =>
  Promise.race([promise, new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`no answer in ${ms} ms`)), ms))]);

runCase(async (t: any) => {
  const dir = await scratchDir(t, "active-model-provider-id");
  const home = path.join(dir, "home");
  fs.mkdirSync(home, { recursive: true });
  const saved = { HOME: process.env.HOME, DATABASE_PATH: process.env.DATABASE_PATH };
  const databasePath = path.join(dir, "auth.db");
  fs.writeFileSync(databasePath, "");
  process.env.HOME = home;
  process.env.DATABASE_PATH = databasePath;
  try {
    if (os.homedir() !== home) return cannotRun("os.homedir() reads " + os.homedir() + ", not the scratch HOME");
    const database: any = await import(DB_MODULE);
    await database.initializeDatabase();
    const connection = database.getConnection();
    if (path.resolve(String(connection.name)) !== path.resolve(databasePath)) return cannotRun("the database opened " + connection.name + ", not the scratch DATABASE_PATH");
    const have = new Set((connection.prepare("PRAGMA table_info(sessions)").all() as any[]).map((c) => c.name));
    const missing = ["session_id", "provider", "provider_session_id", "jsonl_path"].filter((c) => !have.has(c));
    if (missing.length) return cannotRun("the sessions table has no " + missing.join(", "));

    // Claude: one row whose ids differ, one whose ids are equal.
    const claudeApp = id(1), claudeProvider = id(2), claudeEqual = id(3), foreign = id(4);
    const differing = path.join(dir, claudeProvider + ".jsonl");
    const equal = path.join(dir, claudeEqual + ".jsonl");
    const line = (sessionId: string, model: string) => JSON.stringify({ type: "assistant", sessionId, message: { role: "assistant", model, content: [{ type: "text", text: "ok" }] } });
    fs.writeFileSync(differing, [
      JSON.stringify({ type: "user", sessionId: claudeProvider, message: { role: "user", content: "hello" } }),
      line(claudeProvider, "claude-case-provider-2552"),
      line(foreign, "claude-case-foreign-2552"),
    ].join("\n") + "\n");
    fs.writeFileSync(equal, line(claudeEqual, "claude-case-equal-2552") + "\n");
    insertRow(connection, { session_id: claudeApp, provider: "claude", provider_session_id: claudeProvider, jsonl_path: differing });
    insertRow(connection, { session_id: claudeEqual, provider: "claude", provider_session_id: claudeEqual, jsonl_path: equal });

    // Cursor: the store lives under the provider id; nothing under the app id.
    const cursorApp = id(5), cursorProvider = id(6), cursorEqual = id(7);
    const { default: Database } = await import("better-sqlite3");
    const store = (sessionId: string, model: string) => {
      const folder = path.join(home, ".cursor", "chats", "ws-case-2552", sessionId);
      fs.mkdirSync(folder, { recursive: true });
      const db = new Database(path.join(folder, "store.db"));
      db.exec("CREATE TABLE meta (key TEXT PRIMARY KEY, value BLOB)");
      db.prepare("INSERT INTO meta (key, value) VALUES ('0', ?)").run(Buffer.from(JSON.stringify({ lastUsedModel: model }), "utf8"));
      db.close();
    };
    store(cursorProvider, "cursor-case-provider-2552");
    store(cursorEqual, "cursor-case-equal-2552");
    insertRow(connection, { session_id: cursorApp, provider: "cursor", provider_session_id: cursorProvider, jsonl_path: null });
    insertRow(connection, { session_id: cursorEqual, provider: "cursor", provider_session_id: cursorEqual, jsonl_path: null });
    if (database.sessionsDb.getSessionById(claudeApp)?.provider_session_id !== claudeProvider) return cannotRun("the store does not hand back the claude row's provider_session_id by its app id");

    const claude: any = await import(CLAUDE_MODULE);
    const cursor: any = await import(CURSOR_MODULE);
    if (typeof claude.ClaudeProviderModels !== "function" || typeof cursor.CursorProviderModels !== "function") return cannotRun("a provider module no longer exports its models class");
    const ask = async (provider: any, sessionId: string) => {
      try { return String((await within(provider.getCurrentActiveModel(sessionId), 60000) as any)?.model ?? "(no model)"); }
      catch (error) { return "(threw: " + firstLine(error) + ")"; }
    };

    const claudeWrong: string[] = [];
    const claudeModels = new claude.ClaudeProviderModels();
    const claudeDiffering = await ask(claudeModels, claudeApp);
    if (claudeDiffering !== "claude-case-provider-2552") claudeWrong.push(`the app id whose provider id differs answers ${JSON.stringify(claudeDiffering)}, not the transcript's "claude-case-provider-2552"` + (claudeDiffering === "claude-case-foreign-2552" ? " (a foreign session's line was taken)" : ""));
    const claudeSame = await ask(claudeModels, claudeEqual);
    if (claudeSame !== "claude-case-equal-2552") claudeWrong.push(`the equal-id row answers ${JSON.stringify(claudeSame)}, not "claude-case-equal-2552"`);

    const cursorWrong: string[] = [];
    const cursorModels = new cursor.CursorProviderModels();
    const cursorDiffering = await ask(cursorModels, cursorApp);
    if (cursorDiffering !== "cursor-case-provider-2552") cursorWrong.push(`the app id whose provider id differs answers ${JSON.stringify(cursorDiffering)}, not the store's "cursor-case-provider-2552"`);
    const cursorSame = await ask(cursorModels, cursorEqual);
    if (cursorSame !== "cursor-case-equal-2552") cursorWrong.push(`the equal-id row answers ${JSON.stringify(cursorSame)}, not "cursor-case-equal-2552"`);

    const lines: string[] = [];
    if (claudeWrong.length) lines.push(CLAUDE_PLACE + ": " + claudeWrong.join("; "));
    if (cursorWrong.length) lines.push(CURSOR_PLACE + ": " + cursorWrong.join("; "));
    if (lines.length) return broken(lines.join(" | "));
    return held(`${CLAUDE_PLACE} answered the provider id's "claude-case-provider-2552" past a foreign line, and the equal-id row its own; ${CURSOR_PLACE} answered the provider id's store "cursor-case-provider-2552", and the equal-id row its own`);
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
