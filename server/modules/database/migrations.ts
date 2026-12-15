import { Database } from 'better-sqlite3';

import {
  APP_CONFIG_TABLE_SCHEMA_SQL,
  CRON_JOBS_TABLE_SCHEMA_SQL,
  CRON_SYNC_RUNS_TABLE_SCHEMA_SQL,
  LAST_SCANNED_AT_SQL,
  NOTIFICATION_CHANNEL_ENDPOINTS_TABLE_SCHEMA_SQL,
  PROJECTS_TABLE_SCHEMA_SQL,
  PROVIDER_MODELS_TABLE_SCHEMA_SQL,
  PUSH_SUBSCRIPTIONS_TABLE_SCHEMA_SQL,
  SESSION_DRAFTS_TABLE_SCHEMA_SQL,
  SIMPLE_LIST_FOLDERS_TABLE_SCHEMA_SQL,
  SUPERSEDED_PROVIDER_SESSIONS_TABLE_SCHEMA_SQL,
  SCHEDULED_MESSAGES_TABLE_SCHEMA_SQL,
  SESSIONS_TABLE_SCHEMA_SQL,
  USER_PREFERENCES_TABLE_SCHEMA_SQL,
  USER_NOTIFICATION_PREFERENCES_TABLE_SCHEMA_SQL,
  VAPID_KEYS_TABLE_SCHEMA_SQL,
} from '@/modules/database/schema.js';
import { COMPANION_SCHEMA_SQL } from '@/modules/database/companion-schema.js';
import { FOLLOWUPS_SCHEMA_SQL } from '@/modules/database/followups-schema.js';
import { GEMINI_METER_SCHEMA_SQL } from '@/modules/database/gemini-meter-schema.js';
import { SESSION_PANEL_SCHEMA_SQL } from '@/modules/database/session-panel-schema.js';
import { KANBAN_SCHEMA_SQL } from '@/modules/database/kanban-schema.js';
import { MEMORY_SCHEMA_SQL } from '@/modules/database/memory-schema.js';
import { NOTES_CLIENT_KEY_INDEX_SQL, NOTES_SCHEMA_SQL } from '@/modules/database/notes-schema.js';
import { NOTIFICATION_HISTORY_SCHEMA_SQL } from '@/modules/database/notification-history-schema.js';
import { migrateProvenanceColumnToLegacyId } from '@/modules/database/migrations-legacy-id.js';
import { addColumnToTableIfNotExists, getTableInfo, tableExists } from '@/modules/database/migrations-columns.js';
import { migrateKanbanBoardRepos, purgeRetiredBoardSchema } from '@/modules/database/migrations-board-dispatch.js';
import { migrateKanbanCardDoneColumns } from '@/modules/database/migrations-kanban-done.js';
import { migrateKanbanBoardDetector } from '@/modules/database/migrations-kanban-detector.js';
import { migrateMemoryWithdrawnBy } from '@/modules/database/migrations-memory-withdrawn.js';
import { migrateKanbanCardClientKey } from '@/modules/database/migrations-kanban-intake-key.js';
import { migrateKanbanQuestionAdvice } from '@/modules/database/migrations-kanban-question-advice.js';
import { visibleProjectPathSql } from '@/shared/hidden-project-paths.js';

const SQLITE_UUID_SQL = `
lower(hex(randomblob(4))) || '-' ||
lower(hex(randomblob(2))) || '-' ||
lower(hex(randomblob(2))) || '-' ||
lower(hex(randomblob(2))) || '-' ||
lower(hex(randomblob(6)))
`;

const migrateLegacySessionNames = (db: Database): void => {
  const hasLegacySessionNamesTable = tableExists(db, 'session_names');
  const hasSessionsTable = tableExists(db, 'sessions');

  if (!hasLegacySessionNamesTable) {
    return;
  }

  if (hasSessionsTable) {
    console.log('Running migration: Merging session_names into sessions');
    db.exec(`
      INSERT INTO sessions (session_id, provider, custom_name, created_at, updated_at)
      SELECT
        session_id,
        COALESCE(provider, 'claude'),
        custom_name,
        COALESCE(created_at, CURRENT_TIMESTAMP),
        COALESCE(updated_at, CURRENT_TIMESTAMP)
      FROM session_names
      WHERE true
      ON CONFLICT(session_id) DO UPDATE SET
        provider = excluded.provider,
        custom_name = COALESCE(excluded.custom_name, sessions.custom_name),
        created_at = COALESCE(sessions.created_at, excluded.created_at),
        updated_at = COALESCE(excluded.updated_at, sessions.updated_at)
    `);
    db.exec('DROP TABLE session_names');
    return;
  }

  console.log('Running migration: Renaming session_names table to sessions');
  db.exec('ALTER TABLE session_names RENAME TO sessions');
};

const migrateLegacyWorkspaceTableIntoProjects = (db: Database): void => {
  db.exec(PROJECTS_TABLE_SCHEMA_SQL);

  if (!tableExists(db, 'workspace_original_paths')) {
    return;
  }

  console.log('Running migration: Migrating workspace_original_paths data into projects');
  db.exec(`
    INSERT INTO projects (project_id, project_path, custom_project_name, isStarred, isArchived)
    SELECT
      CASE
        WHEN workspace_id IS NULL OR trim(workspace_id) = ''
        THEN ${SQLITE_UUID_SQL}
        ELSE workspace_id
      END,
      workspace_path,
      custom_workspace_name,
      COALESCE(isStarred, 0),
      0
    FROM workspace_original_paths
    WHERE workspace_path IS NOT NULL AND trim(workspace_path) <> ''
    ON CONFLICT(project_path) DO UPDATE SET
      custom_project_name = COALESCE(projects.custom_project_name, excluded.custom_project_name),
      isStarred = COALESCE(projects.isStarred, excluded.isStarred)
  `);
};

const rebuildProjectsTableWithPrimaryKeySchema = (db: Database): void => {
  const hasProjectsTable = tableExists(db, 'projects');
  if (!hasProjectsTable) {
    db.exec(PROJECTS_TABLE_SCHEMA_SQL);
    return;
  }

  const projectsTableInfo = getTableInfo(db, 'projects');
  const columnNames = projectsTableInfo.map((column) => column.name);
  const hasProjectIdPrimaryKey = projectsTableInfo.some(
    (column) => column.name === 'project_id' && column.pk === 1,
  );

  if (hasProjectIdPrimaryKey) {
    addColumnToTableIfNotExists(db, 'projects', columnNames, 'custom_project_name', 'TEXT DEFAULT NULL');
    addColumnToTableIfNotExists(db, 'projects', columnNames, 'isStarred', 'BOOLEAN DEFAULT 0');
    addColumnToTableIfNotExists(db, 'projects', columnNames, 'isArchived', 'BOOLEAN DEFAULT 0');
    addColumnToTableIfNotExists(db, 'projects', columnNames, 'node', 'TEXT DEFAULT NULL');
    db.exec(`
      UPDATE projects
      SET project_id = ${SQLITE_UUID_SQL}
      WHERE project_id IS NULL OR trim(project_id) = ''
    `);
    return;
  }

  console.log('Running migration: Rebuilding projects table to enforce project_id primary key');

  const projectPathExpression = columnNames.includes('project_path')
    ? 'project_path'
    : columnNames.includes('workspace_path')
      ? 'workspace_path'
      : 'NULL';

  const customProjectNameExpression = columnNames.includes('custom_project_name')
    ? 'custom_project_name'
    : columnNames.includes('custom_workspace_name')
      ? 'custom_workspace_name'
      : 'NULL';

  const isStarredExpression = columnNames.includes('isStarred') ? 'COALESCE(isStarred, 0)' : '0';

  const isArchivedExpression = columnNames.includes('isArchived') ? 'COALESCE(isArchived, 0)' : '0';

  const nodeExpression = columnNames.includes('node') ? 'node' : 'NULL';

  const projectIdExpression = columnNames.includes('project_id')
    ? `CASE
         WHEN project_id IS NULL OR trim(project_id) = ''
         THEN ${SQLITE_UUID_SQL}
         ELSE project_id
       END`
    : SQLITE_UUID_SQL;

  db.exec('PRAGMA foreign_keys = OFF');
  try {
    db.exec('BEGIN TRANSACTION');
    db.exec('DROP TABLE IF EXISTS projects__new');
    db.exec(`
      CREATE TABLE projects__new (
        project_id TEXT PRIMARY KEY NOT NULL,
        project_path TEXT NOT NULL UNIQUE,
        custom_project_name TEXT DEFAULT NULL,
        isStarred BOOLEAN DEFAULT 0,
        isArchived BOOLEAN DEFAULT 0,
        node TEXT DEFAULT NULL
      )
    `);
    db.exec(`
      WITH source_rows AS (
        SELECT
          ${projectPathExpression} AS project_path,
          ${customProjectNameExpression} AS custom_project_name,
          ${isStarredExpression} AS isStarred,
          ${isArchivedExpression} AS isArchived,
          ${nodeExpression} AS node,
          ${projectIdExpression} AS candidate_project_id,
          rowid AS source_rowid
        FROM projects
        WHERE ${projectPathExpression} IS NOT NULL AND trim(${projectPathExpression}) <> ''
      ),
      deduped_paths AS (
        SELECT
          project_path,
          custom_project_name,
          isStarred,
          isArchived,
          node,
          candidate_project_id,
          source_rowid,
          ROW_NUMBER() OVER (PARTITION BY project_path ORDER BY source_rowid) AS project_path_rank
        FROM source_rows
      ),
      prepared_rows AS (
        SELECT
          CASE
            WHEN ROW_NUMBER() OVER (PARTITION BY candidate_project_id ORDER BY source_rowid) = 1
            THEN candidate_project_id
            ELSE ${SQLITE_UUID_SQL}
          END AS project_id,
          project_path,
          custom_project_name,
          isStarred,
          isArchived,
          node
        FROM deduped_paths
        WHERE project_path_rank = 1
      )
      INSERT INTO projects__new (
        project_id,
        project_path,
        custom_project_name,
        isStarred,
        isArchived,
        node
      )
      SELECT
        project_id,
        project_path,
        custom_project_name,
        isStarred,
        isArchived,
        node
      FROM prepared_rows
    `);
    db.exec('DROP TABLE projects');
    db.exec('ALTER TABLE projects__new RENAME TO projects');
    db.exec('COMMIT');
  } catch (migrationError) {
    db.exec('ROLLBACK');
    throw migrationError;
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
};

const rebuildSessionsTableWithProjectSchema = (db: Database): void => {
  const hasSessions = tableExists(db, 'sessions');
  if (!hasSessions) {
    db.exec(SESSIONS_TABLE_SCHEMA_SQL);
    return;
  }

  const sessionsTableInfo = getTableInfo(db, 'sessions');
  const columnNames = sessionsTableInfo.map((column) => column.name);
  const primaryKeyColumns = sessionsTableInfo
    .filter((column) => column.pk > 0)
    .sort((a, b) => a.pk - b.pk)
    .map((column) => column.name);

  const shouldRebuild =
    !columnNames.includes('project_path') ||
    primaryKeyColumns.length !== 1 ||
    primaryKeyColumns[0] !== 'session_id' ||
    !columnNames.includes('provider');

  if (!shouldRebuild) {
    addColumnToTableIfNotExists(db, 'sessions', columnNames, 'jsonl_path', 'TEXT');
    addColumnToTableIfNotExists(db, 'sessions', columnNames, 'isArchived', 'BOOLEAN DEFAULT 0');
    addColumnToTableIfNotExists(db, 'sessions', columnNames, 'created_at', 'DATETIME');
    addColumnToTableIfNotExists(db, 'sessions', columnNames, 'updated_at', 'DATETIME');
    db.exec('UPDATE sessions SET isArchived = COALESCE(isArchived, 0)');
    db.exec('UPDATE sessions SET created_at = COALESCE(created_at, CURRENT_TIMESTAMP)');
    db.exec('UPDATE sessions SET updated_at = COALESCE(updated_at, CURRENT_TIMESTAMP)');
    return;
  }

  console.log('Running migration: Rebuilding sessions table to project-based schema');

  const projectPathExpression = columnNames.includes('project_path')
    ? 'project_path'
    : columnNames.includes('workspace_path')
      ? 'workspace_path'
      : 'NULL';

  const providerExpression = columnNames.includes('provider')
    ? "COALESCE(provider, 'claude')"
    : "'claude'";

  const customNameExpression = columnNames.includes('custom_name')
    ? 'custom_name'
    : 'NULL';

  const jsonlPathExpression = columnNames.includes('jsonl_path')
    ? 'jsonl_path'
    : 'NULL';

  const isArchivedExpression = columnNames.includes('isArchived')
    ? 'COALESCE(isArchived, 0)'
    : '0';

  const createdAtExpression = columnNames.includes('created_at')
    ? 'COALESCE(created_at, CURRENT_TIMESTAMP)'
    : 'CURRENT_TIMESTAMP';

  const updatedAtExpression = columnNames.includes('updated_at')
    ? 'COALESCE(updated_at, CURRENT_TIMESTAMP)'
    : 'CURRENT_TIMESTAMP';

  db.exec('PRAGMA foreign_keys = OFF');
  try {
    db.exec('BEGIN TRANSACTION');
    db.exec('DROP TABLE IF EXISTS sessions__new');
    db.exec(`
      CREATE TABLE sessions__new (
        session_id TEXT NOT NULL,
        provider TEXT NOT NULL DEFAULT 'claude',
        custom_name TEXT,
        project_path TEXT,
        jsonl_path TEXT,
        isArchived BOOLEAN DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (session_id),
        FOREIGN KEY (project_path) REFERENCES projects(project_path)
        ON DELETE SET NULL
        ON UPDATE CASCADE
      )
    `);
    db.exec(`
      WITH source_rows AS (
        SELECT
          session_id,
          ${providerExpression} AS provider,
          ${customNameExpression} AS custom_name,
          ${projectPathExpression} AS project_path,
          ${jsonlPathExpression} AS jsonl_path,
          ${isArchivedExpression} AS isArchived,
          ${createdAtExpression} AS created_at,
          ${updatedAtExpression} AS updated_at,
          rowid AS source_rowid
        FROM sessions
        WHERE session_id IS NOT NULL AND trim(session_id) <> ''
      ),
      ranked_rows AS (
        SELECT
          session_id,
          provider,
          custom_name,
          project_path,
          jsonl_path,
          isArchived,
          created_at,
          updated_at,
          ROW_NUMBER() OVER (
            PARTITION BY session_id
            ORDER BY datetime(COALESCE(updated_at, created_at)) DESC, source_rowid DESC
          ) AS session_rank
        FROM source_rows
      )
      INSERT INTO sessions__new (
        session_id,
        provider,
        custom_name,
        project_path,
        jsonl_path,
        isArchived,
        created_at,
        updated_at
      )
      SELECT
        session_id,
        provider,
        custom_name,
        project_path,
        jsonl_path,
        isArchived,
        created_at,
        updated_at
      FROM ranked_rows
      WHERE session_rank = 1
    `);
    db.exec('DROP TABLE sessions');
    db.exec('ALTER TABLE sessions__new RENAME TO sessions');
    db.exec('COMMIT');
  } catch (migrationError) {
    db.exec('ROLLBACK');
    throw migrationError;
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
};

/**
 * Adds the `provider_session_id` mapping column used by the session gateway.
 *
 * Rows that existed before this migration were always keyed directly by the
 * provider-native session id, so backfilling `provider_session_id` with
 * `session_id` keeps every legacy row resolvable through the new mapping.
 *
 * "Exactly once" is the column's own absence, not a flag of its own: a boot that finds the column
 * already there returns before the UPDATE. NULL is a LIVE state of this column, not a gap — a chat
 * created into the app (`createAppSession`) holds NULL from its creation until its first run announces
 * the provider's own id, and every runtime reads NULL as "start the conversation". An UPDATE that ran
 * at every boot stamped the app id onto each chat waiting for its first turn (the supervisor boots a
 * candidate server on every `server/` save, so a busy hour is dozens of boots), and that turn then
 * RESUMED a conversation that did not exist: "No conversation found with session ID". The ALTER and
 * the UPDATE share one transaction, so a failed UPDATE cannot leave the column behind with the
 * backfill undone — the next boot would read the column as present and never retry.
 */
const addProviderSessionIdMapping = (db: Database): void => {
  const columnNames = getTableInfo(db, 'sessions').map((column) => column.name);
  if (columnNames.includes('provider_session_id')) return;

  db.transaction(() => {
    addColumnToTableIfNotExists(db, 'sessions', columnNames, 'provider_session_id', 'TEXT');
    db.exec(`
      UPDATE sessions
      SET provider_session_id = session_id
      WHERE provider_session_id IS NULL
    `);
  })();
};

/**
 * Adds the transcript path to the superseded-session record.
 *
 * Only rows written before this column existed lack it, and there is nothing
 * to backfill from — the session stopped pointing at that file when the row
 * was created — so they keep a NULL and the delete path skips them.
 */
const addSupersededTranscriptPathColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'superseded_provider_sessions').map((column) => column.name);
  addColumnToTableIfNotExists(db, 'superseded_provider_sessions', columnNames, 'jsonl_path', 'TEXT');
};

/**
 * Adds `reason`, the nine compaction facts and the seed to the superseded-session record.
 *
 * Nothing is backfilled: every row written before them is an edit's rewind, and a
 * NULL `reason` is exactly how a rewind reads. A compaction recorded before `seed`
 * keeps a NULL seed. The list is the one in
 * `SUPERSEDED_PROVIDER_SESSIONS_TABLE_SCHEMA_SQL`, so a new database and a migrated
 * one end with the same table.
 */
const SUPERSEDED_COMPACTION_COLUMNS: ReadonlyArray<readonly [name: string, type: string]> = [
  ['reason', 'TEXT'],
  ['compaction_trigger', 'TEXT'],
  ['summarizer_model', 'TEXT'],
  ['summarizer_served', 'TEXT'],
  ['summarizer_effort', 'TEXT'],
  ['pre_tokens', 'INTEGER'],
  ['post_tokens', 'INTEGER'],
  ['summarizer_tokens_in', 'INTEGER'],
  ['summarizer_tokens_out', 'INTEGER'],
  ['summarizer_chunks', 'INTEGER'],
  ['call_lines_calls', 'INTEGER'],
  ['call_lines_written', 'INTEGER'],
  ['call_lines_carried', 'INTEGER'],
  ['call_lines_carried_tokens', 'INTEGER'],
  ['call_lines_ms', 'INTEGER'],
  ['seed', 'TEXT'],
];

const addSupersededCompactionColumns = (db: Database): void => {
  const columnNames = getTableInfo(db, 'superseded_provider_sessions').map((column) => column.name);
  for (const [name, type] of SUPERSEDED_COMPACTION_COLUMNS) {
    addColumnToTableIfNotExists(db, 'superseded_provider_sessions', columnNames, name, type);
  }
};

/**
 * Adds the `forked_from_session_id` column recording where a branched session
 * came from.
 *
 * Nothing is backfilled: a session that predates forking was not forked.
 */
const addForkedFromSessionIdColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'sessions').map((column) => column.name);
  addColumnToTableIfNotExists(db, 'sessions', columnNames, 'forked_from_session_id', 'TEXT');
};

/**
 * Adds the `simple_list_at` column tagging a session for the simple chat
 * list and doubling as its sort key.
 *
 * Nothing is backfilled: a session that predates the simple list was never
 * created from it, so it stays untagged.
 */
const addSimpleListAtColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'sessions').map((column) => column.name);
  addColumnToTableIfNotExists(db, 'sessions', columnNames, 'simple_list_at', 'DATETIME');
};

/**
 * Adds the simple list's manual sort key, the chosen icon, and the two
 * completion/read timestamps the unread dot is derived from.
 *
 * `simple_list_rank` is backfilled from the tagging timestamp, which is the
 * order the simple list used before ranks existed, so rows tagged by an older
 * build keep their newest-first order instead of collapsing onto one tiebreak.
 * The backfill is guarded by `simple_list_rank IS NULL`, so re-running it can
 * never overwrite a rank a user has since dragged.
 */
const addSessionUserStateColumns = (db: Database): void => {
  const columnNames = getTableInfo(db, 'sessions').map((column) => column.name);

  addColumnToTableIfNotExists(db, 'sessions', columnNames, 'simple_list_rank', 'REAL');
  addColumnToTableIfNotExists(db, 'sessions', columnNames, 'icon', 'TEXT');
  addColumnToTableIfNotExists(db, 'sessions', columnNames, 'last_completed_at', 'TEXT');
  addColumnToTableIfNotExists(db, 'sessions', columnNames, 'last_read_at', 'TEXT');

  db.exec(`
    UPDATE sessions
    SET simple_list_rank = julianday(simple_list_at)
    WHERE simple_list_at IS NOT NULL AND simple_list_rank IS NULL
  `);
};

/**
 * Adds the simple list's folders table, and the column naming the folder a
 * chat sits in.
 *
 * Nothing is backfilled: no chat was ever in a folder.
 */
const addSimpleListFolders = (db: Database): void => {
  db.exec(SIMPLE_LIST_FOLDERS_TABLE_SCHEMA_SQL);

  const columnNames = getTableInfo(db, 'sessions').map((column) => column.name);
  addColumnToTableIfNotExists(db, 'sessions', columnNames, 'simple_list_folder_id', 'TEXT');
};

/**
 * Adds `sessions.toolsets`: the names of the tool sets a chat has switched on, as a JSON array of
 * strings (`["home"]`). The column sits on the chat's own row because the row IS the session — it is
 * deleted with the chat, and it follows the chat through a compaction or an edited first message,
 * both of which move it to a new provider id.
 *
 * Nothing is backfilled: NULL means "this chat never switched a set", which is what every existing
 * chat is, and which launches exactly as it did before the column existed. An empty list is a
 * different fact — a chat that switched a set on and off again — and is only ever written by a switch.
 */
const addSessionToolsetsColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'sessions').map((column) => column.name);
  addColumnToTableIfNotExists(db, 'sessions', columnNames, 'toolsets', 'TEXT');
};

/**
 * Adds `sessions.code_mode`: the mode a chat's current conversation was started in, Code Mode (1) or not (0). A chat keeps it between compactions: its first launch writes the answer and every later launch reads it. A compaction starts a new conversation, so its seed launch is decided by the switch again, and the swap moves that answer in (`swapped_code_mode`).
 *
 * Nothing is backfilled: NULL means no word was stored. A chat with no word that already holds a conversation reads as born off (`sessionUserStateDb.getCodeMode`), so every chat that existed before this column keeps launching without Code Mode until its next compaction; only a chat's first launch, and the launch that seeds a compaction, are decided by the switch.
 */
const addSessionCodeModeColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'sessions').map((column) => column.name);
  addColumnToTableIfNotExists(db, 'sessions', columnNames, 'code_mode', 'INTEGER');
};

/**
 * Adds `sessions.lean_context`: whether a Qwen chat's launches go through the lean-context service (1) or straight to its
 * endpoint (0). Every send that carries the composer's Lean choice writes it (`setSessionLeanContext`) and the chat's next
 * launch reads it (`claude-runtime.provider.js`); a Claude chat ignores it. Nothing is backfilled: every chat that existed
 * before reads 0, and Lean is on only once a send turns it on.
 *
 * Lean context took the composer's Plain chip's place, so Plain's remembered preference row goes in the same step.
 */
const addSessionLeanContextColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'sessions').map((column) => column.name);
  addColumnToTableIfNotExists(db, 'sessions', columnNames, 'lean_context', 'INTEGER NOT NULL DEFAULT 0');
  if (getTableInfo(db, 'user_preferences').length > 0) {
    db.prepare("DELETE FROM user_preferences WHERE preference_key = 'plainMode'").run();
  }
};

/**
 * Adds `sessions.swapped_code_mode`: the word on the other side of a compaction's swap. A compaction's seed launch writes the mode it decided for the session it starts (1 or 0; NULL when no answer could be stored); `swapToCompactedSession` trades it with `code_mode`, so the chat takes the new conversation's mode and the old conversation's word waits here for `unswapCompactedSession` to put back. No launch reads it.
 *
 * Nothing is backfilled: NULL on every existing chat, which a swap reads as "keep the chat's word".
 */
const addSessionSwappedCodeModeColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'sessions').map((column) => column.name);
  addColumnToTableIfNotExists(db, 'sessions', columnNames, 'swapped_code_mode', 'INTEGER');
};

/**
 * Adds `sessions.pinned`, and — only in the boot that actually adds the column — pins every chat the
 * simple chat list shows right now, so the operator can go through them and unpin what he does not
 * want kept.
 *
 * The pin is the guard of the sleep-time auto-close (`session-auto-close.service.ts`): a chat pinned
 * here is never closed when its host sleeps. The rollout pin has to land before that listener is
 * live, and it does by construction — this runs at boot before the server listens, the listener is
 * armed after the boot's re-adoption.
 *
 * "Exactly once" is the column's own absence, not a flag of its own: a boot that finds `pinned`
 * already there returns before the UPDATE, so a chat he unpins is never pinned again by a restart.
 * The ALTER and the UPDATE share one transaction, so a failed UPDATE cannot leave the column behind
 * with the pin undone — the next boot would read the column as present and never retry.
 *
 * The WHERE clause is the `simpleList=true` feed's own (`getRecentSessionsPage`): not archived, not in
 * an archived project, tagged for the simple list, outside the scratch roots.
 */
const addSessionPinnedColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'sessions').map((column) => column.name);
  if (columnNames.includes('pinned')) return;

  const visiblePath = visibleProjectPathSql('sessions.project_path');
  db.transaction(() => {
    addColumnToTableIfNotExists(db, 'sessions', columnNames, 'pinned', 'INTEGER NOT NULL DEFAULT 0');
    const { changes } = db
      .prepare(
        `UPDATE sessions
         SET pinned = 1
         WHERE isArchived = 0
           AND simple_list_at IS NOT NULL
           AND ${visiblePath.clause}
           AND NOT EXISTS (
             SELECT 1 FROM projects
             WHERE projects.project_path = sessions.project_path AND projects.isArchived <> 0
           )`
      )
      .run(...visiblePath.params);
    console.log(`Running migration: pinned ${changes} chat(s) shown in the simple chat list`);
  })();
};

/**
 * Adds `sessions.highlight`: the colour he marked a chat with from the simple list's menu, one of the
 * names the picker offers. NULL on every row held before the column, which is the truth: none was marked.
 * Additive only; a re-run finds the column and does nothing.
 */
const addSessionHighlightColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'sessions').map((column) => column.name);
  addColumnToTableIfNotExists(db, 'sessions', columnNames, 'highlight', 'TEXT');
};

/**
 * Adds the `model` column that records which model each session runs with.
 *
 * Left NULL for pre-existing rows on purpose: the model resolver falls back to
 * the provider-native lookup for sessions the app has never sent on, so a
 * backfilled guess would only mask the real value.
 */
const addSessionModelColumn = (db: Database): void => {
  const sessionsTableInfo = getTableInfo(db, 'sessions');
  const columnNames = sessionsTableInfo.map((column) => column.name);

  addColumnToTableIfNotExists(db, 'sessions', columnNames, 'model', 'TEXT');
};

/**
 * Adds the `effort` column that records a session's reasoning-effort choice.
 *
 * Existing rows stay NULL so clients can continue falling back to their
 * per-provider preference until the user selects an effort or sends a turn.
 */
const addSessionEffortColumn = (db: Database): void => {
  const sessionsTableInfo = getTableInfo(db, 'sessions');
  const columnNames = sessionsTableInfo.map((column) => column.name);

  addColumnToTableIfNotExists(db, 'sessions', columnNames, 'effort', 'TEXT');
};

/**
 * Adds the `name_given` column: `1` when a person gave the chat its name, `0` when anything else did.
 *
 * `custom_name` alone cannot tell "Live mode" typed by him from "Live mode" proposed by the namer,
 * and a name he typed is never replaced. Existing rows take `0`: no name on disk today is known to be
 * his, so the namer may still replace an unsayable one at the chat's next turn, and the first
 * rename after this lands marks it.
 */
const addSessionNameGivenColumn = (db: Database): void => {
  const sessionsTableInfo = getTableInfo(db, 'sessions');
  const columnNames = sessionsTableInfo.map((column) => column.name);

  addColumnToTableIfNotExists(db, 'sessions', columnNames, 'name_given', 'INTEGER NOT NULL DEFAULT 0');
};

/**
 * Adds `relayed_sends.message_uuid`: the transcript uuid of the user row a relayed brief became.
 *
 * A turn Kaylee starts stamps its message with a uuid the CLI keeps as the row's own, so the history mark follows the row
 * instead of its words (`session-relayed-sends.ts`). NULL for every send recorded before this column and for a steer,
 * whose persisted row is a queued-command attachment: those keep the text rule.
 */
const addRelayedSendMessageUuidColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'relayed_sends').map((column) => column.name);

  addColumnToTableIfNotExists(db, 'relayed_sends', columnNames, 'message_uuid', 'TEXT');
};

/**
 * Adds `followups.closed_for`: what finished and closed the item — `<feature>`, `<feature>/<task key>` or `epic:<epic>`.
 *
 * `followups-schema.ts` carries the column for a fresh database; a database that already has the table gets it here.
 * NULL for every item closed by a person, a chat, or not at all.
 */
const addFollowupsClosedForColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'followups').map((column) => column.name);

  addColumnToTableIfNotExists(db, 'followups', columnNames, 'closed_for', 'TEXT');
};

/**
 * Adds `companion_state.pending_json`: the one action Kaylee has prepared and he has not yet spoken for,
 * as the wire's `CompanionPendingAction` plus the server-only `pin` the prepare took (the ask and its lock
 * token, the chain, the follow-up, the open's target). NULL for none, which is every row before this column.
 */
const addCompanionPendingColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'companion_state').map((column) => column.name);

  addColumnToTableIfNotExists(db, 'companion_state', columnNames, 'pending_json', 'TEXT');
};

/**
 * Adds `companion_state.memory_forget_line`: the id of the `companion_log` line of his that the last `forget` of her memory used, or
 * NULL before any has. It is how one word of his forgets at most five memories: a forget must be given a line with a greater id,
 * so "forget everything" cannot empty her bank five at a time. It holds a log id and never a memory (CloudCLI stores none of her
 * memory, ruling 1). Clear leaves it: log ids are AUTOINCREMENT and never reused, so a value from before a Clear stays a true lower
 * bound, and a line he says after the Clear always has a greater id.
 */
const addCompanionMemoryForgetLineColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'companion_state').map((column) => column.name);

  addColumnToTableIfNotExists(db, 'companion_state', columnNames, 'memory_forget_line', 'INTEGER');
};

/**
 * Adds the three columns of an account's own photo to `companion_state`: `face_id`, the face made from his photo (NULL while he has none);
 * `face_pending_id`, the face being made from his upload, which a restart resumes; and `face_error`, the sentence of the last
 * bake that failed. All NULL for every row before these columns, which is no photo of his with nothing being made. Clear leaves
 * them (`clearAccount` names only the conversation's columns): Clear wipes her memory, not her look.
 */
const addCompanionFaceColumns = (db: Database): void => {
  const columnNames = getTableInfo(db, 'companion_state').map((column) => column.name);

  addColumnToTableIfNotExists(db, 'companion_state', columnNames, 'face_id', 'TEXT');
  addColumnToTableIfNotExists(db, 'companion_state', columnNames, 'face_pending_id', 'TEXT');
  addColumnToTableIfNotExists(db, 'companion_state', columnNames, 'face_error', 'TEXT');
};

/**
 * Adds `companion_state.avatar`: the look he picked in Settings, a house avatar's key or `own` (his photo), NULL until he picks, which reads as the
 * house's first look. It is one column and not a setting of hers because it decides which face the face service answers, and so it lives with the
 * face's three columns; Clear leaves it too. Only when the column is just added, one UPDATE keeps what an account already wears: before
 * the column, an account holding a face (`face_id`) wore it, so its pick is `own`; every other row stays NULL and stays on the house's first look.
 * The literal is the face module's `OWN_AVATAR_KEY`, which a database migration may not import.
 */
const addCompanionAvatarColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'companion_state').map((column) => column.name);
  if (columnNames.includes('avatar')) return;

  addColumnToTableIfNotExists(db, 'companion_state', columnNames, 'avatar', 'TEXT');
  db.prepare("UPDATE companion_state SET avatar = 'own' WHERE face_id IS NOT NULL").run();
};

/**
 * Adds the three columns of a card's shape to `companion_notes`: `kind` (what the card is: `note`, `list`, `diff`, `plan` or `page`),
 * `ref_json` (what it is about, as the wire's `CompanionNoteRef`, or NULL for nothing) and `pinned` (1 when he pinned it). Every
 * card held before these columns reads, truthfully, as a note about nothing, unpinned: the defaults say so, so no backfill is run.
 */
const addCompanionNoteShapeColumns = (db: Database): void => {
  const columnNames = getTableInfo(db, 'companion_notes').map((column) => column.name);

  addColumnToTableIfNotExists(db, 'companion_notes', columnNames, 'kind', "TEXT NOT NULL DEFAULT 'note'");
  addColumnToTableIfNotExists(db, 'companion_notes', columnNames, 'ref_json', 'TEXT');
  addColumnToTableIfNotExists(db, 'companion_notes', columnNames, 'pinned', 'INTEGER NOT NULL DEFAULT 0');
};

/**
 * Adds `notes.client_key` — the idempotency key a note's creating request carried — and the unique index that
 * lets a repeated key answer with the note it already made. NULL on every row held before the column, which is
 * the truth: none of them was made under a key, and the partial index leaves NULLs alone, so no backfill runs.
 * Additive only; a re-run finds the column and the index and does nothing.
 */
const addNotesClientKeyColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'notes').map((column) => column.name);
  addColumnToTableIfNotExists(db, 'notes', columnNames, 'client_key', 'TEXT');
  db.exec(NOTES_CLIENT_KEY_INDEX_SQL);
};

/**
 * Adds `companion_actions.armed_from`: when the action's ceremony began. A prepare that re-arms an action which lapsed (the same
 * action on the same target) carries the first prepare's stamp here, so her read-back from before the lapse
 * still counts. NULL means the ceremony began at the row's own `prepared_at`, which is every row before this column.
 *
 * The same release ends the old ceremony's standing cards, once, with the column: a pending action stored before it has no
 * `armedFrom` (and may be an `open`, which has no pending action now), so the store would drop it with a warning at every read of the
 * state. Each such card was a five-minute wait; its row ends `cancelled` with the sentence that says why, and the state forgets it.
 * A row a take has claimed (a firing line written) is left to the take, or to the next prepare's orphan sweep.
 */
const addCompanionActionArmedFromColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'companion_actions').map((column) => column.name);
  if (columnNames.includes('armed_from')) return;

  addColumnToTableIfNotExists(db, 'companion_actions', columnNames, 'armed_from', 'TEXT');
  db.prepare(
    `UPDATE companion_actions SET ended_at = ?, outcome = 'cancelled', answer = ?
     WHERE outcome IS NULL AND said_log_id IS NULL`
  ).run(new Date().toISOString(), 'How an action waits for his word changed while this waited; it was taken off his panel and nothing was done.');
  db.prepare('UPDATE companion_state SET pending_json = NULL WHERE pending_json IS NOT NULL').run();
};

/**
 * Adds `companion_state.unanswered_json`: the messages of his that no turn of Kaylee's has answered yet, as a list of
 * `{ uuid, body, via, at }` (his raw words and how they came), written when one is pushed and read by the next process, which
 * says them to her again. NULL for none, which is every row before this column.
 */
const addCompanionUnansweredColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'companion_state').map((column) => column.name);

  addColumnToTableIfNotExists(db, 'companion_state', columnNames, 'unanswered_json', 'TEXT');
};

/**
 * Adds `companion_state.session_shape`: the fingerprint of Kaylee's tools and system prompt as they were when `provider_session_id`
 * began (`companion-shape.ts`), written with the id and nulled with it. The CLI records a conversation's tools and prompt once and
 * keeps them on every resume, so a conversation is resumed only when this equals the launch's own; a session id held with no shape
 * (every one from before this column) is refused once and she starts fresh. NULL for none, which is every row before this column.
 */
const addCompanionSessionShapeColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'companion_state').map((column) => column.name);

  addColumnToTableIfNotExists(db, 'companion_state', columnNames, 'session_shape', 'TEXT');
};

/**
 * Adds `companion_state.handover`: the short account of the conversation Kaylee's tools or prompt made her drop, written before her
 * fresh start and read by the first message assembled after it (`companion/session/companion-handover.ts`), which carries it once;
 * the column is emptied when the launch that was handed that message reports `init`. It sits on the row so a crash between the summary
 * and that message, or a launch that fails before `init`, does not lose it. NULL for none, which
 * is every row before this column and every row between handovers.
 */
const addCompanionHandoverColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'companion_state').map((column) => column.name);

  addColumnToTableIfNotExists(db, 'companion_state', columnNames, 'handover', 'TEXT');
};

/**
 * Adds `companion_state.context_json`: how full Kaylee's conversation was at her CLI's last count (`CompanionContext` as JSON), which her
 * core wears as its inner ring. It sits on the row so a restart, which leaves her asleep, still shows the conversation she will resume;
 * it is nulled with `provider_session_id` and by Clear. NULL for none, which is every row before this column: the ring then shows its
 * track until her next count.
 */
const addCompanionContextColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'companion_state').map((column) => column.name);

  addColumnToTableIfNotExists(db, 'companion_state', columnNames, 'context_json', 'TEXT');
};

/**
 * Adds `companion_log.attachments_json`: the files he attached to a typed line, as the wire's `CompanionAttachment[]` JSON — each one's
 * upload-store path, his name for it, the size and type read from the stored file and what she can do with it (`opens`), decided once at
 * the door. The records only, never the bytes: the files stay in the upload store, and her reader opens exactly the files named on the
 * lines the log still holds (`companion/tools/read-tools.ts`). NULL for none, which is every row before this column and every line that
 * carries no file.
 */
const addCompanionLogAttachmentsColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'companion_log').map((column) => column.name);

  addColumnToTableIfNotExists(db, 'companion_log', columnNames, 'attachments_json', 'TEXT');
};

/**
 * Adds the `permission_mode` column that records the permission mode a session last ran under.
 *
 * Recorded beside `model` and `effort` on every send, so a send the companion relays can run in
 * the mode the chat's own composer last used. Left NULL for pre-existing rows: a chat nobody has
 * sent on since this column landed has no recorded mode, and `latestPermissionMode` skips NULLs.
 */
const addSessionPermissionModeColumn = (db: Database): void => {
  const sessionsTableInfo = getTableInfo(db, 'sessions');
  const columnNames = sessionsTableInfo.map((column) => column.name);

  addColumnToTableIfNotExists(db, 'sessions', columnNames, 'permission_mode', 'TEXT');
};

/**
 * Adds the `context_window` column: the context window, in tokens, the Claude SDK last reported for the model a session ran on (a
 * turn's `result.modelUsage[model].contextWindow`). It was process memory alone, so after a restart every Claude chat's context was
 * measured against the CONTEXT_WINDOW fallback until its next turn, and a 1M chat read as over full. Left NULL for pre-existing rows:
 * until a turn reports one, the window the session's recorded model names stands in (`provider-token-usage.service.ts`).
 */
const addSessionContextWindowColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'sessions').map((column) => column.name);

  addColumnToTableIfNotExists(db, 'sessions', columnNames, 'context_window', 'INTEGER');
};

/**
 * Drops `session_drafts.last_claimed_queue_id`, a column nothing reads or writes. `SESSION_DRAFTS_TABLE_SCHEMA_SQL`
 * no longer declares it, so a fresh database never has it; this is the half that reaches a database already on disk.
 * SQLite refuses to drop a column that an index, trigger or view names (none does), and an unread column is no reason
 * to stop the server booting, so a refusal is logged and the column stays until the next boot tries again.
 */
const dropLastClaimedQueueIdColumn = (db: Database): void => {
  const columnNames = getTableInfo(db, 'session_drafts').map((column) => column.name);
  if (!columnNames.includes('last_claimed_queue_id')) {
    return;
  }

  console.log('Running migration: Dropping last_claimed_queue_id column from session_drafts table');
  try {
    db.exec('ALTER TABLE session_drafts DROP COLUMN last_claimed_queue_id');
  } catch (dropError) {
    console.error(
      'Could not drop session_drafts.last_claimed_queue_id; leaving the unread column in place:',
      dropError instanceof Error ? dropError.message : dropError,
    );
  }
};

const ensureProjectsForSessionPaths = (db: Database): void => {
  if (!tableExists(db, 'sessions')) {
    return;
  }

  db.exec(`
    INSERT INTO projects (project_id, project_path, custom_project_name, isStarred, isArchived)
    SELECT
      ${SQLITE_UUID_SQL},
      project_path,
      NULL,
      0,
      0
    FROM sessions
    WHERE project_path IS NOT NULL AND trim(project_path) <> ''
    ON CONFLICT(project_path) DO NOTHING
  `);
};

/**
 * Adds `tags` to a `cron_jobs` table already on disk: a JSON array of short words saying what a
 * job is FOR at a glance (`cleanup`, `backup`). `CRON_JOBS_TABLE_SCHEMA_SQL` is `IF NOT EXISTS`,
 * so its declaration reaches only a fresh database; this is the half that reaches the live one.
 * Existing rows take `'[]'` — no tags, which is what they had.
 */
const migrateCronJobsColumns = (db: Database): void => {
  if (!tableExists(db, 'cron_jobs')) {
    return;
  }

  const columnNames = getTableInfo(db, 'cron_jobs').map((column) => column.name);
  addColumnToTableIfNotExists(db, 'cron_jobs', columnNames, 'tags', "TEXT NOT NULL DEFAULT '[]'");
};

export const runMigrations = (db: Database) => {
  try {
    const usersTableInfo = db.prepare('PRAGMA table_info(users)').all() as { name: string }[];
    const userColumnNames = usersTableInfo.map((column) => column.name);

    addColumnToTableIfNotExists(db, 'users', userColumnNames, 'git_name', 'TEXT');
    addColumnToTableIfNotExists(db, 'users', userColumnNames, 'git_email', 'TEXT');
    addColumnToTableIfNotExists(
      db,
      'users',
      userColumnNames,
      'has_completed_onboarding',
      'BOOLEAN DEFAULT 0'
    );

    db.exec(APP_CONFIG_TABLE_SCHEMA_SQL);
    db.exec(USER_NOTIFICATION_PREFERENCES_TABLE_SCHEMA_SQL);
    db.exec(VAPID_KEYS_TABLE_SCHEMA_SQL);
    db.exec(PUSH_SUBSCRIPTIONS_TABLE_SCHEMA_SQL);
    db.exec('CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_id ON push_subscriptions(user_id)');
    db.exec(NOTIFICATION_CHANNEL_ENDPOINTS_TABLE_SCHEMA_SQL);
    db.exec('CREATE INDEX IF NOT EXISTS idx_notification_channel_endpoints_user_channel ON notification_channel_endpoints(user_id, channel)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_notification_channel_endpoints_enabled ON notification_channel_endpoints(enabled)');
    db.exec(PROVIDER_MODELS_TABLE_SCHEMA_SQL);
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_provider_models_provider_order
      ON provider_models(provider, sort_order, id)
    `);
    db.exec(USER_PREFERENCES_TABLE_SCHEMA_SQL);
    db.exec(SESSION_DRAFTS_TABLE_SCHEMA_SQL);
    dropLastClaimedQueueIdColumn(db);
    db.exec(SUPERSEDED_PROVIDER_SESSIONS_TABLE_SCHEMA_SQL);
    addSupersededTranscriptPathColumn(db);
    addSupersededCompactionColumns(db);

    db.exec(PROJECTS_TABLE_SCHEMA_SQL);
    rebuildProjectsTableWithPrimaryKeySchema(db);

    migrateLegacyWorkspaceTableIntoProjects(db);
    rebuildSessionsTableWithProjectSchema(db);
    migrateLegacySessionNames(db);
    addProviderSessionIdMapping(db);
    addSessionModelColumn(db);
    addSessionEffortColumn(db);
    addSessionNameGivenColumn(db);
    addSessionPermissionModeColumn(db);
    addSessionContextWindowColumn(db);
    addForkedFromSessionIdColumn(db);
    addSimpleListAtColumn(db);
    addSessionUserStateColumns(db);
    addSimpleListFolders(db);
    addSessionToolsetsColumn(db);
    addSessionCodeModeColumn(db);
    addSessionSwappedCodeModeColumn(db);
    addSessionLeanContextColumn(db);
    ensureProjectsForSessionPaths(db);
    // After the project rows exist: the rollout pin reads a chat's project to tell the feed's chats from the rest.
    addSessionPinnedColumn(db);
    addSessionHighlightColumn(db);
    db.exec(SCHEDULED_MESSAGES_TABLE_SCHEMA_SQL);
    // The cron registry: what the box schedules, and one row per sync that read it. Neither
    // table references another, so they sit here rather than behind any rebuild above.
    db.exec(CRON_JOBS_TABLE_SCHEMA_SQL);
    migrateCronJobsColumns(db);
    db.exec(CRON_SYNC_RUNS_TABLE_SCHEMA_SQL);
    // After the projects rebuild above: the boards table references projects(project_id).
    db.exec(KANBAN_SCHEMA_SQL);
    migrateKanbanBoardRepos(db);
    migrateKanbanBoardDetector(db);
    // A card's arrival in Done and its changelog line: two added columns, and done_at filled once for cards already done.
    migrateKanbanCardDoneColumns(db);
    // After the board's own script and its added columns, the columns and table nothing reads any more are dropped, once, after a dated copy of the database.
    purgeRetiredBoardSchema(db);
    // The memory lane's own table, in its own script — it is not a board table, so it is not in
    // KANBAN_SCHEMA_SQL above. It sits here, after the projects rebuild, for the same reason the
    // board's script does: nothing in this lane references `projects`.
    db.exec(MEMORY_SCHEMA_SQL);
    migrateProvenanceColumnToLegacyId(db);
    migrateMemoryWithdrawnBy(db);
    // After every board rebuild above, so no rebuild drops the column or its index: the intake door's idempotency key.
    migrateKanbanCardClientKey(db);
    // After every board rebuild too: a question's recommended answer and why.
    migrateKanbanQuestionAdvice(db);
    // The notes table, in its own script: one account's cards, not a board's and not a preference
    // document. It sits after the projects rebuild while referencing `users` alone.
    db.exec(NOTES_SCHEMA_SQL);
    addNotesClientKeyColumn(db);
    // The followups table: a chat's own next steps and known gaps. It references `sessions` (its
    // cascade is what removes a deleted chat's items) and `users`, both of which exist by here.
    db.exec(FOLLOWUPS_SCHEMA_SQL);
    addFollowupsClosedForColumn(db);
    // CloudCLI's own Gemini meter: the count of every request to Google and the switch per feature. Both reference
    // `users` alone, which exists by here.
    db.exec(GEMINI_METER_SCHEMA_SQL);
    // The session panel's table: what a chat has put on its panel, a row for each version. It references `sessions`
    // and `users` as the followups table does, for the same cascade.
    db.exec(SESSION_PANEL_SCHEMA_SQL);
    // The companion's tables: Kaylee's per-account state, exchange, cards and record of actions (each
    // cascading from `users`), and the briefs she has relayed into chats (cascading from `sessions`,
    // which exists by here with its `permission_mode` column).
    db.exec(COMPANION_SCHEMA_SQL);
    addRelayedSendMessageUuidColumn(db);
    addCompanionPendingColumn(db);
    addCompanionMemoryForgetLineColumn(db);
    addCompanionFaceColumns(db);
    addCompanionAvatarColumn(db);
    addCompanionUnansweredColumn(db);
    addCompanionSessionShapeColumn(db);
    addCompanionHandoverColumn(db);
    addCompanionContextColumn(db);
    addCompanionActionArmedFromColumn(db);
    addCompanionNoteShapeColumns(db);
    addCompanionLogAttachmentsColumn(db);
    // What the house told each account, kept: one row per notification the orchestrator was handed, written at
    // the listener seam. It references `users` alone, so it sits beside the companion's script, which reads it.
    db.exec(NOTIFICATION_HISTORY_SCHEMA_SQL);

    db.exec('CREATE INDEX IF NOT EXISTS idx_session_ids_lookup ON sessions(session_id)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_sessions_provider_session_id ON sessions(provider_session_id)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_sessions_project_path ON sessions(project_path)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_sessions_forked_from ON sessions(forked_from_session_id)');
    // The due-message poll runs on a timer; without this it table-scans.
    db.exec('CREATE INDEX IF NOT EXISTS idx_scheduled_messages_due ON scheduled_messages(status, scheduled_for)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_scheduled_messages_session ON scheduled_messages(session_id)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_sessions_is_archived ON sessions(isArchived)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_sessions_simple_list_at ON sessions(simple_list_at)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_sessions_simple_list_rank ON sessions(simple_list_rank)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_sessions_simple_list_folder ON sessions(simple_list_folder_id)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_projects_is_starred ON projects(isStarred)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_projects_is_archived ON projects(isArchived)');

    db.exec('DROP INDEX IF EXISTS idx_session_names_lookup');
    db.exec('DROP INDEX IF EXISTS idx_sessions_workspace_path');
    db.exec('DROP INDEX IF EXISTS idx_workspace_original_paths_is_starred');
    db.exec('DROP INDEX IF EXISTS idx_workspace_original_paths_workspace_id');

    if (tableExists(db, 'workspace_original_paths')) {
      console.log('Running migration: Dropping legacy workspace_original_paths table');
      db.exec('DROP TABLE workspace_original_paths');
    }

    db.exec(LAST_SCANNED_AT_SQL);
    console.log('Database migrations completed successfully');
  } catch (error: any) {
    console.error('Error running migrations:', error.message);
    throw error;
  }
};
