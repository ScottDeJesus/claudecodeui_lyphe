import type { TFunction } from 'i18next';

import type { CasesSuiteNight } from '@/shared/types';
import { formatShortDate } from '@/shared/utils';

/**
 * A suite's last night in words. An affected night says how many paths changed, how many cases they picked and how
 * many open breaks it looked at again, so "ran" is never read as every case of the suite; a night whose kind the
 * house did not name reads as the plain counts.
 */
export function nightLine(night: CasesSuiteNight, t: TFunction): string {
  const counts = {
    date: formatShortDate(night.day) ?? night.day,
    ran: night.ran.toLocaleString(),
    held: night.held.toLocaleString(),
    broken: night.broken.toLocaleString(),
    cannotRun: night.cannot_run.toLocaleString(),
  };
  if (night.kind === 'full') return t('kanban.dashboard.cases.nightFull', counts);
  if (night.kind !== 'affected') return t('kanban.dashboard.cases.night', counts);
  return t('kanban.dashboard.cases.nightAffected', {
    ...counts,
    changed: (night.changed_paths ?? 0).toLocaleString(),
    picked: (night.picked ?? 0).toLocaleString(),
    rechecks: (night.rechecks ?? 0).toLocaleString(),
  });
}
