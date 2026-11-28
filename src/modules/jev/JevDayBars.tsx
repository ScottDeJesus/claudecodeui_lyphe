import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { count, tokens, usd } from '@/modules/jev/jevFormat';
import type { JevDay } from '@/shared/types';
import { DayChart, SegmentedControl } from '@/shared/ui';

/** What the days can measure. Spend is offered only while every day carries a price. */
type JevMeasure = 'usd' | 'calls' | 'tokens';

/**
 * JEV, A DAY AT A TIME: the ledger's days on the kit's `DayChart`, one column a day against a named scale, with the day
 * under the pointer read out. A switch over the plot chooses what the columns measure: what the day cost, how many calls
 * it made, or how many tokens it moved, so a dear day can be told from a busy one. With no price on file the spend is not
 * offered and the days open on tokens.
 *
 * Rendered by `JevBurn`, under the balance and its three tiles.
 */
export function JevDayBars({ days }: { days: JevDay[] }) {
  const { t } = useTranslation();
  const priced = days.length > 0 && days.every((day) => day.usd !== null);
  // The measure he chose; spend until he chooses, or tokens where no day is priced.
  const [chosen, setChosen] = useState<JevMeasure | null>(null);
  const measure: JevMeasure = chosen !== null && (chosen !== 'usd' || priced) ? chosen : priced ? 'usd' : 'tokens';

  const words: Record<JevMeasure, string> = {
    usd: t('jev.chart.measure.usd', { defaultValue: 'Spend' }),
    calls: t('jev.chart.measure.calls', { defaultValue: 'Calls' }),
    tokens: t('jev.chart.measure.tokens', { defaultValue: 'Tokens' }),
  };
  const valueOf = (day: JevDay): number => (measure === 'usd' ? day.usd ?? 0 : measure === 'calls' ? day.calls : day.tokens);
  const say = (value: number): string => (measure === 'usd' ? usd(value) : measure === 'calls' ? count(value) : tokens(value));
  const total = days.reduce((sum, day) => sum + valueOf(day), 0);
  const measures: JevMeasure[] = priced ? ['usd', 'calls', 'tokens'] : ['calls', 'tokens'];

  return (
    <div className="flex min-w-0 flex-col gap-3" data-jev-daybars>
      <SegmentedControl
        label={t('jev.chart.measureLabel', { defaultValue: 'What the days measure' })}
        options={measures.map((value) => ({ value, label: words[value] }))}
        value={measure}
        onChange={setChosen}
      />
      <DayChart
        key={measure}
        form="columns"
        series={[{ label: t('jev.chart.perDay', { defaultValue: '{{measure}} per day', measure: words[measure] }), total: say(total), mark: 'ink' }]}
        days={days.map((day) => ({
          day: day.day,
          values: [valueOf(day)],
          figures: [say(valueOf(day))],
          note: t('jev.chart.dayNote', { defaultValue: '{{calls}} calls · {{tokens}} tok · {{usd}}', calls: count(day.calls), tokens: tokens(day.tokens), usd: usd(day.usd) }),
        }))}
        label={t('jev.chart.plot', { defaultValue: '{{measure}} by day, the last {{count}} days', measure: words[measure], count: days.length })}
        tickWords={say}
        todayLabel={t('jev.chart.today', { defaultValue: 'today' })}
      />
    </div>
  );
}
