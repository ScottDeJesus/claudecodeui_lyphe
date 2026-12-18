import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { SavingKind, SavingKindRow } from '@/shared/saving-mode-types';
import { humanizeDuration, humanizeTokens } from '@/shared/spend';
import { Rule } from '@/shared/ui';
import { PairBars, PairLegend } from '@/modules/analytics/charts/PairBars';
import { RowMarks } from '@/modules/analytics/charts/RowMarks';
import { changeOf, usdWords } from '@/modules/analytics/sections/figureWords';

/** A figure the kinds' charts draw: an arm's median per build under this key. */
type KindFigure = 'cost_usd' | 'cost_per_file' | 'tokens_read' | 'tokens_written' | 'wall_s';

const tokenWords = (tokens: number) => humanizeTokens(Math.round(tokens));

/** The small multiples after the cost, each on its own scale: cost per file, tokens read (the cached ones hatched inside), written, time. */
const DETAIL: { key: KindFigure; titleKey: string; words: (value: number) => string }[] = [
  { key: 'cost_per_file', titleKey: 'analytics.savingMode.figures.costPerFile', words: usdWords },
  { key: 'tokens_read', titleKey: 'analytics.savingMode.figures.tokensRead', words: tokenWords },
  { key: 'tokens_written', titleKey: 'analytics.savingMode.figures.tokensWritten', words: tokenWords },
  { key: 'wall_s', titleKey: 'analytics.savingMode.figures.time', words: humanizeDuration },
];

const KIND_KEYS: Record<SavingKind, string> = {
  feature: 'analytics.savingMode.kinds.feature',
  card: 'analytics.savingMode.kinds.card',
  inline: 'analytics.savingMode.kinds.inline',
};

/**
 * THE KINDS, cost first: one session against the ordinary pipeline, median cost per build of each kind as paired bars with the
 * signed change; then cost per file, tokens read (the cached part hatched inside), tokens written and working time as small
 * multiples, each on its own scale. An arm with no build says so in its bar's place. Drawn by SavingModeSection, first.
 */
export function SavingKindCharts({ kinds }: { kinds: SavingKindRow[] }) {
  const { t } = useTranslation('common');
  const costId = useId();
  const detailId = useId();
  const legend: [string, string] = [t('analytics.savingMode.single'), t('analytics.savingMode.ordinary')];
  const missing: [string, string] = [t('analytics.savingMode.noSingle'), t('analytics.savingMode.noOrdinary')];
  const say = (signed: string | null) => (signed === null ? t('analytics.savingMode.even') : t('analytics.savingMode.vsOrdinary', { signed }));

  /** Every kind's pair for one figure; an arm with no build stays null, so its bar is words and never a zero. */
  const rowsOf = (key: KindFigure, words: (value: number) => string, cached: boolean, counted: boolean) =>
    kinds.map((row) => {
      const single = row.single.builds > 0 ? row.single[key] : null;
      const ordinary = row.ordinary.builds > 0 ? row.ordinary[key] : null;
      const wordsOf = (value: number | null, inCache: number | null) => {
        if (value === null) return null;
        return cached && inCache !== null ? t('analytics.savingMode.withCached', { tokens: words(value), cached: words(inCache) }) : words(value);
      };
      return {
        key: row.kind,
        label: t(KIND_KEYS[row.kind]),
        marks: counted ? <RowMarks marks={[{ key: 'counts', words: t('analytics.savingMode.counts', { single: row.single.builds, ordinary: row.ordinary.builds }) }]} /> : undefined,
        value: single,
        figure: wordsOf(single, row.single.tokens_cached),
        against: ordinary,
        againstFigure: wordsOf(ordinary, row.ordinary.tokens_cached),
        part: cached ? { value: row.single.tokens_cached, against: row.ordinary.tokens_cached } : undefined,
        change: single === null || ordinary === null ? null : changeOf(row.change[key], say),
      };
    });

  return (
    <>
      <section className="flex min-w-0 flex-col gap-4" aria-labelledby={costId} data-saving-part="cost">
        <Rule id={costId}>{t('analytics.savingMode.costTitle')}</Rule>
        <PairBars rows={rowsOf('cost_usd', usdWords, false, true)} legend={legend} missing={missing} label={t('analytics.savingMode.costChart')} lead />
      </section>
      <section className="flex min-w-0 flex-col gap-4" aria-labelledby={detailId} data-saving-part="detail">
        <Rule id={detailId}>{t('analytics.savingMode.detailTitle')}</Rule>
        <PairLegend legend={legend} partLegend={t('analytics.savingMode.cachedLegend')} />
        <div className="[container-type:inline-size] min-w-0">
          <div className="grid gap-x-10 gap-y-8 [@container(min-width:720px)]:grid-cols-2">
            {DETAIL.map((figure) => (
              <PairBars
                key={figure.key}
                title={t(figure.titleKey)}
                rows={rowsOf(figure.key, figure.words, figure.key === 'tokens_read', false)}
                legend={legend}
                missing={missing}
                label={t('analytics.savingMode.figureChart', { figure: t(figure.titleKey) })}
                showLegend={false}
              />
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
