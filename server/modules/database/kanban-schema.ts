/**
 * The Kanban board's tables, as one idempotent DDL script.
 *
 * The only consumer is `runMigrations` in `migrations.ts`, which execs this
 * beside the other table scripts. Every statement is `IF NOT EXISTS`, so a
 * re-run on an existing database is a no-op — that, and not a version
 * counter, is what makes the migration safe to run at every boot.
 *
 * THE CONSEQUENCE OF THAT NO-OP IS THE TRAP: once a database has these
 * tables, editing a column here changes NOTHING on it. Adding, renaming or
 * retyping a column later therefore needs an explicit `ALTER TABLE` — write
 * it as an explicit `ALTER TABLE` in a migration (`addColumnToTableIfNotExists`
 * / `dropColumnIfExists` in `migrations-columns.ts`, called from `migrations.ts`
 * or a sibling such as `migrations-board-dispatch.ts`) — not by editing a
 * declaration below. A bare edit to a
 * table body still passes every scratch-database check (the scratch file is
 * created empty, so it builds the new shape) and fails only on a real
 * database that already has the old one, as a runtime error in a later phase.
 *
 * The PROVENANCE COLUMN is `NULL UNIQUE` on purpose, and nullable on every
 * table: SQLite permits many NULLs under one UNIQUE constraint, so locally
 * created rows (no imported ancestor) sit beside imported ones while an
 * upsert's `ON CONFLICT` still keys cleanly on the rows that carry one. A
 * UNIQUE constraint already builds the index for it, so no separate index on
 * it is declared below.
 */
export const KANBAN_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS kanban_boards (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    project_id TEXT NULL REFERENCES projects(project_id) ON DELETE SET NULL,
    autonomy INTEGER NOT NULL DEFAULT 0,
    repos TEXT NOT NULL DEFAULT '[]',
    detector TEXT NULL,
    sort_order REAL NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    legacy_id TEXT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS kanban_cards (
    id TEXT PRIMARY KEY NOT NULL,
    board_id TEXT NOT NULL REFERENCES kanban_boards(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'not_ready'
        CHECK (status IN ('not_ready', 'todo', 'questions', 'active', 'done')),
    priority TEXT NOT NULL DEFAULT 'medium'
        CHECK (priority IN ('low', 'medium', 'high')),
    description TEXT NOT NULL DEFAULT '',
    closing_remarks TEXT NOT NULL DEFAULT '',
    plan TEXT NULL,
    body TEXT NOT NULL DEFAULT '',
    archived INTEGER NOT NULL DEFAULT 0,
    sort_order REAL NOT NULL DEFAULT 0,
    build_tokens_in INTEGER NOT NULL DEFAULT 0,
    build_tokens_out INTEGER NOT NULL DEFAULT 0,
    build_tokens_cache_read INTEGER NOT NULL DEFAULT 0,
    build_tokens_cache_create INTEGER NOT NULL DEFAULT 0,
    done_at TEXT NULL,
    changelog TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    legacy_id TEXT NULL UNIQUE,
    -- The Idempotency-Key the intake request that filed the card carried, or NULL (every other card).
    -- Added to older databases by migrations-kanban-intake-key.ts; see KANBAN_CARDS_CLIENT_KEY_INDEX_SQL.
    client_key TEXT NULL
);

CREATE TABLE IF NOT EXISTS kanban_card_tags (
    card_id TEXT NOT NULL REFERENCES kanban_cards(id) ON DELETE CASCADE,
    tag TEXT NOT NULL,
    PRIMARY KEY (card_id, tag)
);

CREATE TABLE IF NOT EXISTS kanban_questions (
    id TEXT PRIMARY KEY NOT NULL,
    card_id TEXT NOT NULL REFERENCES kanban_cards(id) ON DELETE CASCADE,
    text TEXT NOT NULL DEFAULT '',
    multi INTEGER NOT NULL DEFAULT 0,
    options TEXT NOT NULL DEFAULT '[]',
    selected TEXT NOT NULL DEFAULT '[]',
    other_on INTEGER NOT NULL DEFAULT 0,
    other TEXT NOT NULL DEFAULT '',
    answered INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    answered_at TEXT NULL,
    legacy_id TEXT NULL UNIQUE,
    -- The answer the asker recommends (one of options, or the answer in words) and why, in plain words; '' on a
    -- question asked before a recommendation was owed. Added to older databases by migrations-kanban-question-advice.ts.
    recommended TEXT NOT NULL DEFAULT '',
    why TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS kanban_issues (
    id TEXT PRIMARY KEY NOT NULL,
    card_id TEXT NOT NULL REFERENCES kanban_cards(id) ON DELETE CASCADE,
    text TEXT NOT NULL DEFAULT '',
    resolved INTEGER NOT NULL DEFAULT 0,
    filed_at TEXT NOT NULL,
    resolved_at TEXT NULL,
    resolved_by TEXT NULL,
    legacy_id TEXT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS kanban_decisions (
    id TEXT PRIMARY KEY NOT NULL,
    card_id TEXT NULL REFERENCES kanban_cards(id) ON DELETE SET NULL,
    question_id TEXT NULL,
    question TEXT NOT NULL DEFAULT '',
    choice TEXT NOT NULL DEFAULT '[]',
    tags TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    legacy_id TEXT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS kanban_checklist_items (
    id TEXT PRIMARY KEY NOT NULL,
    card_id TEXT NOT NULL REFERENCES kanban_cards(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'active', 'done')),
    sort_order INTEGER NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    done_at TEXT NULL,
    legacy_id TEXT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS kanban_attachments (
    id TEXT PRIMARY KEY NOT NULL,
    card_id TEXT NOT NULL REFERENCES kanban_cards(id) ON DELETE CASCADE,
    filename TEXT NOT NULL DEFAULT '',
    mime TEXT NOT NULL DEFAULT '',
    size INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    legacy_id TEXT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS kanban_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    kind TEXT NOT NULL,
    board_id TEXT NULL,
    card_id TEXT NULL,
    actor TEXT NOT NULL DEFAULT 'operator',
    payload TEXT NOT NULL DEFAULT '{}',
    legacy_id TEXT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS kanban_settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS kanban_id_seq (
    prefix TEXT PRIMARY KEY NOT NULL,
    next INTEGER NOT NULL DEFAULT 0
);

-- The lesson store: what a build learned, staged for a person's review before any later session
-- reads it back. card_id is ON DELETE SET NULL, never CASCADE — a lesson OUTLIVES the card it was
-- learned on, and the pointer to a deleted card simply goes NULL. The provenance column carries the
-- id of the row this one was imported from, like every other imported table here.
-- There is NO CHECK on status, kind or trigger: the lesson vocabulary has grown a value twice, and
-- a CHECK would fail a whole import transaction on a value it forbids. The doors validate instead.
CREATE TABLE IF NOT EXISTS kanban_lessons (
    id TEXT PRIMARY KEY NOT NULL,
    card_id TEXT NULL REFERENCES kanban_cards(id) ON DELETE SET NULL,
    name TEXT NOT NULL DEFAULT '',
    summary TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    trigger TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'note',
    tags TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'staged',
    source TEXT NOT NULL DEFAULT 'learn',
    draft_path TEXT NULL,
    created_at TEXT NOT NULL,
    reviewed_at TEXT NULL,
    legacy_id TEXT NULL UNIQUE
);

CREATE INDEX IF NOT EXISTS ix_kanban_cards_board_status ON kanban_cards(board_id, status, sort_order);
CREATE INDEX IF NOT EXISTS ix_kanban_cards_board_updated ON kanban_cards(board_id, status, updated_at);
CREATE INDEX IF NOT EXISTS ix_kanban_card_tags_tag ON kanban_card_tags(tag);
CREATE INDEX IF NOT EXISTS ix_kanban_questions_card ON kanban_questions(card_id);
CREATE INDEX IF NOT EXISTS ix_kanban_issues_card ON kanban_issues(card_id);
CREATE INDEX IF NOT EXISTS ix_kanban_decisions_card ON kanban_decisions(card_id);
CREATE INDEX IF NOT EXISTS ix_kanban_checklist_card ON kanban_checklist_items(card_id);
CREATE INDEX IF NOT EXISTS ix_kanban_attachments_card ON kanban_attachments(card_id);
CREATE INDEX IF NOT EXISTS ix_kanban_events_board ON kanban_events(board_id, id);
-- A card's own history read: its creating event (who filed it) and its newest move into Done. Without this every such read scans the whole log.
CREATE INDEX IF NOT EXISTS ix_kanban_events_card ON kanban_events(card_id, id);
-- The lesson index read is always "this status, newest first"; the whole index read is this one index.
CREATE INDEX IF NOT EXISTS ix_kanban_lessons_status ON kanban_lessons(status, created_at);
`;

/**
 * Makes a resent intake report answer with the card it already filed: one card per `(board_id, client_key)`.
 *
 * Not in `KANBAN_SCHEMA_SQL` above: that script runs before `migrateKanbanCardClientKey` has added
 * `client_key` to a database that already holds the table, and an index on a missing column fails the boot.
 * PARTIAL, so every keyless card (the panel's, dispatch's, every row from before the column) sits outside it.
 * Scoped to the board: one key sent to two boards files a card on each.
 */
export const KANBAN_CARDS_CLIENT_KEY_INDEX_SQL = `
CREATE UNIQUE INDEX IF NOT EXISTS ux_kanban_cards_board_client_key ON kanban_cards(board_id, client_key) WHERE client_key IS NOT NULL;
`;
