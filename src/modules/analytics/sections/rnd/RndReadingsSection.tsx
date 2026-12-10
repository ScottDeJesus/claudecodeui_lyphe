import { useTranslation } from 'react-i18next';

import type { RndReadingsAnalytics } from '@/shared/analytics-types';
import { EmptyState } from '@/shared/ui';
import { AnalyticsSectionFrame } from '@/modules/analytics/AnalyticsSectionFrame';
import { useAnalyticsSection } from '@/modules/analytics/hooks/useAnalyticsSection';
import { isMeasured, narrowRndReadings } from '@/modules/analytics/sections/rnd/rndReadingFigures';
import { RndCompare } from '@/modules/analytics/sections/rnd/RndCompare';
import { RndGlance } from '@/modules/analytics/sections/rnd/RndGlance';
import { RndWaiting } from '@/modules/analytics/sections/rnd/RndWaiting';

type RndReadingsSectionProps = {
  /** The panel's window. This section offers none: its numbers are read as they stand now. */
  days: number;
  /** The panel's own way to open another section, for a feature that has a tab of its own. */
  openSection: (id: string) => void;
};

/**
 * THE R&D SECTION OF THE ANALYTICS AREA: every feature adopted from R&D, and whether it is doing what its spike promised.
 * Its one read is GET /api/analytics/rnd, the answer of dispatcher rnd readings, and the frame draws the read's states
 * around it: reading, not answering, answered, and a newer answer on its way. A reading is taken when the section is
 * opened or refreshed, so the frame's line says how old the numbers are.
 *
 * AN ANSWER IS DRAWN IN THE ORDER IT IS ASKED. First the glance: how many read better than their spike, of how many
 * measured and adopted, and how many are in use. Then the measured features, one line each, the spike's number against
 * the number now. Last, apart and quiet, the features that have no number yet. Inside each band the features keep the
 * dispatcher's order, the newest adoption first, so a row is where it was last time.
 *
 * Nothing adopted yet says so and draws nothing else.
 */
export function RndReadingsSection({ days, openSection }: RndReadingsSectionProps) {
  const { reading, refresh } = useAnalyticsSection<RndReadingsAnalytics>('rnd', days, narrowRndReadings);

  return (
    <AnalyticsSectionFrame reading={reading} refresh={refresh} takenAt={(answer) => Date.parse(answer.generated_at) / 1000}>
      {(answer) => <RndReadingsAnswer answer={answer} openSection={openSection} />}
    </AnalyticsSectionFrame>
  );
}

/** The section as drawn from one answer: the frame's children. Rendered by the Body above, and by nothing else. */
function RndReadingsAnswer({ answer, openSection }: { answer: RndReadingsAnalytics; openSection: (id: string) => void }) {
  const { t } = useTranslation('common');
  const { features } = answer;

  if (features.length === 0) {
    return <EmptyState title={t('analytics.rnd.empty.title')} message={t('analytics.rnd.empty.message')} />;
  }

  const waiting = features.filter((feature) => !isMeasured(feature));

  return (
    // The three bands, spaced as the frame spaces a section's own.
    <div className="flex min-w-0 flex-col gap-9" data-rnd-readings>
      <RndGlance features={features} />
      <RndCompare features={features.filter(isMeasured)} onOpenSection={openSection} />
      {waiting.length > 0 && <RndWaiting features={waiting} onOpenSection={openSection} />}
    </div>
  );
}
