import { getConnection } from '@/modules/database/connection.js';
import type { KanbanEventKind, KanbanEventRow } from '@/shared/kanban-types.js';

/** One `kanban_events` row as SQLite holds it: `payload` is JSON text, not an object. */
type KanbanEventDbRow = {
  id: number;
  ts: string;
  kind: string;
  board_id: string | null;
  card_id: string | null;
  actor: string;
  payload: string;
};

/** How many rows a read returns when the caller names no limit. The route clamps to 200. */
const DEFAULT_EVENT_LIMIT = 50;

/**
 * The two spellings the log uses for a card's creation. `card.created` is what the write seam records
 * today; `feature.created` is what the imported board's log holds. A creator lookup that matched only one
 * would miss every card from the other, so both are listed here once and spelled into the query from here.
 */
const CARD_CREATED_KINDS: readonly string[] = ['card.created', 'feature.created'];

/**
 * Parses a stored payload back into an object.
 *
 * A row whose `payload` will not parse still travels — as an empty object rather than as a
 * sentence about JSON, because an audit line with a lost payload is still a fact worth showing,
 * and one bad row must not fail the read that lists it.
 */
function parsePayload(payload: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(payload);
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function toKanbanEventRow(row: KanbanEventDbRow): KanbanEventRow {
  return {
    id: row.id,
    ts: row.ts,
    kind: row.kind,
    boardId: row.board_id,
    cardId: row.card_id,
    actor: row.actor,
    payload: parsePayload(row.payload),
  };
}

/**
 * The board's audit log: one row per committed write, appended by the write seam and read by the
 * board's events route.
 *
 * Consumers: `kanban-write.service.ts` (its ONLY `recordEvent` caller — no verb, route or other
 * repository ever inserts an event), and `kanban-boards.service.ts`'s `listEvents`. Reach it
 * through `@/modules/database/index.js`.
 */
export const kanbanEventsDb = {
  /**
   * Appends one audit row and returns it as stored.
   *
   * Called from inside the write seam's transaction and nowhere else, which is what makes the
   * log exactly the set of writes that committed: a rolled-back write takes its event with it.
   * `ts` is ISO-8601 UTC, the same spelling every other `*_at` column uses.
   */
  recordEvent(input: {
    kind: KanbanEventKind;
    boardId: string | null;
    cardId: string | null;
    actor: string;
    payload: Record<string, unknown>;
  }): KanbanEventRow {
    const db = getConnection();
    const row = db
      .prepare(
        `INSERT INTO kanban_events (ts, kind, board_id, card_id, actor, payload)
         VALUES (?, ?, ?, ?, ?, ?)
         RETURNING id, ts, kind, board_id, card_id, actor, payload`
      )
      .get(
        new Date().toISOString(),
        input.kind,
        input.boardId,
        input.cardId,
        input.actor,
        JSON.stringify(input.payload)
      ) as KanbanEventDbRow | undefined;

    if (!row) {
      throw new Error(`Could not record the kanban event "${input.kind}".`);
    }

    return toKanbanEventRow(row);
  },

  /**
   * The newest rows first, optionally narrowed to one board and one card.
   *
   * Newest first is what makes the limit mean something: the board's newest write is what a panel
   * repaints from, and an imported board's log runs to twelve thousand rows, so a read
   * that started at the oldest would spend its budget on history nobody asked to see.
   */
  listEvents(options: { boardId?: string; cardId?: string; limit?: number }): KanbanEventRow[] {
    const db = getConnection();
    const conditions: string[] = [];
    const values: string[] = [];

    if (options.boardId !== undefined) {
      conditions.push('board_id = ?');
      values.push(options.boardId);
    }
    if (options.cardId !== undefined) {
      conditions.push('card_id = ?');
      values.push(options.cardId);
    }

    const rows = db
      .prepare(
        `SELECT id, ts, kind, board_id, card_id, actor, payload FROM kanban_events
         ${conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''}
         ORDER BY id DESC
         LIMIT ?`
      )
      .all(...values, options.limit ?? DEFAULT_EVENT_LIMIT) as KanbanEventDbRow[];

    return rows.map(toKanbanEventRow);
  },

  /**
   * The actor of a card's creating event, or null when the log holds none. It is who filed the card — a person
   * (operator, restorly), a door (chat, soul, nightly, cerberus) or the dispatcher — and it is read from the log because the
   * card row keeps no such column. Both vocabularies the log holds count: `card.created` (today's) and `feature.created`
   * (the imported board's). The oldest such row wins, since a card is created once.
   */
  creatorOf(cardId: string): string | null {
    const db = getConnection();
    const row = db
      .prepare(
        `SELECT actor FROM kanban_events
         WHERE card_id = ? AND kind IN (${CARD_CREATED_KINDS.map((kind) => `'${kind}'`).join(', ')})
         ORDER BY id ASC
         LIMIT 1`
      )
      .get(cardId) as { actor: string } | undefined;

    return row?.actor ?? null;
  },

  /**
   * Hands one card's whole history to the board it moved to, so that board's log reads the card's past with it.
   * Called inside the move's own write-seam transaction; it re-points rows and never inserts one.
   */
  moveCardEvents(cardId: string, boardId: string): void {
    getConnection().prepare('UPDATE kanban_events SET board_id = ? WHERE card_id = ?').run(boardId, cardId);
  },

  /** Forgets the log rows of a board being deleted; called inside the delete's own write-seam transaction. */
  forgetBoard(boardId: string): void {
    getConnection().prepare('DELETE FROM kanban_events WHERE board_id = ?').run(boardId);
  },
};
