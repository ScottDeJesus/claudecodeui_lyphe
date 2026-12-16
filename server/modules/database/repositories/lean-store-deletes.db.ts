import { getConnection } from '@/modules/database/connection.js';

/**
 * The ledger of deleted chats whose Lean context store has not yet been removed.
 *
 * A chat's store lives in the Lean context service, a separate process that may be down when the chat is deleted. The
 * delete writes the chat's id here first; the service's answer to its `DELETE` takes the row out. Consumed by
 * `modules/lean-context/`, through the database barrel.
 */
export const leanStoreDeletesDb = {
  /** Records a chat whose store is to be deleted; a second add of the same id changes nothing. */
  add(sessionId: string): void {
    const db = getConnection();
    db.prepare(
      `INSERT OR IGNORE INTO lean_store_deletes (session_id, deleted_at)
       VALUES (?, ?)`
    ).run(sessionId, new Date().toISOString());
  },

  /** Every chat id still waiting, oldest first. */
  list(): string[] {
    const db = getConnection();
    const rows = db
      .prepare('SELECT session_id FROM lean_store_deletes ORDER BY deleted_at, session_id')
      .all() as Array<{ session_id: string }>;
    return rows.map((row) => row.session_id);
  },

  /** Takes a chat off the ledger once the service has answered its delete. */
  remove(sessionId: string): void {
    const db = getConnection();
    db.prepare('DELETE FROM lean_store_deletes WHERE session_id = ?').run(sessionId);
  },
};
