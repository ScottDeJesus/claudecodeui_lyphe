// A board database made before intake keys existed is carried forward at boot: kanban_cards gains a nullable key
// column under a unique index with board_id (editing the CREATE TABLE body alone changes nothing on such a database),
// its old cards keep NULL there, keyless cards still land, and the index refuses a second card with one key on one board.
//
// protects: server/modules/database/kanban-schema.ts, server/modules/database/migrations.ts, server/modules/kanban/kanban-cards.service.ts
// writes: none

import { broken, held, runCase } from "../lib/case.mjs";
import { placingRig, quietJournal } from "../lib/board_placing.mjs";

const SCHEMA = "server/modules/database/kanban-schema.ts";
const SERVICE = "server/modules/kanban/kanban-cards.service.ts";
const AT = "2026-11-01T00:00:00.000Z";
// kanban_boards and kanban_cards exactly as kanban-schema.ts declared them before intake keys (2026-11-29).
const OLD_SHAPE = [
  "CREATE TABLE kanban_boards (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, project_id TEXT NULL REFERENCES projects(project_id) ON DELETE SET NULL, autonomy INTEGER NOT NULL DEFAULT 0, repos TEXT NOT NULL DEFAULT '[]', detector TEXT NULL, sort_order REAL NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, legacy_id TEXT NULL UNIQUE);",
  "CREATE TABLE kanban_cards (id TEXT PRIMARY KEY NOT NULL, board_id TEXT NOT NULL REFERENCES kanban_boards(id) ON DELETE CASCADE, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'not_ready' CHECK (status IN ('not_ready', 'todo', 'questions', 'active', 'done')), priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')), description TEXT NOT NULL DEFAULT '', closing_remarks TEXT NOT NULL DEFAULT '', plan TEXT NULL, body TEXT NOT NULL DEFAULT '', archived INTEGER NOT NULL DEFAULT 0, sort_order REAL NOT NULL DEFAULT 0, build_tokens_in INTEGER NOT NULL DEFAULT 0, build_tokens_out INTEGER NOT NULL DEFAULT 0, build_tokens_cache_read INTEGER NOT NULL DEFAULT 0, build_tokens_cache_create INTEGER NOT NULL DEFAULT 0, done_at TEXT NULL, changelog TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, legacy_id TEXT NULL UNIQUE);",
].join("\n");

function keyColumnOf(db: any): string | null {
  for (const i of db.prepare("PRAGMA index_list(kanban_cards)").all() as any[]) {
    if (!i.unique) continue;
    const cols = (db.prepare("PRAGMA index_info(\"" + String(i.name).replace(/"/g, '""') + "\")").all() as any[]).map((c) => c.name);
    if (!cols.includes("board_id")) continue;
    const other = cols.filter((c: string) => c !== "board_id" && c !== "id");
    if (other.length === 1) return other[0];
  }
  return null;
}

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const rig = await placingRig(t, "intake-key-migration", {});
  const { default: Database } = await import("better-sqlite3");
  const old = new Database(process.env.DATABASE_PATH as string);
  old.pragma("foreign_keys = OFF"); // the seed holds two tables, not the projects table kanban_boards names
  old.exec(OLD_SHAPE);
  old.prepare("INSERT INTO kanban_boards (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)").run("case-old-board", "Old board", AT, AT);
  for (const id of ["case-old-card-1", "case-old-card-2"]) {
    old.prepare("INSERT INTO kanban_cards (id, board_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").run(id, "case-old-board", "Old card " + id, AT, AT);
  }
  old.close();
  quietJournal(t);

  let opened: any;
  try {
    opened = await rig.open();
  } catch (e: any) {
    return broken(SCHEMA + " / server/modules/database/migrations.ts: a board database made before intake keys does not boot — " + String(e?.message ?? e).split("\n")[0]);
  }
  const db: any = opened.database.getConnection();
  const keyColumn = keyColumnOf(db);
  if (!keyColumn) {
    const cols = (db.prepare("PRAGMA table_info(kanban_cards)").all() as any[]).map((c) => c.name).join(",");
    return broken(SCHEMA + " / server/modules/database/migrations.ts: a board database made before intake keys boots with no unique index pairing kanban_cards.board_id with a key column (columns: " + cols + ")");
  }
  const wrong: string[] = [];
  const q = '"' + keyColumn.replace(/"/g, '""') + '"';
  const info: any = (db.prepare("PRAGMA table_info(kanban_cards)").all() as any[]).find((c) => c.name === keyColumn);
  if (info?.notnull) wrong.push(SCHEMA + ": the key column " + keyColumn + " is NOT NULL, so a keyless card cannot be filed");
  const oldRows = db.prepare("SELECT id, " + q + " AS k FROM kanban_cards WHERE id LIKE 'case-old-card-%' ORDER BY id").all() as any[];
  if (oldRows.length !== 2 || oldRows.some((r) => r.k !== null)) wrong.push(SCHEMA + ": the two old cards read " + JSON.stringify(oldRows) + " after boot, not both kept with a NULL key");

  const cards: any = opened.kanban.kanbanCardsService;
  try {
    cards.createCard("case-old-board", { title: "keyless one" }, { actor: "restorly" });
    cards.createCard("case-old-board", { title: "keyless two" }, { actor: "restorly" });
  } catch (e: any) {
    wrong.push(SERVICE + ": a keyless card on the migrated board was refused — " + String(e?.message ?? e).split("\n")[0]);
  }
  const onBoard = (db.prepare("SELECT COUNT(*) AS n FROM kanban_cards WHERE board_id = 'case-old-board'").get() as any).n;
  if (onBoard !== 4) wrong.push(SERVICE + ": the migrated board holds " + onBoard + " cards after two keyless creates, not 4");

  db.prepare("UPDATE kanban_cards SET " + q + " = ? WHERE id = ?").run("case-key-000000000001", "case-old-card-1");
  let refused = false;
  try {
    db.prepare("UPDATE kanban_cards SET " + q + " = ? WHERE id = ?").run("case-key-000000000001", "case-old-card-2");
  } catch (e: any) {
    refused = String(e?.code ?? "").includes("CONSTRAINT");
  }
  if (!refused) wrong.push(SCHEMA + ": two cards of one board took the same key " + keyColumn + " without the index refusing it");

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the old database booted with " + keyColumn + " nullable under a unique index with board_id; old cards kept with NULL; two keyless cards landed; a repeated key on one board was refused");
});
