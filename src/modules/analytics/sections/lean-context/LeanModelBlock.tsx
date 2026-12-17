import { useTranslation } from 'react-i18next';

import type { LeanModelRow, LeanTurnFigures } from '@/shared/lean-analytics-types';
import { humanizeTokens } from '@/shared/spend';
import { Readout, Rule } from '@/shared/ui';
import { ChangeReadout } from '@/modules/analytics/ChangeReadout';
import { modelWords, usdWords } from '@/modules/analytics/sections/figureWords';

/** The figures a turn shows, cost first; each with its words and the key of its name. */
const FIGURES: { key: keyof LeanTurnFigures; labelKey: string; words: (value: number) => string }[] = [
  { key: 'cost_usd', labelKey: 'analytics.leanContext.figures.cost', words: usdWords },
  { key: 're_reading', labelKey: 'analytics.leanContext.figures.reReading', words: (tokens) => humanizeTokens(Math.round(tokens)) },
  { key: 'fresh_reading', labelKey: 'analytics.leanContext.figures.freshReading', words: (tokens) => humanizeTokens(Math.round(tokens)) },
  { key: 'written', labelKey: 'analytics.leanContext.figures.written', words: (tokens) => humanizeTokens(Math.round(tokens)) },
];

/**
 * ONE MODEL'S TURN: the Lean chats' medians per turn, each signed against the ordinary chats' on the same model. Before any Lean
 * chat on the model, the ordinary medians stand alone under a plain line saying so. Drawn by LeanContextSection, once per model.
 */
export function LeanModelBlock({ row }: { row: LeanModelRow }) {
  const { t } = useTranslation('common');
  const unknown = t('analytics.leanContext.unknown');
  const hasLean = row.lean.turns > 0;
  const wordsOf = (value: number | null, words: (value: number) => string): string | null => (value === null ? null : words(value));

  return (
    <div className="flex min-w-0 flex-col gap-3" data-lean-model={row.model}>
      <Rule level={4}>{modelWords(row.model)}</Rule>
      <p className="text-xs text-muted-foreground">
        {t('analytics.leanContext.arms', { leanChats: row.lean.chats, leanTurns: row.lean.turns, chats: row.ordinary.chats, turns: row.ordinary.turns })}
      </p>
      {!hasLean && <p className="text-sm text-foreground">{t('analytics.leanContext.noLean')}</p>}
      <div className="[container-type:inline-size] min-w-0">
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 [@container(min-width:640px)]:grid-cols-4">
          {FIGURES.map((figure) =>
            hasLean ? (
              <ChangeReadout
                key={figure.key}
                figure={figure.key}
                label={t(figure.labelKey)}
                value={wordsOf(row.lean[figure.key], figure.words)}
                change={row.change[figure.key]}
                against={wordsOf(row.ordinary[figure.key], figure.words)}
                unknownLabel={unknown}
              />
            ) : (
              <Readout key={figure.key} label={t(figure.labelKey)} value={wordsOf(row.ordinary[figure.key], figure.words)} note={t('analytics.leanContext.ordinaryMedian')} unknownLabel={unknown} />
            ),
          )}
        </div>
      </div>
    </div>
  );
}
