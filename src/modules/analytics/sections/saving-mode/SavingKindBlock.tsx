import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { SavingFigures, SavingKind, SavingKindRow } from '@/shared/saving-mode-types';
import { humanizeDuration, humanizeTokens } from '@/shared/spend';
import { Readout, Rule } from '@/shared/ui';
import { ChangeReadout } from '@/modules/analytics/ChangeReadout';
import { usdWords } from '@/modules/analytics/sections/figureWords';

/** The figures a kind shows, cost first; each with its words and the key of its name. */
const FIGURES: { key: keyof SavingFigures; labelKey: string; words: (value: number) => string }[] = [
  { key: 'cost_usd', labelKey: 'analytics.savingMode.figures.cost', words: usdWords },
  { key: 'cost_per_file', labelKey: 'analytics.savingMode.figures.costPerFile', words: usdWords },
  { key: 'tokens_read', labelKey: 'analytics.savingMode.figures.tokensRead', words: (tokens) => humanizeTokens(Math.round(tokens)) },
  { key: 'tokens_written', labelKey: 'analytics.savingMode.figures.tokensWritten', words: (tokens) => humanizeTokens(Math.round(tokens)) },
  { key: 'wall_s', labelKey: 'analytics.savingMode.figures.time', words: humanizeDuration },
];

const KIND_TITLE_KEYS: Record<SavingKind, string> = {
  feature: 'analytics.savingMode.kinds.feature',
  card: 'analytics.savingMode.kinds.card',
  inline: 'analytics.savingMode.kinds.inline',
};

/**
 * ONE KIND OF BUILD: its single-session medians per build, each signed against the ordinary pipeline's. Before any single build of
 * the kind, the ordinary medians stand alone under a plain line saying so; nothing is toned, as nothing is compared. Drawn by
 * SavingModeSection, once per kind.
 */
export function SavingKindBlock({ row }: { row: SavingKindRow }) {
  const { t } = useTranslation('common');
  const headingId = useId();
  const unknown = t('analytics.savingMode.unknown');
  const hasSingle = row.single.builds > 0;
  const wordsOf = (value: number | null, words: (value: number) => string): string | null => (value === null ? null : words(value));

  return (
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby={headingId} data-saving-kind={row.kind}>
      <Rule id={headingId} end={t('analytics.savingMode.counts', { single: row.single.builds, ordinary: row.ordinary.builds })}>
        {t(KIND_TITLE_KEYS[row.kind])}
      </Rule>
      {!hasSingle && (
        <p className="text-sm text-foreground" data-saving-empty="">
          {t('analytics.savingMode.noSingle')}
        </p>
      )}
      <div className="[container-type:inline-size] min-w-0">
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 [@container(min-width:720px)]:grid-cols-5">
          {FIGURES.map((figure) =>
            hasSingle ? (
              <ChangeReadout
                key={figure.key}
                figure={figure.key}
                label={t(figure.labelKey)}
                value={wordsOf(row.single[figure.key], figure.words)}
                change={row.change[figure.key]}
                against={wordsOf(row.ordinary[figure.key], figure.words)}
                unknownLabel={unknown}
              />
            ) : (
              <Readout
                key={figure.key}
                label={t(figure.labelKey)}
                value={wordsOf(row.ordinary[figure.key], figure.words)}
                note={t('analytics.savingMode.ordinaryMedian', { count: row.ordinary.builds })}
                unknownLabel={unknown}
              />
            ),
          )}
        </div>
      </div>
    </section>
  );
}
