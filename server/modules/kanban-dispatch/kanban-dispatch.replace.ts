/**
 * The re-placing pass: an open ticket's card follows its folder when the boards' folders change.
 *
 * The placing pass (`kanban-dispatch.tickets.ts`) puts a ticket's card on the board whose folders hold the ticket's path,
 * the longest folder winning, and does it once: a placed ticket is no longer listed by `bug pending`. Without this pass a
 * board made later on a closer folder, or a board that stops naming the folder, would leave the card where it first
 * landed (2026-12-14: 184 cards of every project on Main, the one board that named folders when they were placed).
 *
 * It runs on the wakes of the `--unplaced` placing, after it (server start, a board created, a board whose folders
 * changed or that was restored), and moves each open ticket's card to the board its folder belongs to now through the
 * board's own move verb: the card keeps its id, lane, history and ticket tag, and the `card.moved` it writes is what the
 * teller turns into the dispatcher's `moved`, so the ticket and its card row follow the card.
 *
 * A card stays where it stands when no live board names its folder any more (a card is never unplaced), when it stands
 * on an archived board (archiving keeps a board's cards) or a detector's (its tickets live there whatever the folder),
 * and when the last move that brought it between boards was not a ticket door's: a person or another lane chose that
 * board, and a change of folders elsewhere does not overrule them. Nor is a card moved onto a board that runs itself: a
 * card landing there is walked, and a machine never starts a folder's backlog (the operator moves such a card himself).
 */
import { runDispatcherCommand, type CommandDependencies } from '@/modules/dispatcher/index.js';
import { kanbanBoardsService, kanbanCardsService, kanbanRosterService } from '@/modules/kanban/index.js';
import { KANBAN_BOARD_DETECTORS, type KanbanBoard } from '@/shared/kanban-types.js';
import { exitWords, failureLine, ticketTagOf } from './kanban-dispatch.tickets.js';
import { messageOf, TICKET_SOURCES } from './kanban-dispatch.tickets-read.js';

const LOG_PREFIX = '[kanban-dispatch]';
const EXIT_OK = 0;
/** The open tickets, every column: a placed one names its card. */
const OPEN_TICKETS_ARGS = ['bug', 'list', '--json'];
/** The audit kind of a card's move; a move between boards carries `fromBoard` in its payload. */
const CARD_MOVED_KIND = 'card.moved';
/** How many of a card's newest audit rows are searched for its last move between boards. */
const MOVE_HISTORY_LIMIT = 500;

/** An open ticket a card stands for, as this pass reads it from `bug list --json`. */
type PlacedTicket = { id: number; source: string; path: string };
/** How one listed row reads: a placed ticket, a ticket no card stands for yet, or why it does not read. */
type RowReading = { kind: 'placed'; ticket: PlacedTicket } | { kind: 'cardless' } | { kind: 'unread'; reason: string };
/** The card carrying a ticket's tag, and the live board it stands on. */
type StandingCard = { id: string; board: KanbanBoard };
/** A card owed a move to the board its ticket's folder belongs to now. */
type Move = { ticket: PlacedTicket; card: StandingCard; home: KanbanBoard; sortOrder: number };

/** The re-placing pass: one sweep over the open tickets' cards. */
export type TicketReplacer = { pass(): Promise<void> };

/** Creates the re-placer. `commands` runs the listing; `say` is the applier's journal, which says a repeated line once. */
export function createTicketReplacer(dependencies: { commands: CommandDependencies; say: (line: string) => void }): TicketReplacer {
  const { commands, say } = dependencies;

  /** One sweep; a failure is said and never stops the notes the applier's pass applies after it. */
  async function pass(): Promise<void> {
    try {
      await sweep();
    } catch (error) {
      say(`${LOG_PREFIX} re-placing failed: ${messageOf(error)}`);
    }
  }

  async function sweep(): Promise<void> {
    const listed = await runDispatcherCommand(commands, OPEN_TICKETS_ARGS);
    if (listed.exit !== EXIT_OK) {
      say(`${LOG_PREFIX} re-placing: dispatcher bug list ${exitWords(listed.exit)}: ${failureLine(listed)}`);
      return;
    }
    const tickets = readOrSay(listed.stdout);
    if (tickets === null) return;
    const standing = standingCardsOf(tickets);
    const moves: Move[] = [];
    for (const ticket of tickets) {
      const move = moveOwedOrNull(ticket, standing.get(ticket.id));
      if (move !== null) moves.push(move);
    }
    // A move puts its card at the bottom of its lane on the board it reaches, so moving the top card first keeps the
    // order the cards had.
    moves.sort((left, right) => left.sortOrder - right.sortOrder);
    for (const move of moves) moveCard(move);
  }

  /** The listing's placed tickets, or null after saying why it could not be read; a row that does not read is said and skipped. */
  function readOrSay(printed: string): PlacedTicket[] | null {
    let parsed: unknown;
    try {
      parsed = JSON.parse(printed);
    } catch (error) {
      say(`${LOG_PREFIX} re-placing: dispatcher bug list unreadable: ${messageOf(error)}`);
      return null;
    }
    if (!Array.isArray(parsed)) {
      say(`${LOG_PREFIX} re-placing: dispatcher bug list printed no list of tickets`);
      return null;
    }
    const rows: unknown[] = parsed;
    const tickets: PlacedTicket[] = [];
    for (const row of rows) {
      const reading = readRow(row);
      switch (reading.kind) {
        case 'placed':
          tickets.push(reading.ticket);
          break;
        case 'cardless':
          break;
        case 'unread':
          say(`${LOG_PREFIX} re-placing: a ticket this server cannot read: ${reading.reason}`);
          break;
        default:
          assertNever(reading);
      }
    }
    return tickets;
  }

  /** The move a ticket's card is owed, or null when it stands where it belongs or where it was put on purpose. */
  function moveOwedOrNull(ticket: PlacedTicket, card: StandingCard | undefined): Move | null {
    if (card === undefined || isDetectorSource(ticket.source)) return null;
    const home = kanbanBoardsService.boardForPath(ticket.path);
    if (home === null || home.id === card.board.id) return null;
    // A card landing on a board that runs itself is walked (a To Do card is queued at once and told board-on at the next
    // start), and a machine never starts a folder's backlog: the operator moves such a card there himself.
    if (home.autonomy) {
      say(`${LOG_PREFIX} ticket ${ticket.id}: its folder's board ${home.name} runs itself; the card stays on ${card.board.name}`);
      return null;
    }
    if (!standsWherePlaced(card.id)) {
      say(`${LOG_PREFIX} ticket ${ticket.id}: its card stays on ${card.board.name}, where a person or another lane moved it (its folder's board is ${home.name})`);
      return null;
    }
    return { ticket, card, home, sortOrder: kanbanCardsService.getCard(card.id).sortOrder };
  }

  /** Moves one card as its ticket's source and says so; a refused move is said and the rest go on. */
  function moveCard(move: Move): void {
    const { ticket, card, home } = move;
    try {
      kanbanBoardsService.moveCardToBoard(card.id, { boardId: home.id }, { actor: ticket.source });
      say(`${LOG_PREFIX} RE-PLACED ticket ${ticket.id} — ${card.board.name} → ${home.name}`);
    } catch (error) {
      say(`${LOG_PREFIX} ticket ${ticket.id}: its card could not move from ${card.board.name} to ${home.name}: ${messageOf(error)}`);
    }
  }

  return { pass };
}

/** One `bug list --json` row, read at the edge. */
function readRow(row: unknown): RowReading {
  if (!isRecord(row)) return { kind: 'unread', reason: 'a row that is not an object' };
  const { id, source, path: folder, card } = row;
  if (typeof id !== 'number' || !Number.isInteger(id)) return { kind: 'unread', reason: 'a row with no whole-number id' };
  if (typeof source !== 'string' || typeof folder !== 'string') return { kind: 'unread', reason: `ticket ${id} names no source or path` };
  if (typeof card !== 'string') return { kind: 'cardless' };
  return { kind: 'placed', ticket: { id, source, path: folder } };
}

/**
 * Where each listed ticket's card stands: the card carrying its tag on a live board that is no detector's. An archived
 * board is not read (archiving keeps its cards), nor a detector's (its tickets live there whatever their folder).
 */
function standingCardsOf(tickets: readonly PlacedTicket[]): Map<number, StandingCard> {
  const ticketByTag = new Map<string, number>();
  for (const ticket of tickets) ticketByTag.set(ticketTagOf(ticket.id), ticket.id);
  const standing = new Map<number, StandingCard>();
  for (const board of kanbanBoardsService.listBoards().boards) {
    if (board.detector !== null) continue;
    for (const card of kanbanRosterService.boardCards(board.id)) {
      const ticketId = ticketOfTags(card.tags, ticketByTag);
      if (ticketId !== null && !standing.has(ticketId)) standing.set(ticketId, { id: card.id, board });
    }
  }
  return standing;
}

/** The listed ticket a card's tags name, or null. */
function ticketOfTags(tags: readonly string[], ticketByTag: ReadonlyMap<string, number>): number | null {
  for (const tag of tags) {
    const ticketId = ticketByTag.get(tag);
    if (ticketId !== undefined) return ticketId;
  }
  return null;
}

/**
 * Whether a card stands where the placing put it: no move between boards is in its history, or the latest was a ticket
 * door's (this pass moves a card as its ticket's source). A move by anyone else, a person at the board or another lane,
 * chose that board on purpose.
 */
function standsWherePlaced(cardId: string): boolean {
  const history = kanbanBoardsService.listEvents({ cardId, limit: MOVE_HISTORY_LIMIT });
  const lastMove = history.find((event) => event.kind === CARD_MOVED_KIND && typeof event.payload.fromBoard === 'string');
  return lastMove === undefined || TICKET_SOURCES.has(lastMove.actor);
}

/** Whether a ticket's source is a detector that owns a board of its own. */
function isDetectorSource(source: string): boolean {
  return KANBAN_BOARD_DETECTORS.some((detector) => detector === source);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertNever(value: never): never {
  throw new Error(`unhandled row reading: ${JSON.stringify(value)}`);
}
