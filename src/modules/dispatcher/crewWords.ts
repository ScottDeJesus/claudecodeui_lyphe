import type { DispatcherPhase } from '@/shared/types';

/**
 * THE CREW A PHASE WAS GIVEN, in the words its row and its Now line draw beside the builder. Both are data words (a type's
 * key, souls' names), drawn as written.
 *
 * Used by `PlanPhaseRow` and `PlanNow`.
 */

/** The type of work a phase was cut as, with its case when it has one (`screen · new-flow`); null for a phase cut before types. */
export function workWordOf(phase: DispatcherPhase): string | null {
  const work = phase.work ?? '';
  if (work === '') return null;
  return phase.case ? `${work} · ${phase.case}` : work;
}

/** Every soul that reviews the phase (`athena + argus`), only when more than one does: one reviewer is the default and says nothing. */
export function reviewersWordOf(phase: DispatcherPhase): string | null {
  const reviewers = phase.reviewers ?? [];
  return reviewers.length > 1 ? reviewers.join(' + ') : null;
}
