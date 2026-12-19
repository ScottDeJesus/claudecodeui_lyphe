import { useTranslation } from 'react-i18next';

import type { LeanModelRow, LeanTurnFigures } from '@/shared/lean-analytics-types';
import { humanizeTokens } from '@/shared/spend';
import { Rule } from '@/shared/ui';
import { PairBars, PairLegend } from '@/modules/analytics/charts/PairBars';
import { RowMarks } from '@/modules/analytics/charts/RowMarks';
import { changeOf, modelWords, usdWords } from '@/modules/analytics/sections/figureWords';

const tokenWords = (tokens: number) => humanizeTokens(Math.round(tokens));

/** The small multiples after the cost, each on its own scale. */
const READING: { key: keyof LeanTurnFigures; titleKey: string }[] = [
  { key: 're_reading', titleKey: 'analytics.leanContext.figures.reReading' },
  { key: 'fresh_reading', titleKey: 'analytics.leanContext.figures.freshReading' },
  { key: 'written', titleKey: 'analytics.leanContext.figures.written' },
];

/**
 * WHAT A TURN COSTS, per model: the Lean chats' median cost per turn against the ordinary chats' on the same model as paired
 * bars with the signed change; then re-reading, fresh reading and tokens written as small multiples, each on its own scale. A
 * model with no Lean chat yet says so in the Lean bar's place, never a zero. Drawn by LeanContextSection when any model is counted.
 */
export function LeanCostCharts({ models }: { models: LeanModelRow[] }) {
  const { t } = useTranslation('common');
  const legend: [string, string] = [t('analytics.leanContext.lean'), t('analytics.leanContext.ordinary')];
  const missing: [string, string] = [t('analytics.leanContext.noLean'), t('analytics.leanContext.noOrdinary')];
  const say = (signed: string | null) => (signed === null ? t('analytics.leanContext.even') : t('analytics.leanContext.vsOrdinary', { signed }));

  /** Every model's pair for one figure; an arm with no turn stays null, so its bar is words. */
  const rowsOf = (key: keyof LeanTurnFigures, words: (value: number) => string, counted: boolean) =>
    models.map((row) => {
      const lean = row.lean.turns > 0 ? row.lean[key] : null;
      const ordinary = row.ordinary.turns > 0 ? row.ordinary[key] : null;
      const arms = [
        { key: 'lean', turns: row.lean.turns, words: t('analytics.leanContext.armLean', { chats: row.lean.chats, turns: row.lean.turns }) },
        { key: 'ordinary', turns: row.ordinary.turns, words: t('analytics.leanContext.armOrdinary', { chats: row.ordinary.chats, turns: row.ordinary.turns }) },
        // An arm with no turn is said once, in its bar's place; its zero counts would only repeat it.
      ].filter((arm) => arm.turns > 0);
      return {
        key: row.model,
        label: modelWords(row.model),
        marks: counted ? <RowMarks marks={arms} /> : undefined,
        value: lean,
        figure: lean === null ? null : words(lean),
        against: ordinary,
        againstFigure: ordinary === null ? null : words(ordinary),
        change: lean === null || ordinary === null ? null : changeOf(row.change[key], say),
      };
    });

  return (
    <>
      <PairBars rows={rowsOf('cost_usd', usdWords, true)} legend={legend} missing={missing} label={t('analytics.leanContext.costChart')} lead />
      <div className="flex min-w-0 flex-col gap-4 pt-2" data-lean-part="reading">
        <Rule level={4}>{t('analytics.leanContext.readingTitle')}</Rule>
        <PairLegend legend={legend} />
        <div className="[container-type:inline-size] min-w-0">
          <div className="grid gap-x-10 gap-y-8 [@container(min-width:720px)]:grid-cols-3">
            {READING.map((figure) => (
              <PairBars
                key={figure.key}
                title={t(figure.titleKey)}
                rows={rowsOf(figure.key, tokenWords, false)}
                legend={legend}
                missing={missing}
                label={t('analytics.leanContext.figureChart', { figure: t(figure.titleKey) })}
                showLegend={false}
              />
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
