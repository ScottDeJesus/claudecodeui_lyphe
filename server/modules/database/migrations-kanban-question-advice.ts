import { Database } from 'better-sqlite3';

import { addColumnToTableIfNotExists, getTableInfo } from '@/modules/database/migrations-columns.js';

/**
 * Adds `kanban_questions.recommended` and `kanban_questions.why` — the answer the asker recommends and why, in
 * plain words. Every question held before the columns keeps '', which is the truth (none was asked with a
 * recommendation), and the board draws such a question exactly as before, so nothing is backfilled. Additive only;
 * a re-run finds both columns and does nothing.
 */
export const migrateKanbanQuestionAdvice = (db: Database): void => {
  const columnNames = getTableInfo(db, 'kanban_questions').map((column) => column.name);
  addColumnToTableIfNotExists(db, 'kanban_questions', columnNames, 'recommended', "TEXT NOT NULL DEFAULT ''");
  addColumnToTableIfNotExists(db, 'kanban_questions', columnNames, 'why', "TEXT NOT NULL DEFAULT ''");
};
