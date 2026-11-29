import { ArrowRight, RefreshCw } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { useDebrief } from '@/modules/debrief/hooks/useDebrief';
import { useOutcomeCosts } from '@/modules/outcomes';
import { SCREEN_FRAME } from '@/shared/constants';
import type { DebriefLanding, DebriefStreak, Place } from '@/shared/types';
import { Button, DayChart, IconWord, Readout, Rule, ScrollArea } from '@/shared/ui';
import { cn } from '@/shared/utils';

/** How many days the bugs' chart shows, today included. */
const CHART_DAYS = 14;
/** How far back the page's cost of an outcome looks, in days: long enough that a quiet day does not leave it empty. */
const OUTCOME_DAYS = 30;
/** The most landings the list names; the rest are a count under it. */
const LANDINGS_SHOWN = 12;

/** Dollars as the page says them: three places under a dollar, two from there. */
function usd(amount: number): string {
  return amount < 1 ? `$${amount.toFixed(3)}` : `$${amount.toFixed(2)}`;
}

type DebriefPanelProps = {
  /** The places away from here with something waiting on the reader, as the navigation marks them: each is a row with the press to it. */
  waiting: Place[];
};

/**
 * TODAY: what the house did by itself today and what is waiting on the reader, on one page, so a look after time away answers
 * "what happened?" without a walk round the places.
 * - FOUR FIGURES: bugs fixed, heals landed, R&D candidates filed, and what the three services cost. One that could not be read is
 *   an unknown, never a zero.
 * - WAITING ON YOU: every place with a word owed or finished work unseen, each with the press to it. None is said in the green of
 *   finished work.
 * - LANDED TODAY: the cards that reached Done, the heals that ended and the candidates filed, newest first.
 * - RUNS: a quiet line for each run worth one (days in a row with a bug fixed, heals landed in a row, candidates adopted).
 * - WHAT AN OUTCOME COST: dollars per feature shipped, per bug fixed and per heal landed over thirty days, the three figures the
 *   Analytics area's Outcomes section opens with.
 * - THE BUGS, A DAY AT A TIME: fixed against opened over the last fourteen days.
 *
 * It only reads, from what the other pages already ask (`useDebrief`). The first face of Insights; drawn by project-workspace's
 * `WorkspaceMain`, which hands it the navigation's waiting places.
 */
export function DebriefPanel({ waiting }: DebriefPanelProps) {
  const { t } = useTranslation();
  const waitingId = useId();
  const landedId = useId();
  const runsId = useId();
  const daysId = useId();
  const { bugs, heals, scout, spend, landings, streaks, refresh } = useDebrief();
  const outcomes = useOutcomeCosts(OUTCOME_DAYS);
  const outcomesId = useId();

  const count = (figure: number) => figure.toLocaleString();
  const unknown = t('debrief.unknown', { defaultValue: 'not known' });
  const silent = t('debrief.silent', { defaultValue: 'Not answering' });
  const reading = t('debrief.reading', { defaultValue: 'Reading' });
  const noteOf = (source: unknown, words: string | null) => (source === undefined ? reading : source === null ? silent : words);
  const refreshWord = t('debrief.refresh', { defaultValue: 'Refresh' });

  const names: Record<string, string> = { jev: t('api.subtabs.jev'), deepseek: t('api.subtabs.deepseek'), gemini: t('api.subtabs.gemini') };
  const landingWords: Record<DebriefLanding['kind'], string> = {
    bug: t('debrief.landing.bug', { defaultValue: 'Bug fixed' }),
    heal: t('debrief.landing.heal', { defaultValue: 'Heal' }),
    candidate: t('debrief.landing.candidate', { defaultValue: 'Candidate' }),
  };
  const detailOf = (landing: DebriefLanding) => (landing.kind === 'heal' ? t('debrief.landing.closed', { defaultValue_one: '{{count}} row closed', defaultValue_other: '{{count}} rows closed', count: Number(landing.detail) }) : landing.detail);
  const streakWords = (streak: DebriefStreak) => {
    if (streak.kind === 'bugDays') return t('debrief.streak.bugDays', { defaultValue: '{{count}} days in a row with a bug fixed', count: streak.count });
    if (streak.kind === 'healsClean') return t('debrief.streak.healsClean', { defaultValue: '{{count}} heals landed in a row', count: streak.count });
    return t('debrief.streak.adopted', { defaultValue_one: '{{count}} R&D candidate adopted', defaultValue_other: '{{count}} R&D candidates adopted', count: streak.count });
  };
  const clock = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

  const days = bugs?.days.slice(-CHART_DAYS) ?? [];
  const shown = landings.slice(0, LANDINGS_SHOWN);

  return (
    <ScrollArea className="h-full">
      <div className={cn(SCREEN_FRAME, 'flex flex-col gap-8 py-6')} data-debrief="">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between lg:gap-6">
          <div className="grid min-w-0 flex-1 grid-cols-2 gap-x-10 gap-y-6 lg:grid-cols-4" data-debrief-figures="">
            <Readout
              size="lg"
              label={t('debrief.bugs', { defaultValue: 'Bugs fixed' })}
              value={bugs?.fixed ?? null}
              tone={bugs !== null && bugs !== undefined && bugs.fixed > 0 ? 'positive' : undefined}
              note={noteOf(bugs, bugs ? t('debrief.bugsNote', { defaultValue: '{{opened}} opened · {{open}} open', opened: count(bugs.opened), open: count(bugs.open) }) : null)}
              change={bugs ? { words: t('debrief.yesterday', { defaultValue: '{{count}} yesterday', count: bugs.fixedYesterday }) } : undefined}
              unknownLabel={unknown}
            />
            <Readout
              size="lg"
              label={t('debrief.heals', { defaultValue: 'Heals landed' })}
              value={heals?.landed ?? null}
              tone={heals !== null && heals !== undefined && heals.landed > 0 ? 'positive' : undefined}
              note={noteOf(heals, heals ? t('debrief.healsNote', { defaultValue_one: '{{count}} row closed · {{walking}} walking', defaultValue_other: '{{count}} rows closed · {{walking}} walking', count: heals.closed, walking: count(heals.walking) }) : null)}
              change={heals && heals.blocked > 0 ? { words: t('debrief.blocked', { defaultValue: '{{count}} blocked', count: heals.blocked }), tone: 'warn' } : undefined}
              unknownLabel={unknown}
            />
            <Readout
              size="lg"
              label={t('debrief.candidates', { defaultValue: 'R&D candidates' })}
              value={scout?.filed ?? null}
              note={noteOf(scout, scout
                ? scout.out
                  ? t('debrief.scoutOut', { defaultValue: 'A scout is out' })
                  : scout.lastFiled === null
                    ? t('debrief.scoutNone', { defaultValue: 'No scout has been out' })
                    : t('debrief.scoutLast', { defaultValue: 'The last scout filed {{count}}', count: scout.lastFiled })
                : null)}
              unknownLabel={unknown}
            />
            <Readout
              size="lg"
              label={t('debrief.spend', { defaultValue: 'Spent today' })}
              value={spend ? usd(spend.total) : null}
              note={noteOf(spend, spend
                ? spend.services.map((each) => `${names[each.id]} ${each.failed || each.usd === null ? '—' : usd(each.usd)}`).join(' · ')
                : null)}
              unknownLabel={unknown}
            />
          </div>
          <Button variant="outline" className="h-9 flex-none self-start finger:size-11 finger:px-0" aria-label={refreshWord} title={refreshWord} onClick={refresh}>
            <IconWord icon={RefreshCw} word={refreshWord} />
          </Button>
        </div>

        <div className="grid grid-cols-1 items-start gap-x-12 gap-y-8 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-8">
            <section className="flex min-w-0 flex-col gap-3" aria-labelledby={waitingId} data-debrief-waiting={waiting.length}>
              <Rule id={waitingId} end={waiting.length > 0 ? count(waiting.length) : undefined}>{t('debrief.waitingTitle', { defaultValue: 'Waiting on you' })}</Rule>
              {waiting.length === 0 ? (
                <p className="text-sm text-[var(--pos-ink)]">{t('debrief.waitingNone', { defaultValue: 'Nothing is waiting on you.' })}</p>
              ) : (
                <ul className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2">
                  {waiting.map((place) => {
                    const open = t('debrief.open', { defaultValue: 'Open {{name}}', name: place.label });
                    return (
                      <li key={place.id} className="col-span-3 grid grid-cols-subgrid items-center" data-debrief-place={place.id}>
                        <span className="text-sm font-medium text-foreground">{place.label}</span>
                        <span className={cn('truncate text-sm', place.mark?.kind === 'done' ? 'text-[var(--pos-ink)]' : 'text-accent-ink')}>{place.mark?.words}</span>
                        <Button variant="outline" size="icon" className="size-9 finger:size-11" aria-label={open} title={open} onClick={place.go}>
                          <ArrowRight aria-hidden="true" />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {streaks.length > 0 && (
              <section className="flex min-w-0 flex-col gap-3" aria-labelledby={runsId} data-debrief-runs="">
                <Rule id={runsId}>{t('debrief.runsTitle', { defaultValue: 'Runs' })}</Rule>
                <ul className="flex flex-col gap-1.5">
                  {streaks.map((streak) => (
                    <li key={streak.kind} className="text-sm text-muted-foreground" data-debrief-run={streak.kind}>{streakWords(streak)}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <section className="flex min-w-0 flex-col gap-3" aria-labelledby={landedId} data-debrief-landed={landings.length}>
            <Rule id={landedId} end={landings.length > 0 ? count(landings.length) : undefined}>{t('debrief.landedTitle', { defaultValue: 'Landed today' })}</Rule>
            {landings.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('debrief.landedNone', { defaultValue: 'Nothing has landed yet today.' })}</p>
            ) : (
              <ul className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-2">
                {shown.map((landing) => (
                  <li key={landing.key} className="col-span-3 grid grid-cols-subgrid items-baseline" data-debrief-landing={landing.kind}>
                    <span className="whitespace-nowrap font-mono text-xs tabular-nums text-muted-foreground">{clock(landing.at)}</span>
                    <span className="whitespace-nowrap text-xs text-muted-foreground">{landingWords[landing.kind]}</span>
                    <span className="min-w-0 text-sm text-foreground">
                      <span className="block truncate" title={landing.title}>{landing.title}</span>
                      {landing.detail !== '' && <span className="block truncate text-xs text-muted-foreground">{detailOf(landing)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {landings.length > shown.length && (
              <p className="text-xs text-muted-foreground">{t('debrief.landedMore', { defaultValue: 'and {{count}} more', count: landings.length - shown.length })}</p>
            )}
          </section>
        </div>

        <section className="flex min-w-0 flex-col gap-4" aria-labelledby={outcomesId} data-debrief-outcomes="">
          <Rule id={outcomesId} end={t('debrief.outcomesWindow', { defaultValue: '{{count}} days', count: OUTCOME_DAYS })}>{t('debrief.outcomesTitle', { defaultValue: 'What an outcome cost' })}</Rule>
          <div className="grid grid-cols-1 gap-x-10 gap-y-5 sm:grid-cols-3">
            {([
              ['features', outcomes.features, t('debrief.perFeature', { defaultValue: 'Per feature shipped' })],
              ['bugs', outcomes.bugs, t('debrief.perBug', { defaultValue: 'Per bug fixed · last day' })],
              ['heals', outcomes.heals, t('debrief.perHeal', { defaultValue: 'Per heal landed' })],
            ] as const).map(([id, cost, label]) => (
              <div key={id} data-debrief-outcome={id}>
                <Readout
                  label={label}
                  value={cost === null || cost.each === null ? null : usd(cost.each)}
                  note={cost === null ? silent : (
                    <>
                      {t('debrief.outcomeNote', { defaultValue: '{{total}} over {{count}}', total: usd(cost.usd), count: cost.count })}
                      {cost.worthEach !== null && (
                        <span className="mt-1 block" data-debrief-worth="">
                          <span className="border-b border-dashed border-muted-foreground/60 text-muted-foreground">
                            {t('debrief.worthEach', { defaultValue: '≈ {{usd}} worth each', usd: usd(cost.worthEach) })}
                          </span>
                          <span className="ml-2 text-xs text-muted-foreground">{t('debrief.notSpent', { defaultValue: 'not spent · {{model}} rates', model: outcomes.rateLabel })}</span>
                        </span>
                      )}
                    </>
                  )}
                  unknownLabel={unknown}
                />
              </div>
            ))}
          </div>
        </section>

        {days.length > 0 && (
          <section className="flex flex-col gap-4" aria-labelledby={daysId} data-debrief-days="">
            <Rule id={daysId}>{t('debrief.daysTitle', { defaultValue: 'The bugs, a day at a time' })}</Rule>
            <DayChart
              form="columns"
              series={[
                { label: t('debrief.fixed', { defaultValue: 'Fixed' }), total: count(days.reduce((sum, day) => sum + day.fixed, 0)), mark: 'ink' },
                { label: t('debrief.opened', { defaultValue: 'Opened' }), total: count(days.reduce((sum, day) => sum + day.opened, 0)), mark: 'pale' },
              ]}
              days={days.map((day) => ({ day: day.day, values: [day.fixed, day.opened], figures: [count(day.fixed), count(day.opened)] }))}
              label={t('debrief.daysPlot', { defaultValue: 'Bugs fixed and opened by day, {{count}} days', count: days.length })}
              tickWords={count}
              todayLabel={t('debrief.todayLabel', { defaultValue: 'today' })}
            />
          </section>
        )}
      </div>
    </ScrollArea>
  );
}
