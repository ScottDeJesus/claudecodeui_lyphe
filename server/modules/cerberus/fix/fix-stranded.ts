import { kanbanCardsService } from '@/modules/kanban/index.js';
import { closeTicket } from '@/modules/kanban-dispatch/index.js';

/**
 * A STRANDED TICKET: one filed before Cerberus had a board, whose card on another board is being walked or waits on an
 * answer, so `bug close` refuses it ("stop it on its board first"). The sweep (or Start again) stops that card through the
 * board's own stop door — the move to Not ready, which the board tells the dispatcher as `stopped` whatever its switch
 * reads (`kanban-dispatch.tell.ts`), and which keeps the ticket open — then closes the ticket with the taken-up note, so
 * the next plan files it again on Cerberus's board.
 *
 * The board tells the stop on its own chain after the move commits, and until it lands `bug close` still refuses. So the
 * close is asked again, `CLOSE_TRIES` times in all, `CLOSE_GAP_MS` apart: a bounded retry of one refusal while a tell this
 * process sent is delivered, not a watch. Still refused after them, the refusal is the answer and the card stays stopped:
 * the next press finds it not at work and closes it on the ordinary path.
 *
 * Consumer: `fix-restart.ts`.
 */

/** The board's stop: a card moved to Not ready stops its walk and keeps its ticket open. */
const NOT_READY = 'not_ready';
const CLOSE_TRIES = 6;
const CLOSE_GAP_MS = 2_000;
/** The dispatcher's refusal of a close while the card is still walked or waiting on an answer. */
const STILL_WALKED = /^REFUSED.*(being walked|stop it on its board|asking|waiting on)/i;

/** Whether a close was refused because the ticket's card is still at work on its board. */
export function isStillWalked(said: string): boolean {
  return STILL_WALKED.test(said);
}

/** Stops the card on its board, then closes its ticket with `note`; answers the close's last line. */
export async function stopAndClose(ticketId: number, cardId: string, note: string): Promise<string> {
  kanbanCardsService.moveCard(cardId, { status: NOT_READY });
  let said = '';
  for (let attempt = 1; attempt <= CLOSE_TRIES; attempt += 1) {
    said = await closeTicket(ticketId, note);
    if (!isStillWalked(said)) return said;
    if (attempt < CLOSE_TRIES) await new Promise((resolve) => setTimeout(resolve, CLOSE_GAP_MS));
  }
  return said;
}
