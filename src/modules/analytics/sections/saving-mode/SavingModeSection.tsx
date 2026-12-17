import { useTranslation } from 'react-i18next';

import type { SavingModeAnalytics } from '@/shared/saving-mode-types';
import { AnalyticsSectionFrame } from '@/modules/analytics/AnalyticsSectionFrame';
import { useAnalyticsSection } from '@/modules/analytics/hooks/useAnalyticsSection';
import { SavingKindBlock } from '@/modules/analytics/sections/saving-mode/SavingKindBlock';
import { SavingBuildsTable, SavingGatesTable } from '@/modules/analytics/sections/saving-mode/SavingTables';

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
  if (![data.bands, data.kinds, data.gates, data.builds].every(Array.isArray)) return null;
  // The rows are carried as the verb printed them: the server's reader narrowed the same keys, and the verb is the one writer of their shape.
  return data as SavingModeAnalytics;
}

/**
 * USAGE-SAVING MODE: builds one session made whole (a feature, a bug card or an inline build) against the ordinary pipeline's, from
 * `GET /api/analytics/saving-mode?days=N` (the house's `saving-mode` verb, which reads the build records and calls no model). Each
 * kind's medians per build lead, a single build's figures signed against the ordinary ones; then the single sessions' gates, and
 * each single build beside ordinary builds of its size. Used by the analytics module's section registry (`registry.ts`), loaded lazily.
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
  const singles = answer.builds.filter((build) => build.arm === 'single');
  const keptFrom = recordsFrom !== null && recordsFrom > since ? new Date(recordsFrom * MS_PER_S).toLocaleDateString(undefined, { month: 'long', day: 'numeric' }) : null;

  return (
    <>
      <div className="flex flex-col gap-1 text-xs text-muted-foreground" data-saving-mode="accounted">
        <p className="text-sm text-foreground">{t('analytics.savingMode.about', { days })}</p>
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
      {answer.kinds.map((row) => (
        <SavingKindBlock key={row.kind} row={row} />
      ))}
      <SavingGatesTable gates={answer.gates} days={days} />
      <SavingBuildsTable builds={singles} bands={answer.bands} days={days} />
    </>
  );
}
