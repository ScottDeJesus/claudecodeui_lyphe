import { getConnection } from '@/modules/database/connection.js';
import { followupsDb } from '@/modules/database/repositories/followups.db.js';
import { sessionPanelDb } from '@/modules/database/repositories/session-panel.db.js';
import { projectsDb } from '@/modules/database/repositories/projects.db.js';
import { announceSessionArchiveChanged, announceSessionsDeleted } from '@/modules/database/repositories/session-deletion.js';
import { SESSION_UNREAD_SQL } from '@/modules/database/repositories/session-user-state.db.js';
import { NEXT_TOP_SIMPLE_LIST_RANK_SQL } from '@/modules/database/repositories/simple-list-ladder.db.js';
import { normalizeProjectPath } from '@/shared/utils.js';
import { visibleProjectPathSql } from '@/shared/hidden-project-paths.js';

type SessionRow = {
  session_id: string;
  provider: string;
  provider_session_id: string | null;
  project_path: string | null;
  jsonl_path: string | null;
  custom_name: string | null;
  /** `1` when a person gave the chat its name (the sidebar rename), `0` when anything else did. */
  name_given: number;
  /** Model this session runs with; NULL until the app records one for it. */
  model: string | null;
  /** Reasoning effort this session runs with; NULL until the app records one. */
  effort: string | null;
  /** Permission mode this session's last send ran under; NULL until the app records one. */
  permission_mode: string | null;
  /** Lean context: `1` on, `0` off, NULL until a send records the chat's word. */
  lean: number | null;
  /** Lean context's Drop thinking: `1` on, `0` off, NULL until a send records the chat's word. */
  lean_drop_thinking: number | null;
  /** The app session this one was branched from; NULL unless it is a fork. */
  forked_from_session_id: string | null;
  /** Set when this session was created from the simple chat list. NULL = not tagged. */
  simple_list_at: string | null;
  /** The simple list's manual sort key: a higher value sits nearer the top. NULL = not tagged. */
  simple_list_rank: number | null;
  /** The kebab-case icon name chosen for this chat. NULL = render the default. */
  icon: string | null;
  /** When this session's last run finished, ISO-8601 UTC. NULL until one has finished. */
  last_completed_at: string | null;
  /** When this session was last on screen, ISO-8601 UTC. NULL until it has been once. */
  last_read_at: string | null;
  /** `1` while a person has pinned the chat: it sorts first in every list and the sleep-time auto-close leaves it open. */
  pinned: number;
  /** The colour he marked this chat with in the simple list. NULL = no mark. */
  highlight: string | null;
  /** Present only on rows read through `getRecentSessionsPage`, as `1`/`0`. */
  unread?: number;
  isArchived: number;
  created_at: string;
  updated_at: string;
};

type RecentSessionsPage = {
  sessions: SessionRow[];
  total: number;
};

const SESSION_ROW_COLUMNS =
  'session_id, provider, provider_session_id, project_path, jsonl_path, custom_name, name_given, model, effort, permission_mode, lean, lean_drop_thinking, forked_from_session_id, simple_list_at, simple_list_rank, icon, last_completed_at, last_read_at, pinned, highlight, isArchived, created_at, updated_at';

/**
 * The same list, addressed to the `sessions` table, for the queries that join `projects` — both
 * tables carry a `project_path`, so an unqualified one is ambiguous there. Derived rather than
 * written out, so the two can never drift apart.
 */
const SESSIONS_ROW_COLUMNS = SESSION_ROW_COLUMNS.split(', ').map((column) => `sessions.${column}`).join(', ');

const SQLITE_UTC_TIMESTAMP_REGEX = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

function normalizeTimestamp(value?: string): string | null {
  if (!value) return null;

  // SQLite CURRENT_TIMESTAMP is stored as UTC without a timezone suffix.
  // Normalize it here so every session reader returns canonical ISO strings
  // and the sidebar never interprets fresh rows as local-time "hours old".
  const normalizedValue = SQLITE_UTC_TIMESTAMP_REGEX.test(value)
    ? `${value.replace(' ', 'T')}Z`
    : value;

  const parsed = new Date(normalizedValue);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed.toISOString();
}

function normalizeSessionRow<T extends SessionRow | null | undefined>(row: T): T {
  if (!row) {
    return row;
  }

  return {
    ...row,
    created_at: normalizeTimestamp(row.created_at) ?? row.created_at,
    updated_at: normalizeTimestamp(row.updated_at) ?? row.updated_at,
  };
}

function normalizeSessionRows(rows: SessionRow[]): SessionRow[] {
  return rows.map((row) => normalizeSessionRow(row) as SessionRow);
}

function normalizeProjectPathForProvider(provider: string, projectPath: string): string {
  void provider;
  return normalizeProjectPath(projectPath);
}

export const sessionsDb = {
  /**
   * Upserts one session row discovered on disk by a provider synchronizer.
   *
   * The given id is the provider-native session id. Rows are keyed by
   * `provider_session_id` so a session that was first created by the app
   * (with an app-allocated `session_id`) is updated in place once its
   * transcript shows up on disk, instead of producing a duplicate row. An
   * app-created row keeps its existing name; synchronizer names only update
   * rows that were themselves created by indexing provider storage.
   */
  createSession(
    providerSessionId: string,
    provider: string,
    projectPath: string,
    customName?: string,
    createdAt?: string,
    updatedAt?: string,
    jsonlPath?: string | null
  ): string {
    const db = getConnection();
    const createdAtValue = normalizeTimestamp(createdAt);
    const updatedAtValue = normalizeTimestamp(updatedAt);
    const normalizedProjectPath = normalizeProjectPathForProvider(provider, projectPath);

    // First, ensure the project path is recorded in the projects table,
    // since it's a foreign key in the sessions table.
    projectsDb.createProjectPath(normalizedProjectPath);

    const existing = db
      .prepare(
        `SELECT session_id FROM sessions
         WHERE provider_session_id = ? AND provider = ?
         LIMIT 1`
      )
      .get(providerSessionId, provider) as { session_id: string } | undefined;

    if (existing) {
      db.prepare(
        `UPDATE sessions SET
           provider = ?,
           updated_at = COALESCE(?, CURRENT_TIMESTAMP),
           project_path = ?,
           jsonl_path = ?,
           isArchived = CASE WHEN ? IS NULL OR julianday(?) > julianday(updated_at) THEN 0 ELSE isArchived END,
           custom_name = CASE
             WHEN session_id <> provider_session_id AND custom_name IS NOT NULL THEN custom_name
             ELSE COALESCE(?, custom_name)
           END
         WHERE session_id = ?`
      ).run(
        provider,
        updatedAtValue,
        normalizedProjectPath,
        jsonlPath ?? null,
        updatedAtValue,
        updatedAtValue,
        customName ?? null,
        existing.session_id
      );

      return existing.session_id;
    }

    // Sessions created outside the app (directly via the provider CLI) are
    // keyed by the provider-native id for both columns. The ON CONFLICT path
    // covers legacy rows that predate the provider_session_id mapping.
    db.prepare(
      `INSERT INTO sessions (session_id, provider, provider_session_id, custom_name, project_path, jsonl_path, isArchived, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, COALESCE(?, CURRENT_TIMESTAMP), COALESCE(?, CURRENT_TIMESTAMP))
       ON CONFLICT(session_id) DO UPDATE SET
         provider = excluded.provider,
         provider_session_id = excluded.provider_session_id,
         updated_at = excluded.updated_at,
         project_path = excluded.project_path,
         jsonl_path = excluded.jsonl_path,
         isArchived = CASE WHEN ? IS NULL OR julianday(excluded.updated_at) > julianday(sessions.updated_at) THEN 0 ELSE sessions.isArchived END,
         custom_name = CASE
           WHEN sessions.session_id <> sessions.provider_session_id AND sessions.custom_name IS NOT NULL
             THEN sessions.custom_name
           ELSE COALESCE(excluded.custom_name, sessions.custom_name)
         END`
    ).run(
      providerSessionId,
      provider,
      providerSessionId,
      customName ?? null,
      normalizedProjectPath,
      jsonlPath ?? null,
      createdAtValue,
      updatedAtValue,
      updatedAtValue
    );

    return providerSessionId;
  },

  /**
   * Inserts one app-allocated session row before any provider run happens.
   *
   * The session gateway uses this when the frontend starts a brand-new chat:
   * `session_id` is the stable app-facing id, while `provider_session_id`
   * stays NULL until the provider runtime announces its own id and
   * `assignProviderSessionId` records the mapping. `customName` is derived
   * from the first visible CloudCLI message by the sessions service.
   */
  createAppSession(
    sessionId: string,
    provider: string,
    projectPath: string,
    customName?: string,
    simpleList = false,
  ): string {
    const db = getConnection();
    const normalizedProjectPath = normalizeProjectPathForProvider(provider, projectPath);

    projectsDb.createProjectPath(normalizedProjectPath);

    // A session created into the simple list is created at the top of it: its
    // rank is stamped from the one rank expression, rather than left NULL for
    // the first reorder to resolve.
    db.prepare(
      `INSERT INTO sessions (session_id, provider, provider_session_id, custom_name, project_path, jsonl_path, simple_list_at, simple_list_rank, isArchived, created_at, updated_at)
       VALUES (?, ?, NULL, ?, ?, NULL, CASE WHEN ? = 1 THEN CURRENT_TIMESTAMP ELSE NULL END, CASE WHEN ? = 1 THEN ${NEXT_TOP_SIMPLE_LIST_RANK_SQL} ELSE NULL END, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`
    ).run(sessionId, provider, customName ?? null, normalizedProjectPath, simpleList ? 1 : 0, simpleList ? 1 : 0);

    return sessionId;
  },

  /**
   * Inserts a session that already has its provider artifact on disk.
   *
   * Unlike `createAppSession` this writes `provider_session_id` and
   * `jsonl_path` immediately, because a fork's transcript file exists before
   * the row does — and the filesystem watcher would otherwise index it as an
   * unrelated session under its own id. The new row carries the source's `code_mode` and its two Lean words (`lean`, `lean_drop_thinking`).
   */
  createForkedSession(input: {
    sessionId: string;
    provider: string;
    projectPath: string;
    customName: string | null;
    providerSessionId: string;
    jsonlPath: string;
    forkedFromSessionId: string;
    model: string | null;
    effort: string | null;
  }): string {
    const db = getConnection();
    const normalizedProjectPath = normalizeProjectPathForProvider(input.provider, input.projectPath);

    projectsDb.createProjectPath(normalizedProjectPath);

    // The new row goes in FIRST: the watcher row's followups move onto it (a foreign key needs its
    // parent to exist), and only then is the watcher row deleted, so the cascade finds nothing to take.
    db.transaction(() => {
      // The fork resumes the source's transcript, which was taught the source's tools, so it is born in the source's mode (a source with no word gives NULL, as the source has)
      // and with its Lean flag, since that transcript may call the two lean tools (0 when the source has no row: the column is NOT NULL).
      db.prepare(
        `INSERT INTO sessions (session_id, provider, provider_session_id, custom_name, project_path, jsonl_path, model, effort, forked_from_session_id, code_mode, lean, lean_drop_thinking, isArchived, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT code_mode FROM sessions WHERE session_id = ?), (SELECT lean FROM sessions WHERE session_id = ?), (SELECT lean_drop_thinking FROM sessions WHERE session_id = ?), 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`
      ).run(
        input.sessionId,
        input.provider,
        input.providerSessionId,
        input.customName,
        normalizedProjectPath,
        input.jsonlPath,
        input.model,
        input.effort,
        input.forkedFromSessionId,
        input.forkedFromSessionId,
        input.forkedFromSessionId,
        input.forkedFromSessionId,
      );
      followupsDb.moveToSession(input.providerSessionId, input.sessionId);
      // Its panel's versions follow it for the same reason.
      sessionPanelDb.moveToSession(input.providerSessionId, input.sessionId);
      db.prepare('DELETE FROM sessions WHERE session_id = ? AND session_id <> ?')
        .run(input.providerSessionId, input.sessionId);
    })();

    return input.sessionId;
  },

  /**
   * Records the provider-native session id for one app-allocated session.
   *
   * If the filesystem watcher indexed the provider transcript before this
   * mapping was recorded (a duplicate row keyed by the provider id exists),
   * the duplicate is merged into the app row: its transcript path and name
   * are adopted and the duplicate row is removed. The app row keeps its own
   * name unless only the duplicate's was given by a person; the mark
   * (`name_given`) is the larger of the two. Runs in a transaction so the
   * sidebar can never observe both rows at once.
   */
  assignProviderSessionId(sessionId: string, providerSessionId: string): void {
    const db = getConnection();

    const merge = db.transaction(() => {
      const duplicate = db
        .prepare(
          `SELECT ${SESSION_ROW_COLUMNS} FROM sessions
           WHERE (session_id = ? OR provider_session_id = ?)
             AND session_id <> ?
           LIMIT 1`
        )
        .get(providerSessionId, providerSessionId, sessionId) as SessionRow | undefined;

      if (duplicate) {
        // The chat's followups follow it onto the surviving row; the cascade would drop them with the duplicate.
        followupsDb.moveToSession(duplicate.session_id, sessionId);
        // Its panel's versions follow it for the same reason.
        sessionPanelDb.moveToSession(duplicate.session_id, sessionId);
        db.prepare('DELETE FROM sessions WHERE session_id = ?').run(duplicate.session_id);
        // A name travels with its mark: a name a person gave the duplicate replaces an app row's name
        // he did not give. Every right-hand side reads the row as it was before this UPDATE, so the
        // `name_given` test below sees the app row's own mark, not the one `MAX` writes.
        db.prepare(
          `UPDATE sessions SET
             provider_session_id = ?,
             jsonl_path = COALESCE(jsonl_path, ?),
             custom_name = CASE
               WHEN ? = 1 AND name_given = 0 THEN COALESCE(?, custom_name)
               ELSE COALESCE(custom_name, ?)
             END,
             name_given = MAX(name_given, ?),
             updated_at = CURRENT_TIMESTAMP
           WHERE session_id = ?`
        ).run(
          providerSessionId,
          duplicate.jsonl_path,
          duplicate.name_given,
          duplicate.custom_name,
          duplicate.custom_name,
          duplicate.name_given,
          sessionId,
        );
        return;
      }

      db.prepare(
        `UPDATE sessions SET
           provider_session_id = ?,
           updated_at = CURRENT_TIMESTAMP
         WHERE session_id = ?`
      ).run(providerSessionId, sessionId);
    });

    merge();
  },

  /**
   * Moves one session onto a different provider session and transcript.
   *
   * Only editing a message on a provider that has to branch to rewind (Codex)
   * does this — an ordinary run keeps the same provider session for its whole
   * life. `assignProviderSessionId` cannot be used for it: that one keeps the
   * existing `jsonl_path` on purpose, so a session repointed with it would
   * claim the new thread while still reading the old transcript.
   *
   * The watcher may already have indexed the new transcript under its own id.
   * That row is the same conversation this one is about to become, so it is
   * replaced rather than left behind as a second sidebar entry.
   */
  repointSessionToProviderSession(
    sessionId: string,
    input: { providerSessionId: string; jsonlPath: string },
  ): void {
    const db = getConnection();

    db.transaction(() => {
      // Moved first, then the row is deleted: the cascade would otherwise take the replaced row's followups.
      followupsDb.moveToSession(input.providerSessionId, sessionId);
      // Its panel's versions follow it for the same reason.
      sessionPanelDb.moveToSession(input.providerSessionId, sessionId);
      db.prepare('DELETE FROM sessions WHERE session_id = ? AND session_id <> ?')
        .run(input.providerSessionId, sessionId);
      db.prepare(
        `UPDATE sessions SET
           provider_session_id = ?,
           jsonl_path = ?,
           updated_at = CURRENT_TIMESTAMP
         WHERE session_id = ?`
      ).run(input.providerSessionId, input.jsonlPath, sessionId);
    })();
  },

  /**
   * Detaches a session from its provider session so the next run starts a new
   * one.
   *
   * Used when an edit replaces the very first prompt: there is no conversation
   * left to branch from, so the session starts over instead.
   */
  detachProviderSession(sessionId: string): void {
    const db = getConnection();
    db.prepare(
      `UPDATE sessions SET
         provider_session_id = NULL,
         jsonl_path = NULL,
         updated_at = CURRENT_TIMESTAMP
       WHERE session_id = ?`
    ).run(sessionId);
  },

  /**
   * Records that a session has left a provider session behind for good.
   *
   * The transcript stays on disk, which is deliberate — the abandoned attempt
   * is recoverable — but the indexer must not offer it back, and on a session
   * discovered from disk (whose app id *is* the provider id) rediscovering it
   * would repoint the row at the conversation the user edited away from.
   */
  markProviderSessionSuperseded(input: {
    providerSessionId: string;
    provider: string;
    sessionId: string;
    jsonlPath: string | null;
  }): void {
    const db = getConnection();
    db.prepare(
      `INSERT INTO superseded_provider_sessions (provider_session_id, provider, session_id, jsonl_path)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(provider_session_id, provider) DO UPDATE SET
         session_id = excluded.session_id,
         jsonl_path = excluded.jsonl_path,
         created_at = CURRENT_TIMESTAMP`
    ).run(input.providerSessionId, input.provider, input.sessionId, input.jsonlPath);
  },

  isProviderSessionSuperseded(providerSessionId: string, provider: string): boolean {
    const db = getConnection();
    const row = db
      .prepare(
        `SELECT 1 AS found FROM superseded_provider_sessions
         WHERE provider_session_id = ? AND provider = ?
         LIMIT 1`
      )
      .get(providerSessionId, provider) as { found: number } | undefined;

    return Boolean(row);
  },

  /**
   * Transcripts one session has left behind, for the caller that deletes a
   * conversation from disk.
   *
   * A conversation edited more than once has lived in more than one file, and
   * the session row only ever points at the newest.
   */
  getSupersededTranscriptPaths(sessionId: string): string[] {
    const db = getConnection();
    const rows = db
      .prepare(
        `SELECT jsonl_path FROM superseded_provider_sessions
         WHERE session_id = ? AND jsonl_path IS NOT NULL`
      )
      .all(sessionId) as Array<{ jsonl_path: string }>;

    return rows.map((row) => row.jsonl_path);
  },

  /**
   * Forgets what a session left behind, once the session itself is gone.
   *
   * Without this the record outlives the row it was written for and keeps the
   * indexer refusing a transcript that no longer belongs to anything — a
   * conversation invisible to the app and impossible to delete through it.
   */
  clearSupersededProviderSessions(sessionId: string): void {
    const db = getConnection();
    db.prepare('DELETE FROM superseded_provider_sessions WHERE session_id = ?').run(sessionId);
  },

  /**
   * Records the model one session runs with.
   *
   * Called both when the user picks a model for the session and on every send,
   * so the row always reflects what the session last ran with and reopening it
   * restores that model instead of a catalog default. A different model than the
   * one recorded lets go of the window reported for the old one (`context_window`):
   * that window was the old model's, and the next turn reports the new one's.
   */
  setSessionModel(sessionId: string, model: string): void {
    const db = getConnection();
    // SET reads the row as it was, so `model IS ?` compares the recorded model with the new one.
    db.prepare(
      `UPDATE sessions
       SET context_window = CASE WHEN model IS ? THEN context_window ELSE NULL END,
           model = ?
       WHERE session_id = ?`
    ).run(model, model, sessionId);
  },

  /**
   * Records the context window, in tokens, the Claude SDK reported for the model the session behind `providerSessionId` ran on, so
   * its context is measured against the right window after a restart too. Written by the providers module's token usage service
   * (`rememberClaudeContextWindow`) when a turn reports a window it did not hold already.
   */
  setContextWindow(providerSessionId: string, contextWindow: number): void {
    const db = getConnection();
    db.prepare(
      `UPDATE sessions
       SET context_window = ?
       WHERE provider_session_id = ?`
    ).run(contextWindow, providerSessionId);
  },

  /**
   * What the window of the session behind `providerSessionId` can be read from: the window the SDK last reported for it (NULL before
   * any) and the model the app last recorded for it (NULL before any), or null for a provider id no row carries. Read by the
   * providers module's token usage service (`getReportedClaudeContextWindow`) when its own memory holds no report.
   */
  contextWindowOf(providerSessionId: string): { contextWindow: number | null; model: string | null } | null {
    const db = getConnection();
    const row = db
      .prepare(
        `SELECT context_window, model
         FROM sessions
         WHERE provider_session_id = ?
         ORDER BY updated_at DESC
         LIMIT 1`
      )
      .get(providerSessionId) as { context_window: number | null; model: string | null } | undefined;
    return row === undefined ? null : { contextWindow: row.context_window, model: row.model };
  },

  /**
   * The window the Claude SDK most recently reported for any session recorded on `model` (the value a chat stores: `sonnet[1m]`,
   * `fable`), or null when no session on it has reported one. Read by the providers module's token usage service
   * (`claudeModelContextWindow`) for a chat whose own turns have reported none yet: the model's window is learned from the person's
   * own chats, never written down.
   */
  latestContextWindowForModel(model: string): number | null {
    const db = getConnection();
    const row = db
      .prepare(
        `SELECT context_window
         FROM sessions
         WHERE model = ? AND context_window > 0
         ORDER BY updated_at DESC
         LIMIT 1`
      )
      .get(model) as { context_window: number } | undefined;
    return row?.context_window ?? null;
  },

  /**
   * Every distinct window the Claude SDK has reported for any session, smallest first. Read by the providers module's token usage
   * service (`fallbackClaudeContextWindow`) to measure a conversation that outgrows the fallback against a window that is real.
   */
  reportedContextWindows(): number[] {
    const db = getConnection();
    const rows = db
      .prepare('SELECT DISTINCT context_window FROM sessions WHERE context_window > 0 ORDER BY context_window')
      .all() as Array<{ context_window: number }>;
    return rows.map((row) => row.context_window);
  },

  /**
   * Records the reasoning effort one session runs with.
   *
   * `default` is stored as an explicit choice rather than NULL so reopening
   * the session does not inherit a later per-provider effort preference.
   */
  setSessionEffort(sessionId: string, effort: string): void {
    const db = getConnection();
    db.prepare(
      `UPDATE sessions
       SET effort = ?
       WHERE session_id = ?`
    ).run(effort, sessionId);
  },

  /**
   * Records the permission mode one session's last send ran under.
   *
   * Written on every send beside `model` and `effort`, so a send the companion relays can run in
   * the mode the chat's own composer last used — an empty option would launch in `default`, and on
   * a live process that flips a bypass chat into asking for every tool.
   */
  setSessionPermissionMode(sessionId: string, mode: string): void {
    const db = getConnection();
    db.prepare(
      `UPDATE sessions
       SET permission_mode = ?
       WHERE session_id = ?`
    ).run(mode, sessionId);
  },

  /**
   * Records the chat's Lean context words: whether Lean is on and whether Drop thinking is on.
   *
   * Written on every send that carries them, beside `permission_mode`; a send that carries none leaves
   * both columns as they are. The next launch reads the row, so a flip takes effect on the chat's next turn.
   */
  setSessionLean(sessionId: string, lean: boolean, dropThinking: boolean): void {
    const db = getConnection();
    db.prepare(
      `UPDATE sessions
       SET lean = ?, lean_drop_thinking = ?
       WHERE session_id = ?`
    ).run(lean ? 1 : 0, dropThinking ? 1 : 0, sessionId);
  },

  /**
   * The permission mode of the most recently active session that has one recorded, or `null` when
   * no session does. Ordered by `julianday` because `updated_at` is written in two spellings (SQLite's
   * `CURRENT_TIMESTAMP` and the watcher's ISO), which do not sort as text. `provider` narrows it to that provider's chats:
   * a mode is a provider's own word, so a chat of one provider never takes another's.
   */
  latestPermissionMode(provider?: string): string | null {
    const db = getConnection();
    const row = db
      .prepare(
        `SELECT permission_mode FROM sessions
         WHERE permission_mode IS NOT NULL AND (? IS NULL OR provider = ?)
         ORDER BY julianday(COALESCE(updated_at, created_at)) DESC, rowid DESC
         LIMIT 1`
      )
      .get(provider ?? null, provider ?? null) as { permission_mode: string } | undefined;

    return row?.permission_mode ?? null;
  },

  updateSessionCustomName(sessionId: string, customName: string): void {
    const db = getConnection();
    db.prepare(
      `UPDATE sessions
       SET custom_name = ?
       WHERE session_id = ?`
    ).run(customName, sessionId);
  },

  /**
   * Marks a chat's name as one a person gave it, so the namer never replaces it.
   *
   * Consumed by `renameByPerson` below, the one writer of the mark. The mark has no undo: a name he
   * typed stays his even if he later types the one the namer would have chosen.
   */
  markNameGiven(sessionId: string): void {
    const db = getConnection();
    db.prepare(
      `UPDATE sessions
       SET name_given = 1
       WHERE session_id = ?`
    ).run(sessionId);
  },

  /**
   * A person's rename: the new name and its mark, written as one act. Consumed by
   * `sessionsService.renameSessionById`, the one door a person's rename reaches.
   *
   * One transaction, so a failure on the second write cannot leave the name he just gave stored with
   * the mark still 0 — the namer would replace it at the chat's next turn.
   */
  renameByPerson(sessionId: string, customName: string): void {
    const db = getConnection();
    db.transaction(() => {
      sessionsDb.updateSessionCustomName(sessionId, customName);
      sessionsDb.markNameGiven(sessionId);
    })();
  },

  /**
   * The facts the namer decides on: the name, whether a person gave it, whether the app created the
   * chat, whether it is archived, and when it was created. Consumed by the chat-names module.
   *
   * `appCreated` is the app's own allocation of the id: its row was inserted before any provider run
   * (`provider_session_id` still NULL) or the two ids have since parted. A chat discovered on disk has
   * the one id in both columns. `null` when no row answers to the id.
   *
   * `createdAt` is `created_at` as a canonical ISO string (stored rows hold both SQLite's space-separated
   * UTC form and ISO), `null` when the row holds none; the namer compares it with its cutoff.
   *
   * `model` is the model the chat runs with, as the picker stores it (`qwen-colab` for the self-hosted Qwen4 row), `null`
   * when none is recorded; the namer sends no Qwen4 chat to Haiku.
   */
  nameFactsOf(sessionId: string): {
    customName: string | null;
    nameGiven: boolean;
    appCreated: boolean;
    isArchived: boolean;
    createdAt: string | null;
    model: string | null;
  } | null {
    const db = getConnection();
    const row = db
      .prepare(
        `SELECT custom_name,
                name_given,
                (provider_session_id IS NULL OR session_id <> provider_session_id) AS app_created,
                isArchived,
                created_at,
                model
         FROM sessions
         WHERE session_id = ?`
      )
      .get(sessionId) as
      | { custom_name: string | null; name_given: number; app_created: number; isArchived: number; created_at: string | null; model: string | null }
      | undefined;

    if (!row) return null;

    return {
      customName: row.custom_name,
      nameGiven: row.name_given === 1,
      appCreated: row.app_created === 1,
      isArchived: Boolean(row.isArchived),
      createdAt: normalizeTimestamp(row.created_at ?? undefined),
      model: row.model,
    };
  },

  getSessionById(sessionId: string): SessionRow | null {
    const db = getConnection();
    const row = db
      .prepare(
        `SELECT ${SESSION_ROW_COLUMNS}
         FROM sessions
         WHERE session_id = ?
         ORDER BY updated_at DESC
         LIMIT 1`
      )
      .get(sessionId) as SessionRow | undefined;

    return normalizeSessionRow(row) ?? null;
  },

  /**
   * Resolves one session row through the provider-native id.
   *
   * The filesystem watcher only knows provider ids (they come from transcript
   * file names), so it uses this lookup to translate disk artifacts back to
   * the app-facing session row before broadcasting sidebar updates.
   */
  getSessionByProviderSessionId(providerSessionId: string): SessionRow | null {
    const db = getConnection();
    const row = db
      .prepare(
        `SELECT ${SESSION_ROW_COLUMNS}
         FROM sessions
         WHERE provider_session_id = ?
         ORDER BY updated_at DESC
         LIMIT 1`
      )
      .get(providerSessionId) as SessionRow | undefined;

    return normalizeSessionRow(row) ?? null;
  },

  /**
   * One id of ANY spelling → the app session id it belongs to.
   *
   * The plan runner writes the Claude transcript uuid into `run.json`, and a
   * staging path records whatever id it was handed; both are provider-side
   * names for a conversation whose app row is keyed differently. The browser
   * never learns a provider id, so the translation has to happen server-side,
   * and this is the one method that does it.
   *
   * Three lookups, in order, first hit wins: the session that currently owns
   * the provider id; the session that owned it before an edit superseded it (a
   * rewind on a branching provider moves the conversation and leaves the old
   * transcript behind); and finally a plain app id, which is what a
   * disk-discovered session's own id is.
   *
   * An id no row carries comes back UNCHANGED rather than as `null` — the
   * caller asked to be handed a session id, and the id its writer recorded is
   * still the honest answer. Returns `id` unchanged on a database error too:
   * a lookup that throws must not cost a snapshot its launching session.
   */
  resolveAppSessionId(id: string): string {
    try {
      // Named through the receiver rather than `this`, like the callers that chain this same pair
      // (`sessions.service.ts:589`): a detached `resolveAppSessionId` must not quietly degrade to
      // "unknown id" because its `this` went missing.
      const byProvider = sessionsDb.getSessionByProviderSessionId(id);
      if (byProvider) return byProvider.session_id;

      const superseded = getConnection()
        .prepare(
          `SELECT session_id FROM superseded_provider_sessions
           WHERE provider_session_id = ?
           ORDER BY created_at DESC
           LIMIT 1`
        )
        .get(id) as { session_id: string } | undefined;
      if (superseded) return superseded.session_id;

      const byAppId = sessionsDb.getSessionById(id);
      if (byAppId) return byAppId.session_id;
    } catch (err) {
      console.error('Could not resolve a session id', {
        error: err instanceof Error ? err.message : String(err),
      });
    }

    return id;
  },

  /**
   * Finds the newest app-created session for a project that is still waiting
   * for its provider-native id to be recorded.
   *
   * Primary intention: OpenCode can expose a new session in its shared
   * `opencode.db` before the websocket runtime reports that same provider id
   * back to our app. At that moment the sidebar already has an optimistic
   * app-owned session row, but the watcher only knows the provider-native id.
   *
   * Without this lookup, the synchronizer would insert a second row keyed by
   * the provider id, then `assignProviderSessionId()` would merge it a moment
   * later. That eventually self-heals, but on slow networks the user can still
   * briefly see two sidebar sessions for the same conversation.
   *
   * This helper lets the synchronizer claim the pending app row first, so the
   * provider id is attached before any watcher-created row exists. The result
   * is simpler than frontend dedupe and keeps the race resolved at the source.
   */
  findLatestPendingAppSession(provider: string, projectPath: string): SessionRow | null {
    const db = getConnection();
    const normalizedProjectPath = normalizeProjectPathForProvider(provider, projectPath);
    const row = db
      .prepare(
        `SELECT ${SESSION_ROW_COLUMNS}
         FROM sessions
         WHERE provider = ?
           AND project_path = ?
           AND provider_session_id IS NULL
           AND isArchived = 0
         ORDER BY datetime(COALESCE(updated_at, created_at)) DESC, session_id DESC
         LIMIT 1`
      )
      .get(provider, normalizedProjectPath) as SessionRow | undefined;

    return normalizeSessionRow(row) ?? null;
  },

  getAllSessions(): SessionRow[] {
    const db = getConnection();
    const rows = db
      .prepare(
        `SELECT ${SESSION_ROW_COLUMNS}
         FROM sessions
         WHERE isArchived = 0`
      )
      .all() as SessionRow[];

    return normalizeSessionRows(rows);
  },

  /**
   * Returns one globally ordered page of visible conversations.
   *
   * Pagination happens after archived sessions and sessions belonging to an
   * archived project have been excluded. This keeps the sidebar feed complete
   * and correctly ordered across projects instead of flattening only the
   * per-project slices already loaded by the client.
   */
  getRecentSessionsPage(
    limit: number,
    offset: number,
    options: { simpleListOnly?: boolean } = {}
  ): RecentSessionsPage {
    const db = getConnection();
    // Both the SELECT and the COUNT share this clause so `total` never
    // disagrees with the rows returned for the same feed.
    // A chat in a scratch folder (`shared/hidden-project-paths.ts`) stays out of both feeds.
    const visiblePath = visibleProjectPathSql('sessions.project_path');
    const visibilityClause = options.simpleListOnly
      ? `
      sessions.isArchived = 0
      AND (projects.isArchived IS NULL OR projects.isArchived = 0)
      AND sessions.simple_list_at IS NOT NULL
      AND ${visiblePath.clause}
    `
      : `
      sessions.isArchived = 0
      AND (projects.isArchived IS NULL OR projects.isArchived = 0)
      AND ${visiblePath.clause}
    `;
    // The simple list sorts by its manual rank so a running chat never jumps
    // and a drag sticks; the tree keeps sorting by last activity. Pinned chats come first in both,
    // and inside the pinned and the unpinned group the order is the one each feed already had.
    const orderByClause = options.simpleListOnly
      ? 'sessions.pinned DESC, sessions.simple_list_rank DESC, sessions.session_id DESC'
      : `sessions.pinned DESC,
                  julianday(COALESCE(sessions.updated_at, sessions.created_at)) DESC,
                  sessions.session_id DESC`;
    // `unread` is derived here, from the one unread expression, so the client
    // never re-derives the rule from the two raw timestamps.
    const rows = db
      .prepare(
        `SELECT sessions.*, (${SESSION_UNREAD_SQL}) AS unread
         FROM sessions
         LEFT JOIN projects ON projects.project_path = sessions.project_path
         WHERE ${visibilityClause}
         ORDER BY ${orderByClause}
         LIMIT ? OFFSET ?`
      )
      .all(...visiblePath.params, limit, offset) as SessionRow[];
    const countRow = db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM sessions
         LEFT JOIN projects ON projects.project_path = sessions.project_path
         WHERE ${visibilityClause}`
      )
      .get(...visiblePath.params) as { count: number } | undefined;

    return {
      sessions: normalizeSessionRows(rows),
      total: Number(countRow?.count ?? 0),
    };
  },

  /**
   * The visible conversations touched at or after `sinceIso`, newest first — the candidate set a
   * whole-estate question asks ("which sessions could this be about?") rather than a feed anyone
   * reads. Archived chats and archived projects are left out for the same reason the sidebar
   * leaves them out: a row nobody can see needs no answer about.
   *
   * `datetime(...)` on both sides of the comparison, deliberately: a row's timestamp is stored as
   * an ISO string by the app and as a bare SQLite `CURRENT_TIMESTAMP` by the database's own writes,
   * and comparing the two as text works only until the date part ties. The threshold is the
   * caller's, because the window it means belongs to the question, not to the table.
   */
  getSessionsActiveSince(sinceIso: string, limit: number): SessionRow[] {
    const db = getConnection();
    const visiblePath = visibleProjectPathSql('sessions.project_path');
    const rows = db
      .prepare(
        `SELECT ${SESSIONS_ROW_COLUMNS}
         FROM sessions
         LEFT JOIN projects ON projects.project_path = sessions.project_path
         WHERE sessions.isArchived = 0
           AND (projects.isArchived IS NULL OR projects.isArchived = 0)
           AND ${visiblePath.clause}
           AND datetime(COALESCE(sessions.updated_at, sessions.created_at)) >= datetime(?)
         ORDER BY datetime(COALESCE(sessions.updated_at, sessions.created_at)) DESC, sessions.session_id DESC
         LIMIT ?`
      )
      .all(...visiblePath.params, sinceIso, limit) as SessionRow[];

    return normalizeSessionRows(rows);
  },

  /**
   * Archived rows are intentionally queried separately so the caller can render
   * them in a dedicated view without reintroducing them into active session lists.
   */
  getArchivedSessions(): SessionRow[] {
    const db = getConnection();
    const rows = db
      .prepare(
        `SELECT ${SESSION_ROW_COLUMNS}
         FROM sessions
         WHERE isArchived = 1
         ORDER BY datetime(COALESCE(updated_at, created_at)) DESC, session_id DESC`
      )
      .all() as SessionRow[];

    return normalizeSessionRows(rows);
  },

  /**
   * Permanent project deletion must see every session row for the path,
   * including archived ones, so their transcript files can be cleaned up.
   */
  getSessionsByProjectPathIncludingArchived(projectPath: string): SessionRow[] {
    const db = getConnection();
    const normalizedProjectPath = normalizeProjectPath(projectPath);
    const rows = db
      .prepare(
        `SELECT ${SESSION_ROW_COLUMNS}
         FROM sessions
         WHERE project_path = ?`
      )
      .all(normalizedProjectPath) as SessionRow[];

    return normalizeSessionRows(rows);
  },

  getSessionsByProjectPathPage(projectPath: string, limit: number, offset: number): SessionRow[] {
    const db = getConnection();
    const normalizedProjectPath = normalizeProjectPath(projectPath);
    const rows = db
      .prepare(
        `SELECT ${SESSION_ROW_COLUMNS}
         FROM sessions
         WHERE project_path = ?
           AND isArchived = 0
         ORDER BY pinned DESC, datetime(COALESCE(updated_at, created_at)) DESC, session_id DESC
         LIMIT ? OFFSET ?`
      )
      .all(normalizedProjectPath, limit, offset) as SessionRow[];

    return normalizeSessionRows(rows);
  },

  countSessionsByProjectPath(projectPath: string): number {
    const db = getConnection();
    const normalizedProjectPath = normalizeProjectPath(projectPath);
    const row = db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM sessions
         WHERE project_path = ?
           AND isArchived = 0`
      )
      .get(normalizedProjectPath) as { count: number } | undefined;

    return Number(row?.count ?? 0);
  },

  deleteSessionsByProjectPath(projectPath: string): void {
    const db = getConnection();
    const normalizedProjectPath = normalizeProjectPath(projectPath);
    const ids = (db.prepare('SELECT session_id FROM sessions WHERE project_path = ?').all(normalizedProjectPath) as Array<{ session_id: string }>)
      .map((row) => row.session_id);
    db.prepare(`DELETE FROM sessions WHERE project_path = ?`).run(normalizedProjectPath);
    announceSessionsDeleted(ids);
  },

  getSessionName(sessionId: string, provider: string): string | null {
    const db = getConnection();
    const row = db
      .prepare(
        `SELECT custom_name
         FROM sessions
         WHERE session_id = ? AND provider = ?`
      )
      .get(sessionId, provider) as { custom_name: string | null } | undefined;

    return row?.custom_name ?? null;
  },

  /**
   * Soft-delete and restore both use the same flag update so callers keep the
   * row, metadata, and file path intact while toggling visibility.
   */
  updateSessionIsArchived(sessionId: string, isArchived: boolean): void {
    const db = getConnection();
    const { changes } = db.prepare(
      `UPDATE sessions
       SET isArchived = ?
       WHERE session_id = ?`
    ).run(isArchived ? 1 : 0, sessionId);
    if (changes > 0) announceSessionArchiveChanged(sessionId, isArchived);
  },

  /**
   * Closes (archives) one chat for the sleep-time auto-close — only if it is the kind of chat that
   * auto-close may touch — and answers whether it did. Consumed by `session-auto-close.service.ts`.
   *
   * ONE conditional UPDATE, never a read followed by a write: a pin he sets in the instant between the
   * two would be closed over. The test is the simple list's own membership (`getRecentSessionsPage`
   * with `simpleListOnly`: not archived, not in an archived project, tagged for the list, outside the
   * scratch roots) plus the rule of "his chats" in Kaylee's roster (an app chat, never a synced
   * transcript whose session id IS its provider id), and the pin: a pinned chat never matches.
   *
   * It writes what a manual close writes, `isArchived`, and announces it to the same subscribers. The
   * transcript, the last reply and the chat's followups are untouched — no row is deleted.
   */
  archiveIfAutoClosable(sessionId: string): boolean {
    const db = getConnection();
    const visiblePath = visibleProjectPathSql('sessions.project_path');
    const { changes } = db
      .prepare(
        `UPDATE sessions
         SET isArchived = 1
         WHERE session_id = ?
           AND isArchived = 0
           AND pinned = 0
           AND simple_list_at IS NOT NULL
           AND (provider_session_id IS NULL OR session_id <> provider_session_id)
           AND ${visiblePath.clause}
           AND NOT EXISTS (
             SELECT 1 FROM projects
             WHERE projects.project_path = sessions.project_path AND projects.isArchived <> 0
           )`
      )
      .run(sessionId, ...visiblePath.params);
    if (changes > 0) announceSessionArchiveChanged(sessionId, true);
    return changes > 0;
  },

  deleteSessionById(sessionId: string): boolean {
    const db = getConnection();
    const deleted = db.prepare('DELETE FROM sessions WHERE session_id = ?').run(sessionId).changes > 0;
    if (deleted) announceSessionsDeleted([sessionId]);
    return deleted;
  },

  /**
   * Lists every indexed session that claims a transcript file on disk.
   *
   * Only rows with a `jsonl_path` are returned, which deliberately excludes
   * app-created sessions still waiting for their first provider write and
   * OpenCode rows (whose transcripts all live inside one shared sqlite file).
   * Used by the session synchronizer to find rows whose transcript has been
   * deleted underneath the index.
   */
  getSessionsWithTranscriptPath(): Array<{ session_id: string; jsonl_path: string }> {
    const db = getConnection();
    return db
      .prepare(
        `SELECT session_id, jsonl_path
         FROM sessions
         WHERE jsonl_path IS NOT NULL AND jsonl_path <> ''`
      )
      .all() as Array<{ session_id: string; jsonl_path: string }>;
  },
};
