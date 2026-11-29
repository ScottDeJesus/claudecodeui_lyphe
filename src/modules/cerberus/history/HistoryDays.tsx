import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { STATUS_TABLE } from '@/modules/cerberus/utils/cerberusStatus';
import type { CerberusActivity } from '@/shared/cerberus-types';
import { DayChart, Rule } from '@/shared/ui';

/** The most days the chart shows, today included. */
const MOST_DAYS = 14;

/** A day as the chart keys it (`YYYY-MM-DD`), in the reader's own zone. */
function dayKey(ms: number): string {
  const date = new Date(ms);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

type HistoryDaysProps = {
  /** The record's lines as the feed has read them so far, newest first; null before the first page. */
  lines: CerberusActivity[] | null;
  /** The fleet's now, in ms. */
  now: number;
};

/**
 * THE RECORD, A DAY AT A TIME: how many checks went wrong and how many came back on each day the loaded record reaches, stacked
 * on one column a day, so a bad day stands out before a line of the record is read. It counts the record's own check lines: one
 * that moved to a failing or warning status went wrong, one that moved to passing came back. It reaches only as far back as the
 * lines read so far (Show earlier, under the record, reads more), fourteen days at most, and draws nothing until two days are in.
 *
 * Rendered by `HistoryView`, over its two cards.
 */
export function HistoryDays({ lines, now }: HistoryDaysProps) {
  const { t } = useTranslation();
  const titleId = useId();
  if (lines === null || lines.length === 0) return null;

  const oldest = lines[lines.length - 1].at;
  const days: string[] = [];
  for (let back = MOST_DAYS - 1; back >= 0; back -= 1) {
    const day = new Date(now);
    day.setDate(day.getDate() - back);
    day.setHours(23, 59, 59, 999);
    if (day.getTime() >= oldest) days.push(dayKey(day.getTime()));
  }
  if (days.length < 2) return null;

  const wrong = new Map<string, number>(days.map((day) => [day, 0]));
  const back = new Map<string, number>(days.map((day) => [day, 0]));
  for (const line of lines) {
    if (line.kind !== 'check') continue;
    const day = dayKey(line.at);
    const tone = STATUS_TABLE[line.to]?.tone;
    if (tone === 'positive') back.set(day, (back.get(day) ?? 0) + (back.has(day) ? 1 : 0));
    else if (tone === 'warn' || tone === 'danger') wrong.set(day, (wrong.get(day) ?? 0) + (wrong.has(day) ? 1 : 0));
  }
  const sum = (map: Map<string, number>) => [...map.values()].reduce((total, value) => total + value, 0);

  return (
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby={titleId} data-cerberus-history-days="">
      <Rule id={titleId} end={t('cerberus.history.days.end', { defaultValue: '{{count}} days of the record', count: days.length })}>
        {t('cerberus.history.days.title', { defaultValue: 'Checks, a day at a time' })}
      </Rule>
      <DayChart
        form="columns"
        series={[
          { label: t('cerberus.history.days.back', { defaultValue: 'Came back' }), total: String(sum(back)), mark: 'ink' },
          { label: t('cerberus.history.days.wrong', { defaultValue: 'Went wrong' }), total: String(sum(wrong)), mark: 'warn' },
        ]}
        days={days.map((day) => ({ day, values: [back.get(day) ?? 0, wrong.get(day) ?? 0], figures: [String(back.get(day) ?? 0), String(wrong.get(day) ?? 0)] }))}
        label={t('cerberus.history.days.plot', { defaultValue: 'Checks that went wrong and came back on each of {{count}} days', count: days.length })}
        tickWords={(value) => String(value)}
        todayLabel={t('cerberus.history.days.today', { defaultValue: 'today' })}
      />
    </section>
  );
}
