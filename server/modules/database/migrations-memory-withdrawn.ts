/**
 * `memory_candidates.withdrawn_by`: the session that took a proposal back out of the queue (`memory_queue.py withdraw`),
 * NULL on every row a session never withdrew and on a withdrawal whose session was not known. Unverified, like
 * `session_id`: display and forensics only. Kept out of `migrations.ts`, which is past the house's size cap and takes one
 * import line and one call line.
 *
 * `memory-schema.ts` declares the column for a new database; this is the half that reaches the live one. Idempotent.
 */
import type { Database } from 'better-sqlite3';

import { addColumnToTableIfNotExists, getTableInfo, tableExists } from '@/modules/database/migrations-columns.js';

export const migrateMemoryWithdrawnBy = (db: Database): void => {
  // A database without the table has nothing to alter; the schema script creates it with the column declared.
  if (!tableExists(db, 'memory_candidates')) {
    return;
  }

  const columnNames = getTableInfo(db, 'memory_candidates').map((column) => column.name);
  addColumnToTableIfNotExists(db, 'memory_candidates', columnNames, 'withdrawn_by', 'TEXT NULL');
};
