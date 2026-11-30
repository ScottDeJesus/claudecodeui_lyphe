import { Database } from 'better-sqlite3';

import { KANBAN_CARDS_CLIENT_KEY_INDEX_SQL } from '@/modules/database/kanban-schema.js';
import { addColumnToTableIfNotExists, getTableInfo } from '@/modules/database/migrations-columns.js';

/**
 * Adds `kanban_cards.client_key` — the Idempotency-Key an intake request carried — and the board-scoped unique
 * index that lets a resent report answer with the card it already filed. Every card held before the column keeps
 * NULL, which is the truth (none was filed under a key), and the partial index leaves NULLs alone, so nothing is
 * backfilled. Additive only; a re-run finds the column and the index and does nothing.
 */
export const migrateKanbanCardClientKey = (db: Database): void => {
  const columnNames = getTableInfo(db, 'kanban_cards').map((column) => column.name);
  addColumnToTableIfNotExists(db, 'kanban_cards', columnNames, 'client_key', 'TEXT');
  db.exec(KANBAN_CARDS_CLIENT_KEY_INDEX_SQL);
};
