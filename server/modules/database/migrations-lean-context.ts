import { Database } from 'better-sqlite3';

import { addColumnToTableIfNotExists, getTableInfo } from '@/modules/database/migrations-columns.js';

/**
 * Lean context's two words on the chat's own row, and the ledger of stores still to be deleted.
 *
 * `sessions.lean` is the chat's Lean context switch (1 on, 0 off) and `sessions.lean_drop_thinking` its Drop thinking
 * switch, both recorded on every send that carries them. Nothing is backfilled: NULL means no word yet, which launches
 * exactly as a chat did before the columns existed (Lean off).
 *
 * `lean_store_deletes` holds the id of a deleted chat whose Lean store the service has not yet been told to remove (the
 * service was down when the chat went). A row leaves it when the service answers the delete.
 */
export const addLeanContextSchema = (db: Database): void => {
  const columnNames = getTableInfo(db, 'sessions').map((column) => column.name);
  addColumnToTableIfNotExists(db, 'sessions', columnNames, 'lean', 'INTEGER');
  addColumnToTableIfNotExists(db, 'sessions', columnNames, 'lean_drop_thinking', 'INTEGER');

  db.exec(`
    CREATE TABLE IF NOT EXISTS lean_store_deletes (
      session_id TEXT PRIMARY KEY,
      deleted_at TEXT
    )
  `);
};
