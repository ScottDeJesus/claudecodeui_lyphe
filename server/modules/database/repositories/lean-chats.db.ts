import { getConnection } from '@/modules/database/connection.js';

/**
 * The app's chats as the Analytics area's Lean context section reads them: which chats are Lean, which are not, and where each
 * one's transcript is. Read-only; nothing here writes.
 *
 * Consumers: the analytics module's Lean context reader (`sections/lean-context.ts`).
 * Reach it through `@/modules/database/index.js`.
 */

const LEAN_ON = 1;
const LEAN_OFF = 0;
const CLAUDE_PROVIDER = 'claude';

/** One chat started from the app: its own id, the name it was given (null when none), its composer's model word and its transcript. */
export type LeanChatRecord = { sessionId: string; title: string | null; modelWord: string; transcriptPath: string };

export const leanChatsDb = {
  /**
   * Every Claude chat started from the app (it carries the model word its composer chose) that finished a turn at or after
   * `sinceIso` and has a transcript, Lean or not as asked, newest finished first. `sinceIso` is compared as the column is written
   * (ISO, UTC, with milliseconds).
   */
  listChatsSince(sinceIso: string, lean: boolean): LeanChatRecord[] {
    const rows = getConnection()
      .prepare(
        `SELECT session_id, custom_name, model, jsonl_path
         FROM sessions
         WHERE provider = ? AND model IS NOT NULL AND jsonl_path IS NOT NULL AND last_completed_at >= ? AND COALESCE(lean, 0) = ?
         ORDER BY last_completed_at DESC`
      )
      .all(CLAUDE_PROVIDER, sinceIso, lean ? LEAN_ON : LEAN_OFF) as { session_id: string; custom_name: string | null; model: string; jsonl_path: string }[];
    return rows.map((row) => ({ sessionId: row.session_id, title: row.custom_name, modelWord: row.model, transcriptPath: row.jsonl_path }));
  },
};
