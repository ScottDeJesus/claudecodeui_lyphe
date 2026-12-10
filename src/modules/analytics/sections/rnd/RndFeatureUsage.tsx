import { useTranslation } from 'react-i18next';

import type { RndFeatureReading, RndMeasure } from '@/shared/analytics-types';
import { Readout } from '@/shared/ui';
import { IDLE_DAYS, dayWordsOf, isIdle, lastUsedAgeOf } from '@/modules/analytics/sections/rnd/rndReadingFigures';

type RndFeatureUsageProps = {
  /** One adopted feature whose reading was taken, as dispatcher rnd readings prints it. */
  feature: RndFeatureReading;
  /** Which way the measure is better: the words under the trend say it, so the line is read the right way up. */
  better: RndMeasure['better'];
};

/**
 * HOW OFTEN A FEATURE ADOPTED FROM R&D IS USED, AND HOW LONG ITS NUMBER HAS BEEN WATCHED. Drawn by RndFeatureRow under the
 * reading of a read row, and by nothing else.
 *
 * The usage is the measure command's own count in its own unit ("57 pages asked"), with when it was last used as an age.
 * A command that reports no usage keeps the figure's place with the kit's dash and says so: no count is never a zero. A
 * last use older than IDLE_DAYS leads the note with a quiet, untoned "Not used in 14 days": a fact, not an alarm.
 *
 * Under it, one line counts the stored readings the trend above is drawn from and names which way is better.
 */
export function RndFeatureUsage({ feature, better }: RndFeatureUsageProps) {
  const { t } = useTranslation('common');
  const nowMs = Date.now();
  const { used, used_unit, last_used_at, history } = feature;
  const notReported = t('analytics.rnd.usageNotReported');
  const lastUsed = last_used_at === null ? undefined : t('analytics.rnd.lastUsed', { age: lastUsedAgeOf(last_used_at, nowMs) });

  return (
    <div className="flex min-w-0 flex-col gap-2" data-rnd-usage={used === null ? 'none' : used}>
      <Readout
        label={t('analytics.rnd.used')}
        value={used}
        unit={used_unit ?? undefined}
        note={used === null ? notReported : lastUsed}
        change={isIdle(last_used_at, nowMs) ? { words: t('analytics.rnd.idle', { days: IDLE_DAYS }) } : undefined}
        unknownLabel={notReported}
      />
      {history.length > 0 && (
        <p className="text-xs text-muted-foreground" data-rnd-history={history.length}>
          {t('analytics.rnd.readings', { count: history.length, since: dayWordsOf(history[0].day) })}
          {' · '}
          {t(better === 'lower' ? 'analytics.rnd.lowerBetter' : 'analytics.rnd.higherBetter')}
        </p>
      )}
    </div>
  );
}
