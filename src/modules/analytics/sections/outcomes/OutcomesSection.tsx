import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { OUTCOME_RATE_IDS, SUBSCRIPTION_RATES, useOutcomeCosts } from '@/modules/outcomes';
import type { OutcomeWorthCost } from '@/modules/outcomes';
import { humanizeDuration, humanizeTokens } from '@/shared/spend';
import { DayChart, Readout, Rule, SegmentedControl, ShareBar } from '@/shared/ui';

/** The most outcomes a list names, dearest first; the rest are a count under it. */
const ROWS_SHOWN = 8;

/** Dollars as the section says them: three places under a dollar, two from there. */
function usd(amount: number): string {
  return amount < 1 ? `$${amount.toFixed(3)}` : `$${amount.toFixed(2)}`;
}

/** One landed outcome as a list draws it: its cost, and what its subscription tokens are worth. */
type OutcomeRow = OutcomeWorthCost['rows'][number];

/** A WORTH, never a spend: what subscription tokens would have cost at an API rate. Dashed under, in the quiet ink, led by ≈, so it is never read as money paid. */
const WORTH = 'border-b border-dashed border-muted-foreground/60 text-muted-foreground';

type OutcomesSectionProps = {
  /** The panel's window, in days. */
  days: number;
  /** The panel's way to another section; this one points at none. */
  openSection: (id: string) => void;
};

/**
 * THE OUTCOMES SECTION OF THE ANALYTICS AREA: what a finished thing cost, so "is the house getting better or only busier" has a
 * number.
 * - THREE FIGURES: dollars per roadmap feature completed, per bug fixed and per heal landed. Each is every paid dollar that went
 *   on that kind of work over the window, the lost included (a blocked heal, a walk stopped or handed back), over the ones that
 *   landed. Work that rode the Claude subscription paid no dollars, so each figure's line says its tokens too.
 * - THE HEALS, A DAY AT A TIME: dollars per landed heal for each day, a day with none landed left empty.
 * - WHERE IT WENT: the features, the bugs and the heals of the window, dearest first, each as a bar against the dearest.
 *
 * - A WORTH BESIDE THE SPEND: the tokens of the stages that billed nothing (they rode the Claude subscription) valued at one
 *   model's published API rate, chosen on the switch over the figures because the dispatcher does not record which Claude model a
 *   stage ran on. It is led by ≈, dashed under and said to be not spent, and is never added to a dollar figure.
 *
 * It reads what the app already holds (`useOutcomeCosts`), not a route of its own, so it draws no "taken at" line. The bugs are
 * the walks the dispatcher still reports, which is the last day whatever the window, and the section says so.
 */
export function OutcomesSection({ days }: OutcomesSectionProps) {
  const { t } = useTranslation('common');
  const daysId = useId();
  const { features, bugs, heals, healDays, rate, rateLabel, setRate } = useOutcomeCosts(days);

  const unknown = t('analytics.outcomes.unknown');
  const silent = t('analytics.outcomes.silent');
  const windowWords = t('analytics.outcomes.window', { count: days });
  const lastDay = t('analytics.outcomes.lastDay');

  const noteOf = (cost: OutcomeWorthCost | null, span: string) => {
    if (cost === null) return silent;
    if (cost.count === 0) return t('analytics.outcomes.none', { span });
    const parts = [t('analytics.outcomes.over', { total: usd(cost.usd), count: cost.count, span })];
    if (cost.tokensEach !== null && cost.tokensEach > 0) parts.push(t('analytics.outcomes.tokensEach', { tokens: humanizeTokens(cost.tokensEach) }));
    const worth = cost.worthEach === null ? null : (
      <span className="mt-1.5 block" data-outcomes-worth="">
        <span className={WORTH}>{t('analytics.outcomes.worthEach', { usd: usd(cost.worthEach) })}</span>
        <span className="ml-2 text-xs text-muted-foreground">{t('analytics.outcomes.notSpent')}</span>
      </span>
    );
    return <>{parts.join(' · ')}{worth}</>;
  };
  const lostOf = (cost: OutcomeWorthCost | null) =>
    cost !== null && cost.lostCount > 0
      ? { words: t('analytics.outcomes.lost', { usd: usd(cost.lostUsd), count: cost.lostCount }), tone: 'warn' as const }
      : undefined;

  const kinds: { id: 'features' | 'bugs' | 'heals'; cost: OutcomeWorthCost | null; label: string; title: string; span: string }[] = [
    { id: 'features', cost: features, label: t('analytics.outcomes.perFeature'), title: t('analytics.outcomes.features'), span: windowWords },
    { id: 'bugs', cost: bugs, label: t('analytics.outcomes.perBug'), title: t('analytics.outcomes.bugs'), span: lastDay },
    { id: 'heals', cost: heals, label: t('analytics.outcomes.perHeal'), title: t('analytics.outcomes.heals'), span: windowWords },
  ];

  const detailOf = (row: OutcomeRow) => {
    const parts: string[] = [];
    if (row.tokens > 0) parts.push(t('analytics.outcomes.tokens', { tokens: humanizeTokens(row.tokens) }));
    if (row.seconds !== null && row.seconds > 0) parts.push(humanizeDuration(row.seconds));
    if (row.closed !== undefined) parts.push(t('analytics.outcomes.closed', { count: row.closed }));
    return parts.join(' · ');
  };

  const plotted = healDays.some((day) => day.each !== null);

  return (
    <div className="flex min-w-0 flex-col gap-8" data-outcomes="" data-outcomes-rate={rate}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2" data-outcomes-rate-row="">
        <SegmentedControl
          label={t('analytics.outcomes.rateLabel')}
          options={OUTCOME_RATE_IDS.map((id) => ({ value: id, label: SUBSCRIPTION_RATES[id].label }))}
          value={rate}
          onChange={setRate}
        />
        <p className="min-w-0 text-xs text-muted-foreground">{t('analytics.outcomes.rateNote', { model: rateLabel })}</p>
      </div>

      <div className="grid grid-cols-1 gap-x-10 gap-y-6 sm:grid-cols-3" data-outcomes-figures="">
        {kinds.map((kind) => (
          <div key={kind.id} data-outcomes-figure={kind.id}>
            <Readout
              size="lg"
              label={kind.label}
              value={kind.cost === null || kind.cost.each === null ? null : usd(kind.cost.each)}
              note={noteOf(kind.cost, kind.span)}
              change={lostOf(kind.cost)}
              unknownLabel={unknown}
            />
          </div>
        ))}
      </div>

      {plotted && (
        <section className="flex min-w-0 flex-col gap-4" aria-labelledby={daysId} data-outcomes-days="">
          <Rule id={daysId}>{t('analytics.outcomes.daysTitle')}</Rule>
          <DayChart
            form="lines"
            series={[{ label: t('analytics.outcomes.perHeal'), total: heals === null || heals.each === null ? undefined : usd(heals.each), mark: 'ink' }]}
            days={healDays.map((day) => ({
              day: day.day,
              values: [day.each],
              figures: [day.each === null ? null : usd(day.each)],
              note: t('analytics.outcomes.landedThatDay', { count: day.landed }),
            }))}
            label={t('analytics.outcomes.daysPlot', { count: healDays.length })}
            tickWords={usd}
            todayLabel={t('analytics.outcomes.todayLabel')}
          />
        </section>
      )}

      <div className="grid grid-cols-1 items-start gap-x-12 gap-y-8 xl:grid-cols-3">
        {kinds.map((kind) => (
          <OutcomeList key={kind.id} id={kind.id} title={kind.title} span={kind.span} cost={kind.cost} silent={silent} detailOf={detailOf} worthWords={(amount) => t('analytics.outcomes.rowWorth', { usd: usd(amount) })} />
        ))}
      </div>
    </div>
  );
}

type OutcomeListProps = {
  id: string;
  title: string;
  /** What the list covers, at the heading's end ("30 days", "the last day"). */
  span: string;
  cost: OutcomeWorthCost | null;
  silent: string;
  detailOf: (row: OutcomeRow) => string;
  /** A row's subscription tokens valued, in words ("≈ $12.40 worth"). */
  worthWords: (usd: number) => string;
};

/** One kind's outcomes, dearest first, each a bar against the dearest with its dollars. Rendered by the section above, and by nothing else. */
function OutcomeList({ id, title, span, cost, silent, detailOf, worthWords }: OutcomeListProps) {
  const { t } = useTranslation('common');
  const headingId = useId();
  const rows = cost?.rows ?? [];
  const shown = rows.slice(0, ROWS_SHOWN);
  const most = shown[0]?.usd ?? 0;
  return (
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby={headingId} data-outcomes-list={id}>
      <Rule id={headingId} end={span}>{title}</Rule>
      {cost === null ? (
        <p className="text-sm text-muted-foreground">{silent}</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('analytics.outcomes.listNone')}</p>
      ) : (
        <ul className="flex min-w-0 flex-col gap-3">
          {shown.map((row) => {
            const detail = detailOf(row);
            return (
              <li key={row.key} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1" data-outcomes-row={id}>
                <span className="truncate text-sm text-foreground" title={row.title}>{row.title}</span>
                <span className="text-right text-sm tabular-nums text-foreground">{usd(row.usd)}</span>
                <span className="col-span-2"><ShareBar share={most === 0 ? 0 : row.usd / most} /></span>
                {(detail !== '' || row.worth !== null) && (
                  <span className="col-span-2 flex min-w-0 items-baseline justify-between gap-x-4 text-xs text-muted-foreground">
                    <span className="truncate">{detail}</span>
                    {row.worth !== null && <span className={`flex-none tabular-nums ${WORTH}`} data-outcomes-row-worth="">{worthWords(row.worth)}</span>}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {rows.length > shown.length && (
        <p className="text-xs text-muted-foreground">{t('analytics.outcomes.more', { count: rows.length - shown.length })}</p>
      )}
    </section>
  );
}
