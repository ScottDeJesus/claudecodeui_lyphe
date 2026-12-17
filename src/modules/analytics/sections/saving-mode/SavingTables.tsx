import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { SavingBand, SavingBuild, SavingGate, SavingGateName, SavingKind } from '@/shared/saving-mode-types';
import type { DataTableColumn } from '@/shared/types';
import { humanizeDuration, humanizeTokens } from '@/shared/spend';
import { DataTable, EmptyState, Rule } from '@/shared/ui';
import { modelWords, usdWords } from '@/modules/analytics/sections/figureWords';

const GATE_KEYS: Record<SavingGateName, string> = {
  scenarios: 'analytics.savingMode.gates.scenarios',
  build: 'analytics.savingMode.gates.build',
  review: 'analytics.savingMode.gates.review',
  docs: 'analytics.savingMode.gates.docs',
};

const KIND_KEYS: Record<SavingKind, string> = {
  feature: 'analytics.savingMode.kindWords.feature',
  card: 'analytics.savingMode.kindWords.card',
  inline: 'analytics.savingMode.kindWords.inline',
};

/** THE SINGLE SESSIONS' GATES: medians per build of each gate, over the builds that ran it. Drawn by SavingModeSection once any single build is counted. */
export function SavingGatesTable({ gates, days }: { gates: SavingGate[]; days: number }) {
  const { t } = useTranslation('common');
  const headingId = useId();
  const unknown = t('analytics.savingMode.unknown');
  if (!gates.some((gate) => gate.builds > 0)) return null;
  const figure = (value: number | null, words: (value: number) => string) => (value === null ? unknown : words(value));

  const columns: DataTableColumn<SavingGate>[] = [
    { key: 'gate', label: t('analytics.savingMode.columns.gate'), render: (gate) => <span className="font-medium">{t(GATE_KEYS[gate.gate])}</span> },
    { key: 'builds', label: t('analytics.savingMode.columns.builds'), align: 'end', render: (gate) => gate.builds.toLocaleString() },
    { key: 'cost', label: t('analytics.savingMode.columns.cost'), align: 'end', render: (gate) => figure(gate.cost_usd, usdWords) },
    { key: 'read', label: t('analytics.savingMode.columns.tokensRead'), align: 'end', render: (gate) => figure(gate.tokens_read, (tokens) => humanizeTokens(Math.round(tokens))) },
    { key: 'written', label: t('analytics.savingMode.columns.tokensWritten'), align: 'end', render: (gate) => figure(gate.tokens_written, (tokens) => humanizeTokens(Math.round(tokens))) },
    { key: 'time', label: t('analytics.savingMode.columns.time'), align: 'end', render: (gate) => figure(gate.wall_s, humanizeDuration) },
  ];

  return (
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby={headingId}>
      <Rule id={headingId}>{t('analytics.savingMode.gatesTitle')}</Rule>
      <div className="[container-type:inline-size] min-w-0 tabular-nums">
        <DataTable rows={gates} columns={columns} rowKey={(gate) => gate.gate} label={t('analytics.savingMode.gatesLabel', { days })} />
      </div>
    </section>
  );
}

/**
 * EACH SINGLE-SESSION BUILD, newest first: what it was, the model picked, the files named, its cost and cost per file beside the
 * ordinary builds of its kind and size, its tokens and time, the gates its check sent back, and whether the session compacted.
 * Drawn by SavingModeSection.
 */
export function SavingBuildsTable({ builds, bands, days }: { builds: SavingBuild[]; bands: SavingBand[]; days: number }) {
  const { t } = useTranslation('common');
  const headingId = useId();
  const unknown = t('analytics.savingMode.unknown');
  const bandWords = (band: number | null): string => {
    const found = band === null ? undefined : bands[band];
    if (found === undefined) return unknown;
    return found.to === null ? t('analytics.savingMode.bandOpen', { from: found.from }) : t('analytics.savingMode.band', { from: found.from, to: found.to });
  };

  const columns: DataTableColumn<SavingBuild>[] = [
    { key: 'name', label: t('analytics.savingMode.columns.build'), render: (build) => <span className="font-medium [overflow-wrap:anywhere]">{build.name}</span> },
    { key: 'kind', label: t('analytics.savingMode.columns.kind'), render: (build) => t(KIND_KEYS[build.kind]) },
    { key: 'model', label: t('analytics.savingMode.columns.model'), render: (build) => (build.model === null ? unknown : modelWords(build.model)) },
    { key: 'files', label: t('analytics.savingMode.columns.files'), align: 'end', render: (build) => (build.files === null ? unknown : build.files.toLocaleString()) },
    { key: 'cost', label: t('analytics.savingMode.columns.cost'), align: 'end', sortValue: (build) => build.cost_usd, render: (build) => usdWords(build.cost_usd) },
    { key: 'perFile', label: t('analytics.savingMode.columns.perFile'), align: 'end', render: (build) => (build.cost_per_file === null ? unknown : usdWords(build.cost_per_file)) },
    {
      key: 'sameSize',
      label: t('analytics.savingMode.columns.sameSize'),
      align: 'end',
      render: (build) => (build.band_cost_per_file === null ? unknown : t('analytics.savingMode.sameSize', { cost: usdWords(build.band_cost_per_file), band: bandWords(build.band) })),
    },
    { key: 'tokens', label: t('analytics.savingMode.columns.tokens'), align: 'end', render: (build) => t('analytics.savingMode.tokens', { read: humanizeTokens(build.tokens_read), written: humanizeTokens(build.tokens_written) }) },
    { key: 'time', label: t('analytics.savingMode.columns.time'), align: 'end', render: (build) => humanizeDuration(build.wall_s) },
    { key: 'sentBack', label: t('analytics.savingMode.columns.sentBack'), align: 'end', render: (build) => (build.sent_back === null ? unknown : build.sent_back.toLocaleString()) },
    { key: 'compacted', label: t('analytics.savingMode.columns.compacted'), render: (build) => (build.compacted === null ? unknown : build.compacted ? t('analytics.savingMode.yes') : t('analytics.savingMode.no')) },
  ];

  return (
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby={headingId}>
      <Rule id={headingId} end={builds.length > 0 ? builds.length.toLocaleString() : undefined}>{t('analytics.savingMode.buildsTitle')}</Rule>
      {builds.length === 0 ? (
        <EmptyState title={t('analytics.savingMode.noBuildsTitle')} message={t('analytics.savingMode.noBuildsMessage')} />
      ) : (
        <div className="[container-type:inline-size] min-w-0 tabular-nums">
          <DataTable rows={builds} columns={columns} rowKey={(build) => build.chain ?? `${build.name}/${build.finished_at}`} label={t('analytics.savingMode.buildsLabel', { days })} />
        </div>
      )}
    </section>
  );
}
