import type { CerberusFixProblem, CerberusFixSweepSkip } from '@/shared/cerberus-types.js';

import { PROPOSAL_ENDED_WORDS } from './fix-words.js';

/**
 * The sweep's one judgment, pure: given a problem as the Fixes view planned it, take it up or leave it alone, and why.
 * A sweep reaches every check that is not passing — failing and warn — and leaves each with a fix (a ticket on Cerberus's
 * board, an offered one-command cure or automation) or a suggested feature. It reads the standing `planFix` computed:
 *
 * - muted (the tab shows the check `muted`) — left alone: a mute means leave it alone;
 * - a diagnosis already running for the check, or a take-up an earlier sweep holds for it — left alone;
 * - Start again offered (`can: 'restart'`): a warning or a red under its hour no press has asked about, a diagnosis that
 *   failed out, an old size this center no longer reads — taken up by the person's own Start again;
 * - not worked with nothing to press (a filing or a suggestion that did not land) — taken up by planning it again; a
 *   suggested feature that was promoted or dismissed is an ending, left alone;
 * - diagnosing with no diagnosis running, being filed with no ticket yet, being suggested with no proposal yet — the
 *   pipeline's act did not happen: taken up by planning it again;
 * - a ticket queued, being fixed or asking on Cerberus's board — left alone: it is being worked; the same on another
 *   board is STRANDED and taken up by Start again, which stops its card there and files it on Cerberus's board;
 * - offered (one command, an automation switched off or capped) — left alone: that is the fix, and the press stays his;
 * - a suggested feature, a stale ticket to close, fixed — nothing to start.
 *
 * Consumer: `fix-sweep.ts`.
 */

/** How a problem is taken up: the person's Start again (`restartProblem`), or the pipeline's own plan (`replan`). */
export type SweepTake = 'restart' | 'replan';
export type SweepVerdict = { take: SweepTake } | { skip: CerberusFixSweepSkip };
/** Why a problem is already under way: a diagnosis of it is running, or an earlier sweep holds its take-up. */
export type SweepUnderWay = 'diagnosing' | 'waiting' | null;

/** The status the tab shows for a muted check. */
const MUTED_STATUS = 'muted';

export function sweepVerdict(problem: CerberusFixProblem, underWay: SweepUnderWay, cerberusBoardId: string): SweepVerdict {
  if (problem.status === MUTED_STATUS) return { skip: 'muted' };
  if (underWay !== null) return { skip: underWay };
  const { kind, can } = problem.standing;
  const isTroubled = problem.since !== null;
  switch (kind) {
    case 'not_worked':
      if (can === 'restart') return { take: 'restart' };
      return can === null && isTroubled && problem.standing.words !== PROPOSAL_ENDED_WORDS ? { take: 'replan' } : { skip: 'nothing' };
    case 'watching':
      return can === 'restart' ? { take: 'restart' } : { skip: 'nothing' };
    case 'diagnosing':
      return isTroubled ? { take: 'replan' } : { skip: 'nothing' };
    case 'queued':
      if (problem.ticket === null && isTroubled) return { take: 'replan' };
      return isStranded(problem, cerberusBoardId) ? { take: 'restart' } : { skip: 'ticket' };
    case 'fixing':
    case 'asking':
      return isStranded(problem, cerberusBoardId) ? { take: 'restart' } : { skip: 'ticket' };
    case 'offered':
      return { skip: 'offered' };
    case 'suggested':
      return problem.proposalId === null && isTroubled ? { take: 'replan' } : { skip: 'nothing' };
    case 'fixed':
      return { skip: 'nothing' };
    default:
      return assertNever(kind);
  }
}

/** A ticket whose card sits on a board that is not Cerberus's: filed before Cerberus had one. */
function isStranded(problem: CerberusFixProblem, cerberusBoardId: string): boolean {
  return problem.ticket !== null && problem.ticket.boardId !== cerberusBoardId;
}

function assertNever(value: never): never {
  throw new Error(`an unknown standing reached the sweep: ${JSON.stringify(value)}`);
}
