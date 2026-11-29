import type { CerberusFixProblem, CerberusFixSweepSkip } from '@/shared/cerberus-types.js';

/**
 * The sweep's one judgment, pure: given a problem as the Fixes view planned it, take it up or leave it alone, and why.
 * It reads the standing `planFix` already computed and adds no rule of its own:
 *
 * - muted (the tab shows the check `muted`) — left alone: a mute means leave it alone;
 * - a diagnosis already running for the check, or a take-up an earlier sweep holds for it — left alone;
 * - not worked and Start again is offered (`can: 'restart'`) — taken up by the person's own Start again;
 * - diagnosing with no diagnosis running — the pipeline's diagnosis did not start: taken up by planning it again;
 * - a ticket queued, being fixed or asking — left alone: it is being worked;
 * - offered (one command, an automation switched off, his own hand) — left alone: that press stays his;
 * - anything else (watching its hour, a suggested feature, a stale ticket to close, fixed) — nothing to start.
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

export function sweepVerdict(problem: CerberusFixProblem, underWay: SweepUnderWay): SweepVerdict {
  if (problem.status === MUTED_STATUS) return { skip: 'muted' };
  if (underWay !== null) return { skip: underWay };
  const { kind, can } = problem.standing;
  switch (kind) {
    case 'not_worked':
      return can === 'restart' ? { take: 'restart' } : { skip: 'nothing' };
    case 'diagnosing':
      return problem.since !== null ? { take: 'replan' } : { skip: 'nothing' };
    case 'queued':
    case 'fixing':
    case 'asking':
      return { skip: 'ticket' };
    case 'offered':
      return { skip: 'offered' };
    case 'watching':
    case 'suggested':
    case 'fixed':
      return { skip: 'nothing' };
    default:
      return assertNever(kind);
  }
}

function assertNever(value: never): never {
  throw new Error(`A standing the sweep does not know: ${String(value)}`);
}
