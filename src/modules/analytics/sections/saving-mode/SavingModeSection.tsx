import { useTranslation } from 'react-i18next';

import type { SavingModeAnalytics } from '@/shared/saving-mode-types';
import { AnalyticsSectionFrame } from '@/modules/analytics/AnalyticsSectionFrame';
import { useAnalyticsSection } from '@/modules/analytics/hooks/useAnalyticsSection';
import { SavingBuildCharts } from '@/modules/analytics/sections/saving-mode/SavingBuildCharts';
import { SavingKindCharts } from '@/modules/analytics/sections/saving-mode/SavingKindCharts';

const MS_PER_S = 1000;

/** A JSON object: not null, not an array. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** An object whose every named key holds a number. */
function hasNumbers(value: unknown, keys: readonly string[]): boolean {
  return isRecord(value) && keys.every((key) => typeof value[key] === 'number');
}

/** The answer as the route carried it, checked key by key at the top; anything else is no answer. It never throws. */
function narrowSavingMode(data: unknown): SavingModeAnalytics | null {
  if (!isRecord(data) || !hasNumbers(data, ['days', 'generated_at', 'since'])) return null;
  if (!(data.records_from === null || typeof data.records_from === 'number')) return null;
  if (!hasNumbers(data.left_out, ['no_record', 'other_provider', 'unreadable']) || !hasNumbers(data.launches, ['tally', 'priced'])) return null;
  if (![data.bands, data.kinds, data.builds].every(Array.isArray)) return null;
  // The rows are carried as the verb printed them: the server's reader narrowed the same keys, and the verb is the one writer of their shape.
  return data as SavingModeAnalytics;
}

/**
 * USAGE-SAVING MODE: builds one session made whole (a feature, a bug card or an inline build) against the ordinary pipeline's, from
 * `GET /api/analytics/saving-mode?days=N` (the house's `saving-mode` verb, which reads the build records and calls no model). Drawn
 * as charts in the Code Mode section's language: each kind's cost per build first, then per file, tokens and time; then each
 * single build's cost by gate, its cost per file beside ordinary builds of its size, and cost over time. What was counted which
 * way and what was left out stands in small words under the charts. Used by the analytics module's section registry
 * (`registry.ts`), loaded lazily.
 */
export function SavingModeSection({ days }: { days: number }) {
  const { reading, refresh } = useAnalyticsSection<SavingModeAnalytics>('saving-mode', days, narrowSavingMode);

  return (
    <AnalyticsSectionFrame reading={reading} refresh={refresh} takenAt={(answer) => answer.generated_at}>
      {(answer) => <SavingModeAnswer answer={answer} />}
    </AnalyticsSectionFrame>
  );
}

/** The section as drawn from one answer: the frame's children, spaced by the frame. */
function SavingModeAnswer({ answer }: { answer: SavingModeAnalytics }) {
  const { t } = useTranslation('common');
  const { days, since, records_from: recordsFrom, left_out: leftOut, launches } = answer;
  // The single-session builds, costliest first: every per-build chart draws them in this one order.
  const singles = answer.builds.filter((build) => build.arm === 'single').sort((a, b) => b.cost_usd - a.cost_usd);
  const keptFrom = recordsFrom !== null && recordsFrom > since ? new Date(recordsFrom * MS_PER_S).toLocaleDateString(undefined, { month: 'long', day: 'numeric' }) : null;

  return (
    <>
      <SavingKindCharts kinds={answer.kinds} />
      <SavingBuildCharts builds={singles} kinds={answer.kinds} bands={answer.bands} />
      <div className="flex flex-col gap-1 text-xs text-muted-foreground" data-saving-mode="accounted">
        <p>{t('analytics.savingMode.about', { days })}</p>
        <p data-saving-fairness="">{t('analytics.savingMode.fairness')}</p>
        <p>{t('analytics.savingMode.basis', { tally: launches.tally.toLocaleString(), priced: launches.priced.toLocaleString() })}</p>
        <p>
          {t('analytics.savingMode.leftOut', {
            noRecord: leftOut.no_record.toLocaleString(),
            otherProvider: leftOut.other_provider.toLocaleString(),
            unreadable: leftOut.unreadable.toLocaleString(),
          })}
        </p>
        {keptFrom !== null && <p>{t('analytics.savingMode.kept', { date: keptFrom })}</p>}
      </div>
    </>
  );
}
