import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ScorecardMeasures, ScorecardTrend as ScorecardSeries, ScorecardWeek } from '@/shared/analytics-types';
import type { DataTableColumn } from '@/shared/types';
import { DataTable, DayChart, Rule, Select } from '@/shared/ui';
import { percentWords, weekDayOf, weekWords } from '@/modules/analytics/sections/scorecard/scorecardFigures';

type ScorecardTrendProps = {
  /** The window's weeks, oldest first. */
  weeks: ScorecardWeek[];
  /** Every builder together first, then each soul with builds in the window; each series a measure per week. */
  trend: ScorecardSeries[];
  /** Fewer builds than this in a week, and the week is thin. */
  minBuilds: number;
};

/** One week of the chosen series, beside the heals and rules that landed in it. */
type WeekRow = { week: ScorecardWeek; measures: ScorecardMeasures };

/** The picker's value for every builder together: no soul is called this. */
const EVERY_BUILDER = '*';
/** A share's scale tops out at the whole. */
const SHARE_CEILING = 1;

/**
 * THE WINDOW WEEK BY WEEK: ARE BUILDS PASSING THEIR FIRST REVIEW MORE OFTEN. One line for the first-pass share and a pale
 * one for the no-fix-pass share, every builder together or one soul. A thin week leaves the line (it breaks there) and is
 * greyed in the table with its count, so one build's swing is never read as a trend. A week where heals landed says so on
 * its pointed card and in its own column.
 *
 * Rendered by ScorecardSection under the whole-window tables. Nothing else mounts it.
 */
export function ScorecardTrend({ weeks, trend, minBuilds }: ScorecardTrendProps) {
  const { t } = useTranslation('common');
  const headingId = useId();
  const [chosen, setChosen] = useState(EVERY_BUILDER);

  const series = trend.find((candidate) => (candidate.soul ?? EVERY_BUILDER) === chosen) ?? trend[0];
  if (series === undefined) return null;

  const everyBuilder = t('analytics.scorecard.trend.everyBuilder');
  const who = series.soul ?? everyBuilder;
  const dash = t('analytics.scorecard.unknown');
  const rows: WeekRow[] = weeks.flatMap((week, at) => {
    const measures = series.weeks[at];
    return measures === undefined ? [] : [{ week, measures }];
  });

  const shareWords = (measures: ScorecardMeasures, share: number | null): string | null => {
    if (share === null) return null;
    return measures.thin ? t('analytics.scorecard.trend.thinShare', { share: percentWords(share), chains: measures.chains }) : percentWords(share);
  };
  const noteOf = ({ week, measures }: WeekRow): string => {
    const parts = [t('analytics.scorecard.trend.builds', { count: measures.chains })];
    if (measures.thin) parts.push(t('analytics.scorecard.trend.thin', { min: minBuilds }));
    if (week.heals_landed > 0) parts.push(t('analytics.scorecard.trend.heals', { count: week.heals_landed }));
    if (week.rules_lifted > 0) parts.push(t('analytics.scorecard.trend.rules', { count: week.rules_lifted }));
    return parts.join(' · ');
  };
  const faint = (row: WeekRow, text: string) => <span className={row.measures.thin ? 'text-muted-foreground' : undefined}>{text}</span>;

  const chartDays = rows.map((row) => ({
    day: weekDayOf(row.week.start),
    values: row.measures.thin ? [null, null] : [row.measures.first_pass_share, row.measures.zero_fix_share],
    figures: [shareWords(row.measures, row.measures.first_pass_share), shareWords(row.measures, row.measures.zero_fix_share)],
    note: noteOf(row),
  }));

  const columns: DataTableColumn<WeekRow>[] = [
    { key: 'week', label: t('analytics.scorecard.trend.columns.week'), render: (row) => <span className="whitespace-nowrap">{weekWords(row.week.start)}</span> },
    { key: 'builds', label: t('analytics.scorecard.trend.columns.builds'), align: 'end', render: (row) => faint(row, row.measures.chains.toLocaleString()) },
    { key: 'firstPass', label: t('analytics.scorecard.trend.columns.firstPass'), align: 'end', render: (row) => faint(row, shareWords(row.measures, row.measures.first_pass_share) ?? dash) },
    { key: 'zeroFix', label: t('analytics.scorecard.trend.columns.zeroFix'), align: 'end', render: (row) => faint(row, shareWords(row.measures, row.measures.zero_fix_share) ?? dash) },
    { key: 'fixes', label: t('analytics.scorecard.trend.columns.fixes'), align: 'end', render: (row) => faint(row, row.measures.fix_mean === null ? dash : row.measures.fix_mean.toFixed(1)) },
    {
      key: 'heals',
      label: t('analytics.scorecard.trend.columns.heals'),
      align: 'end',
      render: (row) => (row.week.heals_landed > 0 ? <span className="font-semibold" data-heal-week>{row.week.heals_landed.toLocaleString()}</span> : '0'),
    },
    { key: 'rules', label: t('analytics.scorecard.trend.columns.rules'), align: 'end', render: (row) => row.week.rules_lifted.toLocaleString() },
  ];

  return (
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby={headingId} data-scorecard="trend">
      <Rule id={headingId}>{t('analytics.scorecard.trend.title')}</Rule>
      <div className="max-w-xs">
        <Select
          ariaLabel={t('analytics.scorecard.trend.who')}
          options={trend.map((candidate) => ({ value: candidate.soul ?? EVERY_BUILDER, label: candidate.soul ?? everyBuilder }))}
          value={series.soul ?? EVERY_BUILDER}
          onChange={setChosen}
          size="sm"
        />
      </div>
      <DayChart
        form="lines"
        series={[
          { label: t('analytics.scorecard.trend.firstPass'), mark: 'ink' },
          { label: t('analytics.scorecard.trend.zeroFix'), mark: 'pale' },
        ]}
        days={chartDays}
        label={t('analytics.scorecard.trend.plot', { who })}
        tickWords={percentWords}
        ceiling={SHARE_CEILING}
        todayLabel={t('analytics.scorecard.trend.thisWeek')}
      />
      <p className="text-xs text-muted-foreground">{t('analytics.scorecard.trend.about', { min: minBuilds })}</p>
      <div className="[container-type:inline-size] min-w-0 tabular-nums">
        <DataTable rows={rows} columns={columns} rowKey={(row) => String(row.week.start)} label={t('analytics.scorecard.trend.tableLabel', { who })} />
      </div>
    </section>
  );
}
