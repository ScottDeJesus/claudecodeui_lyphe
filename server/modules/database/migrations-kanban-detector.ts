/**
 * `kanban_boards.detector`: the machine a board belongs to (`'cerberus'`), NULL for every board a person made. Kept
 * out of `migrations.ts`, which is past the house's size cap and takes one import line and one call line.
 *
 * `kanban-schema.ts` declares the column for a new database; this is the half that reaches the live one. The unique
 * index is partial (`WHERE detector IS NOT NULL`), so any number of boards carry no detector and each detector has one
 * board: it is what keeps two server processes from each making a Cerberus board. Idempotent: a database that already
 * has the column and the index is left alone.
 */
import type { Database } from 'better-sqlite3';

import { addColumnToTableIfNotExists, getTableInfo, tableExists } from '@/modules/database/migrations-columns.js';

export const migrateKanbanBoardDetector = (db: Database): void => {
  // A database without the board table has nothing to alter; the schema script creates it with the column declared.
  if (!tableExists(db, 'kanban_boards')) {
    return;
  }

  const columnNames = getTableInfo(db, 'kanban_boards').map((column) => column.name);
  addColumnToTableIfNotExists(db, 'kanban_boards', columnNames, 'detector', 'TEXT NULL');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_kanban_boards_detector ON kanban_boards(detector) WHERE detector IS NOT NULL');
};
