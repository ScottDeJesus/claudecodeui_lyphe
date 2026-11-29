import type { CerberusFixProblem, CerberusFixStanding, CerberusFixView } from '@/shared/cerberus-types';

/** The page's sections, in the order it draws them. */
export type FixSectionId = 'waiting' | 'notWorked' | 'fixing' | 'queued' | 'diagnosing' | 'fixed';

export const FIX_SECTIONS: readonly FixSectionId[] = ['waiting', 'notWorked', 'fixing', 'queued', 'diagnosing', 'fixed'];

/**
 * The section each standing is read under. Waiting for you is every standing whose next move is a person's: a walk's question, a
 * fix that is offered, a feature that is suggested. A check still being watched (red, not yet past its hour) waits its turn with
 * the queued tickets: nothing is reading it yet, and the next move is Cerberus's.
 */
const SECTION_OF: Record<CerberusFixStanding['kind'], FixSectionId> = {
  asking: 'waiting',
  offered: 'waiting',
  suggested: 'waiting',
  not_worked: 'notWorked',
  fixing: 'fixing',
  queued: 'queued',
  watching: 'queued',
  diagnosing: 'diagnosing',
  fixed: 'fixed',
};

/** The size a row says: what the diagnosis sized it, or that a diagnosis ended with no cause. */
export type FixPill = 'fixable' | 'feature' | 'noCause';

/** The catalog entry an automation's row offers: its name, its own "Run it on its own" switch, and whether a run of it is out. */
export type FixEntry = { id: string; name: string; auto: boolean; running: boolean };

/** The page's read: out, failed, or answered. */
export type FixReading = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; view: CerberusFixView };

/** A problem's key on the page: its node and its check. */
export function problemId(problem: CerberusFixProblem): string {
  return problem.node + '/' + problem.key;
}

/** The sections that hold something, in the page's order: an empty one is not drawn. */
export function fixSections(view: CerberusFixView): Array<{ id: FixSectionId; problems: CerberusFixProblem[] }> {
  const all = [...view.problems, ...view.fixedLately];
  return FIX_SECTIONS
    .map((id) => ({ id, problems: all.filter((problem) => SECTION_OF[problem.standing.kind] === id) }))
    .filter((section) => section.problems.length > 0);
}

/** A row's pill: its size once sized; "No cause found" for a diagnosis sized with no cause; none while nothing has read it, or its diagnosis was never sized. */
export function pillOf(problem: CerberusFixProblem): FixPill | null {
  if (problem.sizing !== null) return problem.sizing.size === 'fixable' ? 'fixable' : 'feature';
  const read = problem.sized && problem.standing.kind !== 'diagnosing' && problem.standing.kind !== 'watching';
  return read ? 'noCause' : null;
}
