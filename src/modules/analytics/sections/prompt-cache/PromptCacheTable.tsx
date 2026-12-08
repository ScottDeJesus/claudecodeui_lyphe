import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { PromptCacheSoulRow } from '@/shared/prompt-cache-types';
import type { DataTableColumn } from '@/shared/types';
import { DataTable, Rule } from '@/shared/ui';
import { shareWords, tokenWords } from '@/modules/analytics/sections/prompt-cache/promptCacheFigures';

type PromptCacheTableProps<Row extends PromptCacheSoulRow> = {
  title: string;
  /** The table's accessible name. */
  label: string;
  /** The rows as the answer orders them: the most missed input first. */
  rows: Row[];
  /** The columns that name a row (a soul, or a soul in a role on a model and start); the cache figures follow them. */
  leading: DataTableColumn<Row>[];
  rowKey: (row: Row) => string;
};

/**
 * ONE TABLE OF THE PROMPT CACHE: launches and input first, then how that input met the cache (read and written as shares, neither in tokens: it is a sliver of a percent, which a share would round to 0%),
 * the missed tokens the order is by, output and mean turns. Rendered twice by PromptCacheSection, the soul roll-up first.
 */
export function PromptCacheTable<Row extends PromptCacheSoulRow>({ title, label, rows, leading, rowKey }: PromptCacheTableProps<Row>) {
  const { t } = useTranslation('common');
  const headingId = useId();
  const unknown = t('analytics.promptCache.unknown');

  const figures: DataTableColumn<Row>[] = [
    { key: 'launches', label: t('analytics.promptCache.columns.launches'), align: 'end', render: (row) => row.launches.toLocaleString() },
    { key: 'input', label: t('analytics.promptCache.columns.input'), align: 'end', render: (row) => tokenWords(row.tokens_in) },
    { key: 'read', label: t('analytics.promptCache.columns.read'), align: 'end', render: (row) => shareWords(row.read_share, unknown) },
    { key: 'written', label: t('analytics.promptCache.columns.written'), align: 'end', render: (row) => shareWords(row.written_share, unknown) },
    { key: 'uncached', label: t('analytics.promptCache.columns.uncached'), align: 'end', render: (row) => tokenWords(row.tokens_uncached) },
    { key: 'missed', label: t('analytics.promptCache.columns.missed'), align: 'end', render: (row) => tokenWords(row.tokens_missed) },
    { key: 'output', label: t('analytics.promptCache.columns.output'), align: 'end', render: (row) => tokenWords(row.tokens_out) },
    { key: 'turns', label: t('analytics.promptCache.columns.turns'), align: 'end', render: (row) => (row.turns_mean === null ? unknown : row.turns_mean.toFixed(1)) },
  ];

  return (
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby={headingId}>
      <Rule id={headingId}>{title}</Rule>
      <div className="[container-type:inline-size] min-w-0 tabular-nums">
        <DataTable rows={rows} columns={[...leading, ...figures]} rowKey={rowKey} label={label} />
      </div>
    </section>
  );
}
