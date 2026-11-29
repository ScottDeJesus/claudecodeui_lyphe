import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { usd } from '@/modules/heal/healState';
import type { HealCard, HealKindRow, HealSummary } from '@/modules/heal/healTypes';
import { trendMark } from '@/shared/trend';
import { DayChart, Meter, Readout, Rule, SegmentedControl, ShareBar } from '@/shared/ui';

/** How many days the heals' chart reaches back, today included. */
const CHART_DAYS = 14;
/** The most kinds the friction bars show; the rest are a count under them and are all in the list below. */
const KIND_BARS = 6;

/** What the heals' chart can measure, a day at a time. */
type HealMeasure = 'heals' | 'spend' | 'closed';
const HEAL_MEASURES: HealMeasure[] = ['heals', 'spend', 'closed'];

/** A day as the chart keys it (`YYYY-MM-DD`), in the reader's own zone. */
function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** The chart's days, oldest first and ending today. */
function chartDays(now = new Date()): string[] {
  return Array.from({ length: CHART_DAYS }, (_, index) => {
    const day = new Date(now);
    day.setDate(day.getDate() - (CHART_DAYS - 1 - index));
    return dayKey(day);
  });
}

/** The heals that ended on each of the chart's days. A heal still walking has no day yet. */
function healsByDay(heals: readonly HealCard[], days: readonly string[]): Map<string, HealCard[]> {
  const byDay = new Map<string, HealCard[]>(days.map((day) => [day, []]));
  for (const heal of heals) {
    if (heal.ended_at === null) continue;
    byDay.get(dayKey(new Date(heal.ended_at * 1000)))?.push(heal);
  }
  return byDay;
}

/**
 * HEAL AT A GLANCE: three pictures over the lists, each drawn from the summary the page already read.
 * - WHERE THE FRICTION IS: the kinds with live rows as bars against the commonest, so the worst door is the longest bar; a kind
 *   whose cured shape came back is in the warn ink, and each bar's end says its count and which way it is going.
 * - THE HEALS, A DAY AT A TIME, for the last fourteen days: how many landed and how many were blocked (stacked), what they cost,
 *   or how many rows they closed, by the switch over the plot.
 * - TODAY: the spend against the daily cap as a dial where a cap is set and the heals run on DeepSeek, with what the heals of the
 *   window closed and what one cost beside it.
 *
 * It only reads: every press is still in the lists under it. Rendered by `HealPanel`, between its pills and its columns.
 */
export function HealCharts({ summary }: { summary: HealSummary }) {
  const { t } = useTranslation();
  const kindsId = useId();
  const daysId = useId();
  const todayId = useId();
  // Which measure the heals' chart shows.
  const [measure, setMeasure] = useState<HealMeasure>('heals');

  const live: HealKindRow[] = summary.kinds.filter((row) => row.live > 0).sort((a, b) => b.live - a.live);
  const most = live[0]?.live ?? 0;
  const bars = live.slice(0, KIND_BARS);

  const days = chartDays();
  const byDay = healsByDay(summary.heals, days);
  const ended = days.flatMap((day) => byDay.get(day) ?? []);
  const landed = ended.filter((heal) => heal.status === 'done');
  const blocked = ended.filter((heal) => heal.status === 'blocked');
  const spent = ended.reduce((sum, heal) => sum + heal.cost_usd, 0);
  const closed = ended.reduce((sum, heal) => sum + heal.closed, 0);

  const count = (figure: number) => figure.toLocaleString();
  const words: Record<HealMeasure, string> = {
    heals: t('heal.charts.measure.heals', { defaultValue: 'Heals' }),
    spend: t('heal.charts.measure.spend', { defaultValue: 'Spend' }),
    closed: t('heal.charts.measure.closed', { defaultValue: 'Rows closed' }),
  };
  const series =
    measure === 'heals'
      ? [
          { label: t('heal.charts.landed', { defaultValue: 'Landed' }), total: count(landed.length), mark: 'ink' as const },
          { label: t('heal.charts.blocked', { defaultValue: 'Blocked' }), total: count(blocked.length), mark: 'warn' as const },
        ]
      : measure === 'spend'
        ? [{ label: words.spend, total: usd(spent), mark: 'ink' as const }]
        : [{ label: words.closed, total: count(closed), mark: 'ink' as const }];
  const plot = days.map((day) => {
    const heals = byDay.get(day) ?? [];
    if (measure === 'heals') {
      const done = heals.filter((heal) => heal.status === 'done').length;
      const stopped = heals.filter((heal) => heal.status === 'blocked').length;
      return { day, values: [done, stopped], figures: [count(done), count(stopped)] };
    }
    const figure = heals.reduce((sum, heal) => sum + (measure === 'spend' ? heal.cost_usd : heal.closed), 0);
    return { day, values: [figure], figures: [measure === 'spend' ? usd(figure) : count(figure)] };
  });

  const cap = summary.switches.daily_cap;
  const onClaude = summary.switches.model === 'claude';
  const reserved = Number.isFinite(summary.spend_reserved) ? summary.spend_reserved : 0;
  const weighed = summary.spend_today + (onClaude ? 0 : reserved);
  const capped = !onClaude && cap !== null && cap > 0;
  const unknown = t('heal.charts.unknown', { defaultValue: 'not known' });

  return (
    <div
      className="grid min-w-0 grid-cols-1 gap-x-10 gap-y-6 [@container(min-width:64rem)]:grid-cols-[minmax(0,5fr)_minmax(0,6fr)_minmax(0,4fr)]"
      data-heal-charts=""
    >
      <section className="flex min-w-0 flex-col gap-3" aria-labelledby={kindsId} data-heal-chart="kinds">
        <Rule id={kindsId} end={live.length > 0 ? count(summary.live) : undefined}>
          {t('heal.charts.kindsTitle', { defaultValue: 'Where the friction is' })}
        </Rule>
        {bars.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('heal.charts.kindsEmpty', { defaultValue: 'No live friction.' })}</p>
        ) : (
          <ul className="grid min-w-0 grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5">
            {bars.map((row) => {
              const trend = trendMark(row.trend);
              return (
                <li key={row.kind} className="col-span-3 grid grid-cols-subgrid items-center" data-heal-chart-kind={row.kind}>
                  <span className="truncate font-mono text-xs text-foreground" title={row.kind}>{row.kind}</span>
                  <ShareBar share={most === 0 ? 0 : row.live / most} tone={row.regression !== null ? 'warn' : undefined} />
                  <span className="whitespace-nowrap text-right text-sm tabular-nums text-foreground">
                    {count(row.live)}
                    <span className="ml-2 text-xs text-muted-foreground" title={trend.word}>
                      <span aria-hidden="true">{trend.glyph}</span>
                      <span className="sr-only">{trend.word}</span>
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {live.length > bars.length && (
          <p className="text-xs text-muted-foreground">
            {t('heal.charts.kindsMore', { defaultValue: 'and {{count}} more kinds, in the list below', count: live.length - bars.length })}
          </p>
        )}
      </section>

      <section className="flex min-w-0 flex-col gap-3" aria-labelledby={daysId} data-heal-chart="days">
        <Rule id={daysId} end={t('heal.charts.daysEnd', { defaultValue: '{{count}} days', count: CHART_DAYS })}>
          {t('heal.charts.daysTitle', { defaultValue: 'Heals, a day at a time' })}
        </Rule>
        <SegmentedControl
          label={t('heal.charts.measureLabel', { defaultValue: 'What the days measure' })}
          options={HEAL_MEASURES.map((value) => ({ value, label: words[value] }))}
          value={measure}
          onChange={setMeasure}
        />
        <DayChart
          key={measure}
          form="columns"
          series={series}
          days={plot}
          label={t('heal.charts.daysPlot', { defaultValue: '{{measure}} on each of the last {{count}} days', measure: words[measure], count: CHART_DAYS })}
          tickWords={(value) => (measure === 'spend' ? usd(value) : count(value))}
          todayLabel={t('heal.charts.today', { defaultValue: 'today' })}
        />
      </section>

      <section className="flex min-w-0 flex-col gap-4" aria-labelledby={todayId} data-heal-chart="today">
        <Rule id={todayId}>{t('heal.charts.todayTitle', { defaultValue: 'Today' })}</Rule>
        {capped ? (
          <Meter
            variant="dial"
            percent={Math.min(100, (weighed / cap) * 100)}
            tone={weighed >= cap * 0.8 ? 'warn' : 'accent'}
            label={t('heal.charts.capLabel', { defaultValue: 'of the daily cap' })}
            ariaLabel={t('heal.charts.capAria', { defaultValue: 'Heal spend today against the daily cap' })}
            value={`${Math.round(Math.min(100, (weighed / cap) * 100))}%`}
            sub={t('heal.charts.capSub', { defaultValue: '{{spent}} of {{cap}}', spent: usd(weighed), cap: usd(cap) })}
          />
        ) : (
          <Readout
            size="lg"
            label={t('heal.charts.spendToday', { defaultValue: 'Spent today' })}
            value={usd(summary.spend_today)}
            note={onClaude ? t('heal.charts.onClaude', { defaultValue: 'Heals run on Claude: no cap' }) : t('heal.charts.noCap', { defaultValue: 'No daily cap is set' })}
            unknownLabel={unknown}
          />
        )}
        <div className="grid grid-cols-2 gap-x-6 gap-y-4">
          <Readout
            label={t('heal.charts.closedWindow', { defaultValue: 'Rows closed · {{count}} days', count: CHART_DAYS })}
            value={count(closed)}
            trend={[days.map((day) => (byDay.get(day) ?? []).reduce((sum, heal) => sum + heal.closed, 0))]}
            unknownLabel={unknown}
          />
          <Readout
            label={t('heal.charts.perHeal', { defaultValue: 'A heal costs' })}
            value={ended.length === 0 ? null : usd(spent / ended.length)}
            note={t('heal.charts.perHealNote', { defaultValue: 'over {{count}} heals', count: ended.length })}
            unknownLabel={unknown}
          />
        </div>
      </section>
    </div>
  );
}
