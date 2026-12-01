import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { CaseRow } from '@/modules/test-suite/CaseRow';
import { useSuiteCases } from '@/modules/test-suite/hooks/useSuiteCases';
import { caseKey, RUN_WORD_KEYS, TRIGGER_KEYS } from '@/modules/test-suite/suiteWords';
import type { CaseKey } from '@/modules/test-suite/suiteWords';
import type { CaseRunTrigger, CaseRunWord, SuiteQuery, TestSuiteSummary } from '@/shared/test-suite-types';
import { Banner, Button, DayBars, EmptyState, Rule, Select, Shimmer } from '@/shared/ui';
import { formatShortDate } from '@/shared/utils';

/**
 * THE RUNS. First each suite's last night in words, the sentence the Bugs dashboard uses; a suite no night has run
 * says that. Then the window by day: the runs that began a break, and under the line the runs that ended one.
 *
 * THEN THE CASES BY THEIR NEWEST CHECK, newest first, each row led by the check: the run's word, when it ran and what
 * started it, what it saw, and under those the case it checked. Two filters narrow them: the run's word and what
 * started it.
 *
 * THE NIGHTS AND THE DAYS COME FROM THE STATS PART. When it did not answer, one sentence stands in their place and
 * the checks under it are drawn as on any other read.
 */

type ChecksViewProps = {
  /** The reading the head shows; its stats part holds the nights and the days. */
  summary: TestSuiteSummary;
  /** Moves each time a new reading lands; the read follows it. */
  turn: number;
  /** Opens a case's sheet. */
  onOpen: (key: CaseKey) => void;
};

/** The value a filter holds while it narrows nothing. */
const ALL = '*';
/** How many rows one Show more adds. */
const PAGE = 50;
const RUN_WORDS: CaseRunWord[] = ['held', 'broken', 'cannot-run'];
const TRIGGERS: CaseRunTrigger[] = ['nightly', 'rerun', 'build', 'hand', 'written'];

/** Rendered by TestSuiteTab while the tray stands on Checks. */
export function ChecksView({ summary, turn, onOpen }: ChecksViewProps) {
  const { t } = useTranslation();
  const nightsId = useId();
  const daysId = useId();
  const checksId = useId();
  const [run, setRun] = useState(ALL);
  const [trigger, setTrigger] = useState(ALL);

  const query = useMemo<SuiteQuery>(() => {
    const runWord = RUN_WORDS.find((item) => item === run);
    const startedBy = TRIGGERS.find((item) => item === trigger);
    return { order: 'checked', ...(runWord !== undefined ? { run: runWord } : {}), ...(startedBy !== undefined ? { trigger: startedBy } : {}) };
  }, [run, trigger]);
  const read = useSuiteCases(query, turn);

  const left = read.total - read.rows.length;
  const narrowed = run !== ALL || trigger !== ALL;
  const clear = () => {
    setRun(ALL);
    setTrigger(ALL);
  };

  return (
    <div className="flex min-w-0 flex-col gap-6" data-suite-view="checks">
      {summary.stats.ok ? (
        <>
          <section className="flex min-w-0 flex-col gap-2" aria-labelledby={nightsId}>
            <Rule id={nightsId} level={3}>{t('testSuite.checks.nights')}</Rule>
            <ul className="flex min-w-0 flex-col gap-1.5">
              {summary.stats.value.suites.map((suite) => (
                <li key={suite.name} className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm">
                  <span className="font-medium text-foreground">{suite.name}</span>
                  <span className="min-w-0 break-words text-muted-foreground">
                    {suite.night === null
                      ? t('kanban.dashboard.cases.noNight')
                      : t('kanban.dashboard.cases.night', {
                          date: formatShortDate(suite.night.day) ?? suite.night.day,
                          ran: suite.night.ran.toLocaleString(),
                          held: suite.night.held.toLocaleString(),
                          broken: suite.night.broken.toLocaleString(),
                          cannotRun: suite.night.cannot_run.toLocaleString(),
                        })}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <section className="flex min-w-0 flex-col gap-2" aria-labelledby={daysId}>
            <Rule id={daysId} level={3}>{t('testSuite.checks.byDay')}</Rule>
            <DayBars
              days={summary.stats.value.by_day.map((item) => ({
                day: item.day,
                values: [item.broke, item.held_again],
                title: t('testSuite.checks.dayTitle', { date: formatShortDate(item.day) ?? item.day, broke: item.broke, held: item.held_again }),
              }))}
              series={[{ label: t('testSuite.checks.broke'), tone: 'warn' }, { label: t('testSuite.checks.heldAgain'), tone: 'positive' }]}
              label={t('testSuite.checks.byDayLabel', { days: summary.stats.value.days })}
              peakLabel={(peak) => t('testSuite.checks.peak', { peak })}
            />
          </section>
        </>
      ) : (
        <Banner tone="warn">{t('testSuite.checks.statsMissing', { error: summary.stats.error })}</Banner>
      )}

      <section className="flex min-w-0 flex-col gap-3" aria-labelledby={checksId}>
        <Rule id={checksId} level={3} end={read.total.toLocaleString()}>{t('testSuite.checks.title')}</Rule>
        <div className="flex min-w-0 flex-wrap items-center gap-2" role="group" aria-label={t('testSuite.checks.filters')}>
          <Select
            ariaLabel={t('testSuite.checks.run')}
            options={[{ value: ALL, label: t('testSuite.checks.allRuns') }, ...RUN_WORDS.map((item) => ({ value: item, label: t(RUN_WORD_KEYS[item]) }))]}
            value={run}
            onChange={setRun}
          />
          <Select
            ariaLabel={t('testSuite.checks.trigger')}
            options={[{ value: ALL, label: t('testSuite.checks.allTriggers') }, ...TRIGGERS.map((item) => ({ value: item, label: t(TRIGGER_KEYS[item]) }))]}
            value={trigger}
            onChange={setTrigger}
          />
        </div>
        {read.error !== null && <Banner tone="warn">{t('testSuite.checks.failed', { error: read.error })}</Banner>}
        {read.rows.length === 0 && read.loading && <Shimmer as="p" className="text-sm">{t('testSuite.checks.reading')}</Shimmer>}
        {read.rows.length === 0 && !read.loading && read.error === null && (
          <EmptyState
            size="sm"
            title={t('testSuite.checks.none')}
            message={t('testSuite.checks.noneAbout')}
            actionLabel={narrowed ? t('testSuite.cases.clear') : undefined}
            onAction={narrowed ? clear : undefined}
          />
        )}
        {read.rows.length > 0 && (
          <div className="flex min-w-0 flex-col">
            <ul className="flex min-w-0 flex-col divide-y divide-border" aria-busy={read.loading || undefined}>
              {read.rows.map((item) => <CaseRow key={caseKey(item)} item={item} lead="check" onOpen={onOpen} />)}
            </ul>
            {left > 0 && (
              <Button
                variant="outline"
                size="sm"
                className="mt-2 self-start finger:h-11"
                busy={read.loading}
                onClick={read.more}
              >
                {t('testSuite.more', { n: Math.min(left, PAGE) })}
              </Button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
