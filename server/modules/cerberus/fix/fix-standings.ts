import type { CerberusFixStanding } from '@/shared/cerberus-types.js';

/**
 * Where each red check last stood in the fix pipeline, as its last plan found (`fix-pipeline.service.ts` at every plan,
 * `fix-view.ts` at every read of the Fixes page). Held in this process's memory only, never in the store: a standing is
 * read from the house each time it is planned, and this is the copy the Needs-you cards and the check sheet carry between
 * plans (`CerberusNeed.fixStanding`, `CerberusCheckDetail.fix`), which are built synchronously and cannot ask the
 * dispatcher. A check no plan has read since this process started, or one that turned green, reads null.
 */

const standings = new Map<string, CerberusFixStanding>();

/** The check's last standing, or null. */
export function fixStandingOf(node: string, key: string): CerberusFixStanding | null {
  return standings.get(`${node}/${key}`) ?? null;
}

/** Keeps the check's standing from its latest plan; null forgets it. */
export function keepStanding(node: string, key: string, standing: CerberusFixStanding | null): void {
  if (standing === null) standings.delete(`${node}/${key}`);
  else standings.set(`${node}/${key}`, standing);
}
