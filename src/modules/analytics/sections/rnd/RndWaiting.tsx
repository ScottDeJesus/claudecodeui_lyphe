import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { RndFeatureReading } from '@/shared/analytics-types';
import { Rule } from '@/shared/ui';
import { RndFeatureRow } from '@/modules/analytics/sections/rnd/RndFeatureRow';

type RndWaitingProps = {
  /** The features with no number to compare yet: no measure named, not built, or a reading that failed. Never empty. */
  features: RndFeatureReading[];
  /** Opens another Analytics section by its id: a feature's own tab. */
  onOpenSection: (id: string) => void;
};

/**
 * THE FEATURES WITH NO NUMBER YET, IN ONE QUIET GROUP UNDER THE MEASURED ONES, never between them: each is a line with
 * the roadmap's word for it and why it has no number. Only a reading that failed wears a colour, the section's one red.
 *
 * Rendered by RndReadingsSection, last, and only when a feature waits. Nothing else mounts it.
 */
export function RndWaiting({ features, onOpenSection }: RndWaitingProps) {
  const { t } = useTranslation('common');
  const headingId = useId();

  return (
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby={headingId} data-rnd-waiting>
      <Rule id={headingId} end={features.length.toLocaleString()}>
        {t('analytics.rnd.waiting.title')}
      </Rule>
      <ul className="flex min-w-0 flex-col divide-y divide-border">
        {features.map((feature) => (
          <RndFeatureRow key={feature.candidate} feature={feature} onOpenSection={onOpenSection} />
        ))}
      </ul>
    </section>
  );
}
