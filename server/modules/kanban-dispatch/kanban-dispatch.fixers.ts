import express from 'express';

import { firstLine, runDispatcherCommand, type CommandDependencies } from '@/modules/dispatcher/index.js';
import { kanbanBoardsService } from '@/modules/kanban/index.js';

/**
 * EACH BOARD'S OWN NUMBER OF FIXERS AT ONCE: how many of one board's cards the dispatcher walks at the same time, whatever the other
 * boards are doing. The number lives in the dispatcher's `charters/cards.toml` under `[boards]`, keyed by the board's id (which a
 * rename never changes), and its one writer is `dispatcher card config --board ID`; this file only relays it. A board with no
 * number of its own reads the dispatcher's default, so a new board starts where every board started.
 *
 *   GET /api/kanban-dispatch/boards/:boardId/fixers     -> { board, width }
 *   PUT /api/kanban-dispatch/boards/:boardId/fixers     { width } -> { board, width } as read back off the file
 *
 * Only a board CloudCLI holds and has not archived is answered (404 otherwise), so no tab left open on a gone board writes its
 * entry back. An archived or deleted board's number is dropped (`forgetBoardFixers`, on the `board.archived` and `board.deleted`
 * writes), so the file holds no board that is gone.
 */

/** Bounds the dispatcher holds a board's number (and the diagnosed lane's) to: `BOARD_WIDTH_MIN`/`MAX` in `card_config.py`. */
const WIDTH_MIN = 1;
const WIDTH_MAX = 4;
/** A board id as the dispatcher takes one (`card_told.ID_RE`): checked here so a crafted id is a 400 and never an argument. */
const BOARD_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const EXIT_OK = 0;
const EXIT_REFUSED = 2;
const STATUS_BAD_REQUEST = 400;
const STATUS_NOT_FOUND = 404;
const STATUS_BAD_GATEWAY = 502;

type BoardFixers = { board: string; width: number };
type CommandOutput = { exit: number | null; stdout: string; stderr: string };

/** A whole number inside the dispatcher's bounds; anything else never reaches it. */
export function isWidth(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= WIDTH_MIN && value <= WIDTH_MAX;
}

/** Only an answer naming this board and a width in bounds is a reading; any other print is the dispatcher failing. */
function fixersOf(printed: string, board: string): BoardFixers | null {
  try {
    const parsed: unknown = JSON.parse(printed);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const { board: named, width } = parsed as { board?: unknown; width?: unknown };
    return named === board && isWidth(width) ? { board, width } : null;
  } catch (error) {
    console.error(`kanban-dispatch: card config --board ${board} reply was not JSON: ${String(error)}`);
    return null;
  }
}

function failureOf(board: string, result: CommandOutput): string {
  const how = result.exit === null ? 'did not answer' : `exited ${result.exit}`;
  const detail = firstLine(result.stderr) || firstLine(result.stdout) || 'printed nothing it could read';
  return `dispatcher card config --board ${board} ${how}: ${detail}`;
}

/** One relay: the dispatcher's refusal is the caller's 400, a readable answer a 200, anything else a 502 that says which. */
async function relay(commands: CommandDependencies, board: string, flags: string[], response: express.Response): Promise<void> {
  const result = await runDispatcherCommand(commands, ['card', 'config', '--board', board, ...flags, '--json']);
  if (result.exit === EXIT_REFUSED) {
    response.status(STATUS_BAD_REQUEST).json({ error: firstLine(result.stdout) });
    return;
  }
  const fixers = result.exit === EXIT_OK ? fixersOf(result.stdout, board) : null;
  if (fixers) {
    response.json(fixers);
    return;
  }
  response.status(STATUS_BAD_GATEWAY).json({ error: failureOf(board, result) });
}

/** Why this id may not be read or written, as a status and sentence; null for a live board CloudCLI holds. */
function boardProblem(boardId: string): { status: number; error: string } | null {
  if (!BOARD_ID.test(boardId)) return { status: STATUS_BAD_REQUEST, error: 'not a board id' };
  const board = kanbanBoardsService.getBoard(boardId);
  if (board === null || board.archived) return { status: STATUS_NOT_FOUND, error: `no live board ${boardId}` };
  return null;
}

/** The board's number, read and written. Mounted under `/boards` by `createKanbanDispatchRouter`. */
export function createBoardFixersRouter(commands: CommandDependencies): express.Router {
  const router = express.Router();

  router.get('/:boardId/fixers', async (request, response, next) => {
    try {
      const { boardId } = request.params;
      const problem = boardProblem(boardId);
      if (problem) {
        response.status(problem.status).json({ error: problem.error });
        return;
      }
      await relay(commands, boardId, [], response);
    } catch (error) {
      next(error);
    }
  });

  router.put('/:boardId/fixers', async (request, response, next) => {
    try {
      const { boardId } = request.params;
      const width: unknown = (request.body as { width?: unknown } | null)?.width;
      const problem = boardProblem(boardId);
      if (problem) {
        response.status(problem.status).json({ error: problem.error });
        return;
      }
      if (!isWidth(width)) {
        response.status(STATUS_BAD_REQUEST).json({ error: `width must be a whole number from ${WIDTH_MIN} to ${WIDTH_MAX}` });
        return;
      }
      await relay(commands, boardId, ['--width', String(width)], response);
    } catch (error) {
      next(error);
    }
  });

  return router;
}

/**
 * Drops an archived board's own number, so the dispatcher's file holds no board that is gone; restored, the board reads the default.
 * Never throws: the archive has already committed, and a failure is one logged line naming the board.
 */
export async function forgetBoardFixers(commands: CommandDependencies, boardId: string, logError: (line: string) => void): Promise<void> {
  try {
    const result = await runDispatcherCommand(commands, ['card', 'config', '--board', boardId, '--forget', '--json']);
    if (result.exit !== EXIT_OK) logError(`[kanban-dispatch] archived board ${boardId}: ${failureOf(boardId, result)}`);
  } catch (error) {
    logError(`[kanban-dispatch] archived board ${boardId}: could not forget its fixers: ${String(error)}`);
  }
}
