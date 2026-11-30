import { kanbanBoardsService, kanbanCardsService } from '@/modules/kanban/index.js';
import { closeTicket } from '@/modules/kanban-dispatch/index.js';
import type { CerberusReadInputs } from '@/shared/cerberus-types.js';
import { AppError } from '@/shared/utils.js';

import { startDiagnosis } from '../diagnosis/diagnosis.service.js';
import { checkDetail } from '../read-model/check-detail.js';

import { cardOf, factsOf, openTicketOf, readWorld, redCheckOf, troubleOf, type FixWorld } from './fix-facts.js';
import { isAtWork, planFix } from './fix-plan.js';
import { recordFixAct, replan } from './fix-pipeline.service.js';
import { isStillWalked, stopAndClose } from './fix-stranded.js';
import { TAKEN_UP_NOTE } from './fix-words.js';

/**
 * A person's two presses on a problem the pipeline is not working (`POST /api/cerberus/fix/:node/:service/:check/...`),
 * and the sweep's take-up.
 *
 * Start again: a ticket whose card sits on Cerberus's board and is not at work goes back to To Do — the kanban module's
 * own move, the move a drag makes (409 `CERBERUS_FIX_BOARD_OFF` while the board is off); a ticket whose card sits on
 * another board is closed (`closeTicket`) and the trouble planned afresh, so it is filed on Cerberus's board — when its
 * card is still walked or waiting on an answer there, it is stopped through that board's own stop first
 * (`fix-stranded.ts`); a not-passing check (a red, or a warning) whose diagnosis failed out, that no press has asked
 * about yet, or whose diagnosis was never sized is diagnosed again, by `you`. Anything else is 409
 * `CERBERUS_FIX_NOTHING_TO_RESTART`. Close: the open ticket of a check that is no longer red is withdrawn.
 *
 * Consumers: `fix.routes.ts`, `fix-sweep.ts`.
 */

export type FixRestart = 'diagnosing' | 'queued' | 'taken up';

function refusal(code: string, message: string, statusCode = 409): AppError {
  return new AppError(message, { code, statusCode });
}

async function worldOrThrow(): Promise<FixWorld> {
  const world = await readWorld();
  if (typeof world === 'string') throw refusal('CERBERUS_FIX_HOUSE_UNREAD', `The house's tickets could not be read: ${world}`, 502);
  return world;
}

const nothingToRestart = (node: string, key: string): AppError =>
  refusal('CERBERUS_FIX_NOTHING_TO_RESTART', `Nothing about ${key} on ${node} is waiting to be started again.`);

export async function restartProblem(node: string, key: string, askedBy: string, readInputs: () => CerberusReadInputs): Promise<FixRestart> {
  const world = await worldOrThrow();
  const { check } = checkDetail(node, key, {}, readInputs());
  const trouble = troubleOf(node, key, check.status);
  const since = trouble?.redSince ?? Date.now();
  const open = openTicketOf(world, node, key);
  if (open !== null && open.board !== null) {
    const board = kanbanBoardsService.getBoard(open.board);
    if (board !== null && board.detector === 'cerberus') {
      const card = cardOf(world, open);
      if (card !== null && isAtWork(card.state)) throw nothingToRestart(node, key);
      if (!board.autonomy) throw refusal('CERBERUS_FIX_BOARD_OFF', "Cerberus's board is off: switch on Fix on its own first.");
      if (open.card === null) throw nothingToRestart(node, key);
      kanbanCardsService.moveCard(open.card, { status: 'todo' });
      recordFixAct(node, key, since, 'requeue', `ticket ${open.id}: its card was put back in To Do by ${askedBy}`);
      return 'queued';
    }
    let said = await closeTicket(open.id, TAKEN_UP_NOTE);
    if (isStillWalked(said) && open.card !== null) {
      const closed = await stopAndClose(open.id, open.card, TAKEN_UP_NOTE);
      said = `ticket ${open.id}: its card on ${board?.name ?? open.board} was stopped by ${askedBy}; ${closed}`;
    }
    recordFixAct(node, key, since, 'close', said);
    if (!said.includes('CLOSED')) throw refusal('CERBERUS_FIX_CLOSE_REFUSED', said, said.includes('REFUSED') ? 409 : 502);
    replan(node, key);
    return 'taken up';
  }

  if (trouble === null) throw nothingToRestart(node, key);
  const facts = factsOf({ node, key, label: check.label ?? key }, trouble, world);
  const { standing } = planFix(facts, Date.now());
  const startsAgain = standing.can === 'restart' && (standing.kind === 'not_worked' || standing.kind === 'watching');
  if (!startsAgain) throw nothingToRestart(node, key);
  const id = await startDiagnosis({ node, check: key, askedBy, by: 'you' }, readInputs());
  recordFixAct(node, key, trouble.redSince, 'diagnose', `diagnosis ${id} started again by ${askedBy}`);
  return 'diagnosing';
}
export async function closeProblem(node: string, key: string, by: string): Promise<void> {
  const world = await worldOrThrow();
  const open = openTicketOf(world, node, key);
  if (open === null) throw refusal('CERBERUS_FIX_NOTHING_TO_CLOSE', `${key} on ${node} has no open ticket.`);
  if (redCheckOf(node, key) !== null) {
    throw refusal('CERBERUS_FIX_STILL_RED', `${key} on ${node} is still red: its ticket stays open.`);
  }
  const said = await closeTicket(open.id, `closed by ${by}: its check is no longer red`);
  recordFixAct(node, key, Date.now(), 'close', said);
  if (!said.startsWith('CLOSED')) throw refusal('CERBERUS_FIX_CLOSE_REFUSED', said, said.startsWith('REFUSED') ? 409 : 502);
}
