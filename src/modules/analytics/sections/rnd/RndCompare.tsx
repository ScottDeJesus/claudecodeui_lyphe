import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { RndFeatureReading } from '@/shared/analytics-types';
import { EmptyState, Rule } from '@/shared/ui';
import { RndFeatureRow } from '@/modules/analytics/sections/rnd/RndFeatureRow';

type RndCompareProps = {
  /** The measured features, the newest adoption first, as the dispatcher orders them. */
  features: RndFeatureReading[];
  /** Opens another Analytics section by its id: a feature's own tab. */
  onOpenSection: (id: string) => void;
};

/**
 * EVERY MEASURED FEATURE, ONE LINE EACH: THE SPIKE'S NUMBER AGAINST THE NUMBER NOW. The lines stand in the answer's own
 * order, so a feature is where it was last time, and each is the same four columns, so numbers, bars and usage are
 * compared down the page. The heading's end counts the lines.
 *
 * With no feature measured yet the heading stays and its place says when one will show.
 *
 * Rendered by RndReadingsSection, second. Nothing else mounts it.
 */
export function RndCompare({ features, onOpenSection }: RndCompareProps) {
  const { t } = useTranslation('common');
  const headingId = useId();

  if (features.length === 0) {
    return (
      <section className="flex min-w-0 flex-col gap-3" aria-labelledby={headingId} data-rnd-compare="empty">
        <Rule id={headingId}>{t('analytics.rnd.compare.title')}</Rule>
        <EmptyState title={t('analytics.rnd.compare.empty.title')} message={t('analytics.rnd.compare.empty.message')} />
      </section>
    );
  }

  return (
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby={headingId} data-rnd-compare>
      <Rule id={headingId} end={features.length.toLocaleString()}>
        {t('analytics.rnd.compare.title')}
      </Rule>
      <p className="max-w-prose text-xs text-muted-foreground">{t('analytics.rnd.compare.about')}</p>
      <ul className="flex min-w-0 flex-col divide-y divide-border">
        {features.map((feature) => (
          <RndFeatureRow key={feature.candidate} feature={feature} onOpenSection={onOpenSection} />
        ))}
      </ul>
    </section>
  );
}
