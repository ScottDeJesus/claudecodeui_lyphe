import { useTranslation } from 'react-i18next';

import type { RndMeasure, RndReading } from '@/shared/analytics-types';
import { ShareBar } from '@/shared/ui';
import { againstKeyOf, barsOf, toneOf } from '@/modules/analytics/sections/rnd/rndReadingFigures';

type RndSpikeBarsProps = {
  /** The feature's measure: the spike's number, and which way is better. */
  measure: RndMeasure;
  /** The number now, and how the dispatcher says it stands against the spike's. */
  reading: RndReading;
};

/**
 * THE SPIKE'S NUMBER AGAINST THE NUMBER NOW, AS TWO LENGTHS ON ONE SCALE. The upper bar is what the spike measured, in
 * the chart's plain ink; the lower is the number now, in the tone of the dispatcher's word for it: the good green when
 * it reads better, the warn gold when worse, plain when level. Each bar's figure stands at its end, so the pair is read
 * without the row's other columns.
 *
 * READ THE RIGHT WAY UP WHICHEVER WAY IS BETTER: a shorter lower bar is the good one for a count of faults and the bad
 * one for a share read, so the line under the pair says which, in the dispatcher's words and then the measure's own
 * direction. The bars are paint; that line and the two figures are what is said.
 *
 * Rendered by RndFeatureRow, in a measured feature's line. Nothing else mounts it.
 */
export function RndSpikeBars({ measure, reading }: RndSpikeBarsProps) {
  const { t } = useTranslation('common');
  const bars = barsOf(measure, reading);
  const baseline = measure.baseline.toLocaleString();

  return (
    <div className="flex min-w-0 flex-col gap-2" data-rnd-bars={reading.against}>
      <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_minmax(3.5rem,auto)] items-center gap-x-3 gap-y-1.5 text-xs">
        <span className="text-muted-foreground">{t('analytics.rnd.compare.spike')}</span>
        <ShareBar share={bars.spike} />
        <span className="text-right text-muted-foreground tabular-nums">{baseline}</span>
        <span className="font-medium text-foreground">{t('analytics.rnd.now')}</span>
        <ShareBar share={bars.now} tone={toneOf(reading.against)} />
        <span className="text-right font-medium text-foreground tabular-nums">{reading.value.toLocaleString()}</span>
      </div>
      <p className="text-xs text-muted-foreground">
        {t(againstKeyOf(reading.against), { baseline })}
        {' · '}
        {t(measure.better === 'lower' ? 'analytics.rnd.lowerBetter' : 'analytics.rnd.higherBetter')}
      </p>
    </div>
  );
}
