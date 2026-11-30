import { cerberusFixActsDb } from '@/modules/database/index.js';
import { runDispatcherCommand } from '@/modules/dispatcher/index.js';
import { kanbanBoardsService } from '@/modules/kanban/index.js';
import type { CerberusFixProblem, CerberusFixView, CerberusReadInputs } from '@/shared/cerberus-types.js';
import { sessionlessEnv } from '@/shared/child-env.js';
import { dispatcherBin } from '@/shared/dispatcher-command.js';
import { AppError } from '@/shared/utils.js';

import { buildOverview } from '../read-model/overview.js';

import {
  boardOf,
  checkOfTicketKey,
  factsOf,
  isNotPassing,
  readWorld,
  redChecks,
  troubleOf,
  type FixTrouble,
  type FixWorld, cardOf } from './fix-facts.js';
import { newestSized, planFix, atWorkStanding } from './fix-plan.js';
import { keepStanding } from './fix-standings.js';
import { sweepableCount } from './fix-sweep.js';
import { STANDING } from './fix-words.js';

/**
 * The Fixes page's one read (`GET /api/cerberus/fix`): Cerberus's board, the diagnosed lane's width, and the problems —
 * every check that is not passing — each red the watch counts, then every other failing or warn check — planned as the
 * pipeline plans it, acting on nothing; every open Cerberus ticket
 * whose check is no longer red (not worked, can close), and every open Cerberus proposal — then what turned green in the
 * last day. A card's state, hold and step are read from the dispatcher's document at each read, never stored.
 *
 * Consumer: `fix.routes.ts`.
 */

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const CONFIG_TIMEOUT_MS = 20_000;

type CheckLook = { node: string; key: string; label: string; status: string };
type TroubledCheck = { node: string; key: string; trouble: FixTrouble };

export async function fixView(inputs: CerberusReadInputs): Promise<CerberusFixView> {
  const board = kanbanBoardsService.detectorBoard('cerberus');
  const world = await readWorld();
  if (typeof world === 'string') {
    throw new AppError(`The house's tickets could not be read: ${world}`, { code: 'CERBERUS_FIX_HOUSE_UNREAD', statusCode: 502 });
  }
  const looks = checkLooks(inputs);
  const red = troubledChecks(looks).map((check) => troubleProblem(check, looks, world, inputs.now));
  const redIds = new Set(red.map((problem) => `${problem.node}/${problem.key}`));
  const stale = staleTicketProblems(world, redIds, looks);
  const shown = new Set([...redIds, ...stale.map((problem) => `${problem.node}/${problem.key}`)]);
  const problems = [...red, ...stale, ...proposalProblems(world, shown, looks)];
  return {
    board: { id: board.id, name: board.name, autonomy: board.autonomy },
    fixers: await fixersOf(),
    problems,
    sweepable: sweepableCount(problems),
    fixedLately: fixedLately(redIds, looks, inputs.now),
  };
}

/** Every check of the fleet by `<node>/<key>`: its label and status as the tab shows them. */
function checkLooks(inputs: CerberusReadInputs): Map<string, CheckLook> {
  const checks = buildOverview(inputs).nodes.flatMap((node) => node.services.flatMap((service) => service.checks));
  return new Map(
    checks.map((check) => [`${check.node}/${check.key}`, { node: check.node, key: check.key, label: check.label ?? check.key, status: check.status }])
  );
}

/** Every check with a trouble: each red the watch holds open, then every other check that is not passing. */
function troubledChecks(looks: Map<string, CheckLook>): TroubledCheck[] {
  const held = redChecks().map((red) => ({ node: red.node, key: red.key, status: lookOf(looks, red.node, red.key, 'failing').status }));
  const heldIds = new Set(held.map((check) => `${check.node}/${check.key}`));
  const others = [...looks.values()].filter((look) => isNotPassing(look.status) && !heldIds.has(`${look.node}/${look.key}`));
  return [...held, ...others].flatMap((check) => {
    const trouble = troubleOf(check.node, check.key, check.status);
    return trouble === null ? [] : [{ node: check.node, key: check.key, trouble }];
  });
}

function lookOf(looks: Map<string, CheckLook>, node: string, key: string, gone: string): CheckLook {
  return looks.get(`${node}/${key}`) ?? { node, key, label: key, status: gone };
}

function blankProblem(node: string, key: string, look: CheckLook): Omit<CerberusFixProblem, 'standing'> {
  return { node, key, label: look.label, status: look.status, since: null, sizing: null, sized: false, diagnosisId: null, ticket: null, proposalId: null, entryId: null };
}

/** A check that is not passing, planned as the pipeline would plan it now. */
function troubleProblem(red: TroubledCheck, looks: Map<string, CheckLook>, world: FixWorld, now: number): CerberusFixProblem {
  const look = lookOf(looks, red.node, red.key, 'failing');
  const facts = factsOf({ node: red.node, key: red.key, label: look.label }, red.trouble, world);
  const { standing } = planFix(facts, now);
  keepStanding(red.node, red.key, standing);
  const sizing = newestSized(facts)?.sizing ?? null;
  const ticket = facts.openTicket;
  return {
    ...blankProblem(red.node, red.key, look),
    since: red.trouble.redSince,
    standing,
    sizing,
    sized: newestSized(facts) !== null,
    diagnosisId: facts.diagnoses[0]?.id ?? null,
    ticket:
      ticket !== null && ticket.boardId !== null && ticket.cardId !== null
        ? { id: ticket.id, boardId: ticket.boardId, boardName: facts.cardBoard?.name ?? ticket.boardId, cardId: ticket.cardId }
        : null,
    proposalId: facts.openProposal?.id ?? null,
    entryId: sizing !== null && sizing.size === 'fixable' && sizing.by === 'automation' ? sizing.entry : null,
  };
}

/** Each open Cerberus ticket whose check is no longer red: its card's standing while the card is at work, else not worked, and it can be closed. */
function staleTicketProblems(world: FixWorld, redIds: Set<string>, looks: Map<string, CheckLook>): CerberusFixProblem[] {
  const problems: CerberusFixProblem[] = [];
  for (const ticket of world.tickets.filter((candidate) => candidate.endedAt === null)) {
    const check = ticket.keys.map(checkOfTicketKey).find((candidate) => candidate !== null) ?? null;
    if (check === null || redIds.has(`${check.node}/${check.key}`)) continue;
    const board = boardOf(ticket.board);
    const card = cardOf(world, ticket);
    const atWork = card === null ? null : atWorkStanding(card, board?.name ?? ticket.board ?? '');
    problems.push({
      ...blankProblem(check.node, check.key, lookOf(looks, check.node, check.key, 'gone')),
      standing: atWork ?? STANDING.staleTicket(),
      ticket:
        ticket.board !== null && ticket.card !== null
          ? { id: ticket.id, boardId: ticket.board, boardName: board?.name ?? ticket.board, cardId: ticket.card }
          : null,
    });
  }
  return problems;
}

/** Each open Cerberus proposal whose check is not already a problem above. */
function proposalProblems(world: FixWorld, shown: Set<string>, looks: Map<string, CheckLook>): CerberusFixProblem[] {
  const problems: CerberusFixProblem[] = [];
  for (const proposal of world.proposals) {
    const check = proposal.units.map(checkOfTicketKey).find((candidate) => candidate !== null) ?? null;
    if (check === null || shown.has(`${check.node}/${check.key}`)) continue;
    shown.add(`${check.node}/${check.key}`);
    problems.push({
      ...blankProblem(check.node, check.key, lookOf(looks, check.node, check.key, 'gone')),
      standing: STANDING.suggested(proposal.title),
      proposalId: proposal.id,
    });
  }
  return problems;
}

/** The checks whose red ended in the last day, newest first, once each, as the pipeline cleared them. */
function fixedLately(redIds: Set<string>, looks: Map<string, CheckLook>, now: number): CerberusFixProblem[] {
  const seen = new Set<string>(redIds);
  const problems: CerberusFixProblem[] = [];
  for (const act of cerberusFixActsDb.actedSince('clear', now - DAY_MS)) {
    const id = `${act.node}/${act.check_key}`;
    if (seen.has(id)) continue;
    seen.add(id);
    problems.push({
      ...blankProblem(act.node, act.check_key, lookOf(looks, act.node, act.check_key, 'ok')),
      since: act.since,
      standing: STANDING.fixed((act.at - act.since) / MINUTE_MS),
    });
  }
  return problems;
}

/** The diagnosed lane's width (`dispatcher card config`); 0, with one line, when the house does not answer it. */
async function fixersOf(): Promise<number> {
  try {
    const result = await runDispatcherCommand({ bin: dispatcherBin(), timeoutMs: CONFIG_TIMEOUT_MS, env: sessionlessEnv() }, ['card', 'config', '--json']);
    const parsed: unknown = JSON.parse(result.stdout);
    if (typeof parsed === 'object' && parsed !== null && 'diagnosed_width' in parsed && typeof parsed.diagnosed_width === 'number') {
      return parsed.diagnosed_width;
    }
    console.warn('[fix] dispatcher card config answered no diagnosed_width');
  } catch (error) {
    console.warn(`[fix] dispatcher card config could not be read: ${error instanceof Error ? error.message : String(error)}`);
  }
  return 0;
}
