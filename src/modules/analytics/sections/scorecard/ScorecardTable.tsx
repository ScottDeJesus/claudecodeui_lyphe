import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { ScorecardRow } from '@/shared/analytics-types';
import type { DataTableColumn } from '@/shared/types';
import { DataTable, Rule } from '@/shared/ui';
import { minutesOf, percentWords, tokenWords, usdWords } from '@/modules/analytics/sections/scorecard/scorecardFigures';

type ScorecardTableProps = {
  title: string;
  /** The table's accessible name. */
  label: string;
  /** The rows as the answer orders them: the most chains first. */
  rows: ScorecardRow[];
  /** Whether each row is one soul on one model (a Model column), or a soul's roll-up. */
  withModel: boolean;
};

/**
 * ONE TABLE OF THE SCORECARD, A ROW PER SOUL OR PER SOUL ON ONE MODEL. First-pass share and fix passes lead, so a soul's
 * row reads at a glance; tokens per build, the what-if figure at API prices and working time follow, a dash where no chain
 * recorded them. Rendered twice by
 * ScorecardSection, the roll-up first.
 */
export function ScorecardTable({ title, label, rows, withModel }: ScorecardTableProps) {
  const { t } = useTranslation('common');
  const headingId = useId();
  const unknown = t('analytics.scorecard.unknown');
  const shareOf = (share: number, part: number, chains: number) => t('analytics.scorecard.share', { share: percentWords(share), part, chains });

  const modelColumn: DataTableColumn<ScorecardRow> = { key: 'model', label: t('analytics.scorecard.columns.model'), render: (row) => <span className="font-mono text-xs">{row.model}</span> };
  const columns: DataTableColumn<ScorecardRow>[] = [
    { key: 'soul', label: t('analytics.scorecard.columns.soul'), render: (row) => <span className="font-medium">{row.soul}</span> },
    ...(withModel ? [modelColumn] : []),
    { key: 'chains', label: t('analytics.scorecard.columns.chains'), align: 'end', render: (row) => row.chains.toLocaleString() },
    { key: 'firstPass', label: t('analytics.scorecard.columns.firstPass'), align: 'end', render: (row) => shareOf(row.first_pass_share, row.first_pass, row.chains) },
    { key: 'zeroFix', label: t('analytics.scorecard.columns.zeroFix'), align: 'end', render: (row) => shareOf(row.zero_fix_share, row.zero_fix, row.chains) },
    { key: 'fixes', label: t('analytics.scorecard.columns.fixes'), align: 'end', render: (row) => t('analytics.scorecard.fixes', { mean: row.fix_mean.toFixed(1), max: row.fix_max }) },
    {
      key: 'tokens',
      label: t('analytics.scorecard.columns.tokens'),
      align: 'end',
      render: (row) =>
        row.tokens_mean === null || row.tokens_in_mean === null || row.tokens_out_mean === null
          ? unknown
          : t('analytics.scorecard.tokens', { total: tokenWords(row.tokens_mean), tokensIn: tokenWords(row.tokens_in_mean), tokensOut: tokenWords(row.tokens_out_mean) }),
    },
    { key: 'whatIf', label: t('analytics.scorecard.columns.whatIf'), align: 'end', render: (row) => (row.whatif_api_usd_mean === null ? unknown : usdWords(row.whatif_api_usd_mean)) },
    {
      key: 'duration',
      label: t('analytics.scorecard.columns.duration'),
      align: 'end',
      render: (row) => (row.duration_mean_s === null ? unknown : t('analytics.scorecard.minutes', { minutes: minutesOf(row.duration_mean_s) })),
    },
  ];

  return (
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby={headingId}>
      <Rule id={headingId}>{title}</Rule>
      <div className="[container-type:inline-size] min-w-0 tabular-nums">
        <DataTable rows={rows} columns={columns} rowKey={(row) => `${row.soul}/${row.model ?? ''}`} label={label} />
      </div>
    </section>
  );
}
