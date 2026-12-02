import { kanbanBoardsDb, kanbanCardsDb, kanbanEventsDb } from '@/modules/database/index.js';
import type { KanbanBoard, KanbanCardSummary, KanbanWriteContext } from '@/shared/kanban-types.js';
import { AppError } from '@/shared/utils.js';

import { requireCardRow, requireSummary } from './kanban-cards.guards.js';
import { writeKanban } from './kanban-write.service.js';

/**
 * The two verbs that take something off a board for good: a card moved to another board, and an emptied board
 * deleted. Spread into `kanbanBoardsService`, so the board routes reach them as board verbs.
 *
 * A card keeps its lane, its archived flag, its history, steps, questions and attachments when it moves. The
 * `card.moved` it writes carries `fromBoard` and `toBoard`, which is how the board-dispatch module tells the
 * dispatcher `moved` so its card row and the tickets placed on it follow the card.
 *
 * A board is deleted only once it holds no card. `kanban_cards` cascades on its board, so deleting a board with
 * cards would take their records and leave their tickets naming nothing: those cards are moved first, finished
 * ones included.
 */

function boardNotFound(boardId: string): AppError {
  return new AppError(`No kanban board with id "${boardId}".`, { code: 'KANBAN_BOARD_NOT_FOUND', statusCode: 404 });
}

/** A board a card may join: it is there and it is not archived. */
function requireLiveBoard(boardId: string): KanbanBoard {
  const board = kanbanBoardsDb.getBoard(boardId);
  if (board === null) throw boardNotFound(boardId);
  if (board.archived) {
    throw new AppError(`${board.name} is archived; restore it before moving a card onto it.`, {
      code: 'KANBAN_BOARD_ARCHIVED',
      statusCode: 409,
    });
  }
  return board;
}

/** A board that may be deleted: there, not a detector's, and holding no card. */
function requireDeletableBoard(boardId: string): KanbanBoard {
  const board = kanbanBoardsDb.getBoard(boardId);
  if (board === null) throw boardNotFound(boardId);
  if (board.detector !== null) {
    throw new AppError(`${board.name}'s board cannot be deleted. Switch it off instead.`, {
      code: 'KANBAN_BOARD_IS_DETECTORS',
      statusCode: 409,
    });
  }
  const held = kanbanBoardsDb.countCards(boardId);
  if (held > 0) {
    throw new AppError(`${board.name} still holds ${held} card(s), so it cannot be deleted; archive it instead to keep them.`, {
      code: 'KANBAN_BOARD_NOT_EMPTY',
      statusCode: 409,
    });
  }
  return board;
}

export const kanbanBoardMoves = {
  /**
   * Moves one card to another live board, in the same lane, at the bottom of that board's order; its history goes
   * with it. Moving a card onto the board it is on is a 409, not a silent no-op, so a caller never mistakes one.
   */
  moveCardToBoard(cardId: string, input: { boardId: string }, context?: KanbanWriteContext): KanbanCardSummary {
    // Read before the write: the seam fixes its payload before `mutate` runs, and the board left is the move's fact.
    const before = requireCardRow(cardId);
    if (before.board_id === input.boardId) {
      throw new AppError(`Card "${cardId}" is already on board "${input.boardId}".`, {
        code: 'KANBAN_CARD_ALREADY_ON_BOARD',
        statusCode: 409,
      });
    }

    return writeKanban(
      {
        kind: 'card.moved',
        cardId,
        actor: context?.actor,
        // The lane is kept, so `to` repeats `from`; `fromBoard` is what marks this move as one between boards.
        payload: { from: before.status, to: before.status, fromBoard: before.board_id, toBoard: input.boardId },
        boardId: input.boardId,
      },
      () => {
        requireLiveBoard(input.boardId);
        // Re-read inside the transaction: a card moved meanwhile by another writer is not this write's to move.
        if (requireCardRow(cardId).board_id !== before.board_id) {
          throw new AppError(`Card "${cardId}" left board "${before.board_id}" while this move waited.`, {
            code: 'KANBAN_CARD_MOVED_MEANWHILE',
            statusCode: 409,
          });
        }
        kanbanCardsDb.setBoard({ id: cardId, boardId: input.boardId });
        kanbanEventsDb.moveCardEvents(cardId, input.boardId);
        return requireSummary(cardId);
      }
    );
  },

  /**
   * Deletes an emptied board: its row, its own log rows and any setting naming it. The audit row of the deletion
   * belongs to no board (its board_id is null); its payload names the board's name and the id it had, so a listener
   * that keeps something per board (the dispatcher's own number of fixers) can forget it. Ids are minted from a
   * sequence and never reused, so the old id in the payload can never be read as another board.
   */
  deleteBoard(boardId: string, context?: KanbanWriteContext): KanbanBoard {
    return writeKanban(
      {
        kind: 'board.deleted',
        boardId: null,
        actor: context?.actor,
        payload: (board: KanbanBoard) => ({ name: board.name, board: board.id }),
      },
      () => {
        const board = requireDeletableBoard(boardId);
        kanbanEventsDb.forgetBoard(boardId);
        kanbanBoardsDb.deleteBoard(boardId);
        return board;
      }
    );
  },
};
