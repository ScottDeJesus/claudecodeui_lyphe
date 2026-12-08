import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ScorecardComparison, ScorecardLanding, ScorecardMeasures } from '@/shared/analytics-types';
import type { DataTableColumn } from '@/shared/types';
import { DataTable, Rule, Select } from '@/shared/ui';
import { kindWords, landedWords, percentWords } from '@/modules/analytics/sections/scorecard/scorecardFigures';

type ScorecardLandingsProps = {
  /** The heals that landed in the window, newest first. */
  landings: ScorecardLanding[];
  /** The verb's sentence on what a before and after cannot show, drawn as it came. */
  limit: string;
  minBuilds: number;
  healsKnown: boolean;
  days: number;
};

/** One row of the comparison: every builder together, or one soul. */
type LandingRow = ScorecardComparison & { key: string; who: string };

const EVERY_BUILDER = '*';

/** The landing to open on: of those with enough builds on both sides, the one with the widest span (a fresh heal has hours of after). */
function widestReadable(landings: ScorecardLanding[]): ScorecardLanding | undefined {
  return landings.filter((landing) => !landing.too_few).reduce<ScorecardLanding | undefined>((best, landing) => (best === undefined || landing.span_days > best.span_days ? landing : best), undefined);
}

function keyOf(landing: ScorecardLanding): string {
  return landing.heal ?? String(landing.at);
}

/**
 * BEFORE AND AFTER ONE HEAL: did builds pass review more often in the span after it landed than in the equal span before.
 * The operator picks a heal that landed in the window, named by its kind and when it landed; the section opens on the
 * one with enough builds on both sides and the widest span. A side too thin to read prints no share, only the counts, and the verb's own
 * limit sits above the table: other things landed in the same weeks.
 *
 * Rendered by ScorecardSection under the weekly trend. Nothing else mounts it.
 */
export function ScorecardLandings({ landings, limit, minBuilds, healsKnown, days }: ScorecardLandingsProps) {
  const { t } = useTranslation('common');
  const headingId = useId();
  const [chosen, setChosen] = useState<string | null>(null);

  const landing = landings.find((candidate) => keyOf(candidate) === chosen) ?? widestReadable(landings) ?? landings[0];
  const dash = t('analytics.scorecard.unknown');
  const nameOf = (candidate: ScorecardLanding) =>
    candidate.kind === null
      ? t('analytics.scorecard.landing.unkinded', { when: landedWords(candidate.at) })
      : t('analytics.scorecard.landing.name', { kind: kindWords(candidate.kind), when: landedWords(candidate.at) });
  const moved = (before: string, after: string) => t('analytics.scorecard.landing.moved', { before, after });
  const shareMoved = (row: LandingRow, pick: (measures: ScorecardMeasures) => number | null) => {
    const before = pick(row.before);
    const after = pick(row.after);
    return before === null || after === null ? dash : moved(percentWords(before), percentWords(after));
  };

  const columns: DataTableColumn<LandingRow>[] = [
    { key: 'who', label: t('analytics.scorecard.landing.columns.who'), render: (row) => <span className="font-medium">{row.who}</span> },
    { key: 'builds', label: t('analytics.scorecard.landing.columns.builds'), align: 'end', render: (row) => moved(row.before.chains.toLocaleString(), row.after.chains.toLocaleString()) },
    {
      key: 'firstPass',
      label: t('analytics.scorecard.landing.columns.firstPass'),
      align: 'end',
      render: (row) => (row.too_few ? <span className="text-muted-foreground">{t('analytics.scorecard.landing.tooFew', { min: minBuilds })}</span> : shareMoved(row, (measures) => measures.first_pass_share)),
    },
    { key: 'zeroFix', label: t('analytics.scorecard.landing.columns.zeroFix'), align: 'end', render: (row) => (row.too_few ? dash : shareMoved(row, (measures) => measures.zero_fix_share)) },
    {
      key: 'fixes',
      label: t('analytics.scorecard.landing.columns.fixes'),
      align: 'end',
      render: (row) => (row.before.fix_mean === null || row.after.fix_mean === null ? dash : moved(row.before.fix_mean.toFixed(1), row.after.fix_mean.toFixed(1))),
    },
  ];

  if (landing === undefined) {
    return (
      <section className="flex min-w-0 flex-col gap-3" aria-labelledby={headingId} data-scorecard="landing">
        <Rule id={headingId}>{t('analytics.scorecard.landing.title')}</Rule>
        <p className="text-sm text-muted-foreground">{healsKnown ? t('analytics.scorecard.landing.none', { days }) : t('analytics.scorecard.landing.noLedger')}</p>
      </section>
    );
  }

  const rows: LandingRow[] = [
    { key: EVERY_BUILDER, who: t('analytics.scorecard.trend.everyBuilder'), too_few: landing.too_few, before: landing.before, after: landing.after },
    ...landing.souls.map((soul) => ({ key: soul.soul, who: soul.soul, too_few: soul.too_few, before: soul.before, after: soul.after })),
  ];

  return (
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby={headingId} data-scorecard="landing">
      <Rule id={headingId}>{t('analytics.scorecard.landing.title')}</Rule>
      <div className="max-w-md">
        <Select
          ariaLabel={t('analytics.scorecard.landing.pick')}
          options={landings.map((candidate) => ({ value: keyOf(candidate), label: nameOf(candidate) }))}
          value={keyOf(landing)}
          onChange={setChosen}
          size="sm"
        />
      </div>
      <div className="flex flex-col gap-1 text-xs text-muted-foreground">
        <p>
          {t('analytics.scorecard.landing.span', { count: landing.span_days })} {t('analytics.scorecard.landing.others', { count: landing.others_landed })}
        </p>
        <p data-scorecard="limit">{limit}</p>
      </div>
      <div className="[container-type:inline-size] min-w-0 tabular-nums">
        <DataTable rows={rows} columns={columns} rowKey={(row) => row.key} label={t('analytics.scorecard.landing.tableLabel', { name: nameOf(landing) })} />
      </div>
    </section>
  );
}
