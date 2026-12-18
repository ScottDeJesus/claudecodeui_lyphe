import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { SavingBuild, SavingKind, SavingKindRow } from '@/shared/saving-mode-types';
import { Rule } from '@/shared/ui';
import { TimeDots } from '@/modules/analytics/charts/TimeDots';
import { usdWords } from '@/modules/analytics/sections/figureWords';

/** How many single builds of a kind its time line needs before it says more than the rows above it. */
const MIN_DOTS = 3;
const MS_PER_S = 1000;

const KIND_KEYS: Record<SavingKind, string> = {
  feature: 'analytics.savingMode.kinds.feature',
  card: 'analytics.savingMode.kinds.card',
  inline: 'analytics.savingMode.kinds.inline',
};

/**
 * COST OVER TIME, per kind with at least MIN_DOTS single-session builds: each build's cost on the day it finished, against the
 * ordinary median cost per build of its kind as a dashed line. A kind with fewer says, in one small line, when its line will be
 * drawn. Drawn by SavingBuildCharts, last.
 */
export function SavingTimeCharts({ builds, kinds }: { builds: SavingBuild[]; kinds: SavingKindRow[] }) {
  const { t } = useTranslation('common');
  const headingId = useId();
  const counted = kinds.map((row) => ({ row, ofKind: builds.filter((build) => build.kind === row.kind) })).filter((entry) => entry.ofKind.length > 0);
  const drawn = counted.filter((entry) => entry.ofKind.length >= MIN_DOTS);
  const dateWords = (at: number) => new Date(at * MS_PER_S).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const tickWords = (value: number) => (value === 0 ? '0' : `$${value.toLocaleString()}`);

  return (
    <section className="flex min-w-0 flex-col gap-4" aria-labelledby={headingId} data-saving-part="time">
      <Rule id={headingId}>{t('analytics.savingMode.timeTitle')}</Rule>
      {drawn.length > 0 && (
        <div className="[container-type:inline-size] min-w-0">
          <div className="grid gap-x-10 gap-y-8 [@container(min-width:720px)]:grid-cols-2">
            {drawn.map(({ row, ofKind }) => (
              <TimeDots
                key={row.kind}
                title={t(KIND_KEYS[row.kind])}
                dots={ofKind.map((build) => ({ key: build.chain ?? `${build.name}/${build.finished_at}`, at: build.finished_at, value: build.cost_usd, figure: usdWords(build.cost_usd), label: build.name }))}
                reference={row.ordinary.cost_usd === null ? null : { value: row.ordinary.cost_usd, words: t('analytics.savingMode.median', { cost: usdWords(row.ordinary.cost_usd) }) }}
                dotsLegend={t('analytics.savingMode.timeDots')}
                label={t('analytics.savingMode.timeChart', { kind: t(KIND_KEYS[row.kind]) })}
                tickWords={tickWords}
                dateWords={dateWords}
                crowdedWords={t('analytics.savingMode.timeCrowded')}
              />
            ))}
          </div>
        </div>
      )}
      {counted.length > drawn.length && <p className="text-xs text-muted-foreground">{t('analytics.savingMode.timeTooFew', { count: MIN_DOTS })}</p>}
    </section>
  );
}
