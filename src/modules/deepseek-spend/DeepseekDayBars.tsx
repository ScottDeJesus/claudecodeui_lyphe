import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { count, tokens, usd } from '@/modules/jev';
import type { DeepseekDay } from '@/shared/types';
import { DayChart, SegmentedControl } from '@/shared/ui';

/** What the days can measure. */
type DeepseekMeasure = 'usd' | 'outings' | 'tokens';
const MEASURES: DeepseekMeasure[] = ['usd', 'outings', 'tokens'];

/**
 * DEEPSEEK, A DAY AT A TIME, on the kit's `DayChart`. Spend is two lines on one scale: what each day cost as its rows were
 * priced, and what the same rows would have cost at the list rate (dashed), so the room between the lines is what the
 * off-peak hours saved. Outings and tokens are a column a day. The day under the pointer is read out.
 *
 * Rendered by `DeepseekBurn`, under the balance and its three tiles.
 */
export function DeepseekDayBars({ days }: { days: DeepseekDay[] }) {
  const { t } = useTranslation();
  // Which measure the days show.
  const [measure, setMeasure] = useState<DeepseekMeasure>('usd');

  const words: Record<DeepseekMeasure, string> = {
    usd: t('deepseekUsage.chart.measure.usd', { defaultValue: 'Spend' }),
    outings: t('deepseekUsage.chart.measure.outings', { defaultValue: 'Outings' }),
    tokens: t('deepseekUsage.chart.measure.tokens', { defaultValue: 'Tokens' }),
  };
  const paid = days.reduce((sum, day) => sum + day.usd, 0);
  const list = days.reduce((sum, day) => sum + day.usd_list, 0);
  const outings = days.reduce((sum, day) => sum + day.outings, 0);
  const moved = days.reduce((sum, day) => sum + day.tokens, 0);
  const note = (day: DeepseekDay) =>
    t('deepseekUsage.chart.dayNote', { defaultValue: '{{outings}} outings · {{tokens}} tok', outings: count(day.outings), tokens: tokens(day.tokens) });

  return (
    <div className="flex min-w-0 flex-col gap-3" data-deepseek-daybars>
      <SegmentedControl
        label={t('deepseekUsage.chart.measureLabel', { defaultValue: 'What the days measure' })}
        options={MEASURES.map((value) => ({ value, label: words[value] }))}
        value={measure}
        onChange={setMeasure}
      />
      {measure === 'usd' ? (
        <DayChart
          key="usd"
          form="lines"
          series={[
            { label: t('deepseekUsage.chart.paid', { defaultValue: 'As priced' }), total: usd(paid), mark: 'ink' },
            { label: t('deepseekUsage.chart.list', { defaultValue: 'At the list rate' }), total: usd(list), mark: 'pale' },
          ]}
          days={days.map((day) => ({ day: day.day, values: [day.usd, day.usd_list], figures: [usd(day.usd), usd(day.usd_list)], note: note(day) }))}
          label={t('deepseekUsage.chart.plotUsd', { defaultValue: 'Spend by day against the list rate, the last {{count}} days', count: days.length })}
          tickWords={(value) => usd(value)}
          todayLabel={t('deepseekUsage.chart.today', { defaultValue: 'today' })}
        />
      ) : (
        <DayChart
          key={measure}
          form="columns"
          series={[{ label: words[measure], total: measure === 'outings' ? count(outings) : tokens(moved), mark: 'ink' }]}
          days={days.map((day) => {
            const value = measure === 'outings' ? day.outings : day.tokens;
            return { day: day.day, values: [value], figures: [measure === 'outings' ? count(value) : tokens(value)], note: usd(day.usd) };
          })}
          label={t('deepseekUsage.chart.plot', { defaultValue: '{{measure}} by day, the last {{count}} days', measure: words[measure], count: days.length })}
          tickWords={(value) => (measure === 'outings' ? count(value) : tokens(value))}
          todayLabel={t('deepseekUsage.chart.today', { defaultValue: 'today' })}
        />
      )}
    </div>
  );
}
