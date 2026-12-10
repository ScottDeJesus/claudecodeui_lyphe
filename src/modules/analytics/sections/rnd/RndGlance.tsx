import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { RndFeatureReading } from '@/shared/analytics-types';
import { Readout, Rule } from '@/shared/ui';
import { IDLE_DAYS, glanceOf } from '@/modules/analytics/sections/rnd/rndReadingFigures';

type RndGlanceProps = {
  /** Every feature adopted from R&D, measured or not. */
  features: RndFeatureReading[];
};

/**
 * THE SECTION'S FIRST ANSWER: ARE THE FEATURES ADOPTED FROM R&D DOING WHAT THEIR SPIKES PROMISED. The large figure is
 * how many read better than their spike's number, of those measured; it wears the good green only when every measured
 * one does, and a feature that reads worse is said first on its note's line in the warn gold, so a quiet section reads
 * quiet and one worse number is seen.
 *
 * Beside it stand the counts it is read against: how many were adopted, how many of those are built and answer their
 * measure, and how many were used in the last IDLE_DAYS days, of those that say when they were last used. With none
 * saying so, that last figure is not known, and is never a zero. Counts only: every figure counts rows by the
 * dispatcher's own words.
 *
 * Rendered by RndReadingsSection, first. Nothing else mounts it.
 */
export function RndGlance({ features }: RndGlanceProps) {
  const { t } = useTranslation('common');
  const headingId = useId();
  const count = (figure: number) => figure.toLocaleString();
  const unknownLabel = t('analytics.rnd.noReading');
  const { adopted, measured, better, worse, reporting, usedLately } = glanceOf(features, Date.now());
  const waiting = adopted - measured;

  return (
    <section className="flex min-w-0 flex-col gap-4" aria-labelledby={headingId} data-rnd-glance>
      <Rule id={headingId}>{t('analytics.rnd.title')}</Rule>

      <div className="grid grid-cols-2 items-start gap-x-6 gap-y-7 lg:grid-cols-4 lg:gap-x-8">
        <div className="col-span-2 min-w-0 lg:col-span-1" data-rnd-glance-better>
          <Readout
            size="lg"
            label={t('analytics.rnd.glance.better')}
            value={better}
            tone={measured > 0 && better === measured ? 'positive' : undefined}
            change={worse > 0 ? { words: t('analytics.rnd.glance.worse', { count: worse }), tone: 'warn' } : undefined}
            note={measured > 0 ? t('analytics.rnd.glance.betterNote', { measured: count(measured) }) : t('analytics.rnd.glance.betterNone')}
            unknownLabel={unknownLabel}
          />
        </div>

        <Readout
          label={t('analytics.rnd.glance.adopted')}
          value={adopted}
          note={waiting > 0 ? t('analytics.rnd.glance.adoptedWaiting', { waiting: count(waiting) }) : t('analytics.rnd.glance.adoptedAll')}
          unknownLabel={unknownLabel}
        />
        <Readout
          label={t('analytics.rnd.glance.measured')}
          value={measured}
          note={t('analytics.rnd.glance.measuredNote', { adopted: count(adopted) })}
          unknownLabel={unknownLabel}
        />
        <Readout
          label={t('analytics.rnd.glance.usedLately', { days: IDLE_DAYS })}
          value={reporting > 0 ? usedLately : null}
          note={reporting > 0 ? t('analytics.rnd.glance.usedLatelyNote', { reporting: count(reporting) }) : t('analytics.rnd.glance.usedLatelyNone')}
          unknownLabel={unknownLabel}
        />
      </div>
    </section>
  );
}
