import { CircleCheck } from 'lucide-react';
import { useId } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { CaseCureBadge } from '@/modules/test-suite/CaseCureBadge';
import { CaseRow } from '@/modules/test-suite/CaseRow';
import { useSuiteCases } from '@/modules/test-suite/hooks/useSuiteCases';
import { caseKey } from '@/modules/test-suite/suiteWords';
import type { CaseKey } from '@/modules/test-suite/suiteWords';
import type { CaseListed, SuiteQuery, TestSuiteSummary } from '@/shared/test-suite-types';
import { Banner, Button, EmptyState, Rule, Shimmer } from '@/shared/ui';
import { formatShortDate } from '@/shared/utils';

/**
 * WHAT IS WRONG, in the order it asks for a person: the regressions that wait on the operator, the other regressions,
 * the broken cases, the cases that could not run. Each group stands under its name and its count, and a group with
 * no case is left out, so the view is as long as the trouble is.
 *
 * WAITING ON YOU stands first and wears the amber count: two cures ended on each and it still breaks, so no third is
 * sent. That is said once, over the group.
 *
 * A REGRESSED CASE SAYS WHERE ITS CURE STANDS: when it broke, the cure's standing in the reader's words, and its
 * ticket's title, or that it has no card yet. Those come from the stats part; when that part did not answer, one
 * sentence says so over the view and the regressed rows stand without them.
 *
 * A GROUP'S COUNT IS THE WHOLE COUNT, never the rows read so far, and the regressed read's Show more stands under
 * whichever of its two groups is last, so no regressed case is out of reach.
 *
 * NOTHING WRONG IS A READING, AND A GOOD ONE: "Every case is holding", with how many that is.
 */

type BrokenViewProps = {
  /** The reading the head shows; its stats part says where each regression's cure stands. */
  summary: TestSuiteSummary;
  /** Moves each time a new reading lands; the three reads follow it. */
  turn: number;
  /** Opens a case's sheet. */
  onOpen: (key: CaseKey) => void;
};

const REGRESSED: SuiteQuery = { word: 'regressed', order: 'checked' };
const BROKEN: SuiteQuery = { word: 'broken', order: 'checked' };
const CANT_RUN: SuiteQuery = { word: "can't run", order: 'checked' };
/** How many rows one Show more adds. */
const PAGE = 50;

type GroupProps = { title: string; count: number; tone?: 'warn'; about?: string; children: ReactNode };

function Group({ title, count, tone, about, children }: GroupProps) {
  const id = useId();
  return (
    <section className="flex min-w-0 flex-col gap-1" aria-labelledby={id} data-suite-group="">
      <Rule id={id} level={3} end={count.toLocaleString()} endTone={tone}>{title}</Rule>
      {about !== undefined && <p className="text-xs text-muted-foreground">{about}</p>}
      {children}
    </section>
  );
}

/** Rendered by TestSuiteTab while the tray stands on Broken. */
export function BrokenView({ summary, turn, onOpen }: BrokenViewProps) {
  const { t } = useTranslation();
  const regressed = useSuiteCases(REGRESSED, turn);
  const broken = useSuiteCases(BROKEN, turn);
  const cantRun = useSuiteCases(CANT_RUN, turn);

  const reads = [regressed, broken, cantRun];
  const failed = reads.find((read) => read.error !== null)?.error ?? null;
  const shown = reads.reduce((count, read) => count + read.rows.length, 0);
  const total = reads.reduce((count, read) => count + read.total, 0);

  if (shown === 0 && failed !== null) return <Banner tone="warn">{t('testSuite.broken.failed', { error: failed })}</Banner>;
  if (shown === 0 && reads.some((read) => read.loading)) return <Shimmer as="p" className="text-sm">{t('testSuite.broken.reading')}</Shimmer>;
  if (total === 0) {
    return <EmptyState icon={CircleCheck} title={t('testSuite.broken.none')} message={t('testSuite.broken.noneAbout', { cases: summary.total.cases.toLocaleString() })} />;
  }

  const stats = summary.stats.ok ? summary.stats.value : null;
  const theirKeys = new Set((stats?.regressions.theirs ?? []).map(caseKey));
  const openOf = new Map((stats?.regressions.open ?? []).map((regression) => [caseKey(regression), regression] as const));
  const theirs = regressed.rows.filter((item) => theirKeys.has(caseKey(item)));
  const others = regressed.rows.filter((item) => !theirKeys.has(caseKey(item)));
  // A group's count is the whole count, not the rows read so far: the stats part counts every case that waits on the
  // operator, so this group says what the head says, and the other regressions are the rest of the read's total.
  const waiting = theirKeys.size;
  const otherRegressed = Math.max(0, regressed.total - waiting);
  // The two numbers come from two commands, list and stats, and may part: a row that is read is always drawn, whatever
  // the subtraction says.
  const drawOthers = others.length > 0 || otherRegressed > 0;

  /** Where a regressed case's cure stands; nothing when the stats part did not answer or does not name the case. */
  const standing = (item: CaseListed) => {
    const regression = openOf.get(caseKey(item));
    if (regression === undefined) return null;
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span>{t('testSuite.broken.brokeAt', { date: formatShortDate(regression.broke_at) ?? '—' })}</span>
        <CaseCureBadge walkWord={regression.walk_word} />
        <span className="min-w-0 break-words">{regression.ticket === null ? t('testSuite.broken.noCard') : regression.ticket.title}</span>
      </div>
    );
  };
  const rows = (items: CaseListed[], withStanding: boolean) => (
    <ul className="flex min-w-0 flex-col divide-y divide-border">
      {items.map((item) => (
        <CaseRow key={caseKey(item)} item={item} onOpen={onOpen}>
          {withStanding ? standing(item) : null}
        </CaseRow>
      ))}
    </ul>
  );
  const showMore = (read: { rows: CaseListed[]; total: number; loading: boolean; more: () => void }) => {
    const left = read.total - read.rows.length;
    if (left <= 0) return null;
    return (
      <Button
        variant="outline"
        size="sm"
        className="mt-2 self-start finger:h-11"
        busy={read.loading}
        onClick={read.more}
      >
        {t('testSuite.more', { n: Math.min(left, PAGE) })}
      </Button>
    );
  };

  return (
    <div className="flex min-w-0 flex-col gap-6" data-suite-view="broken">
      {failed !== null && <Banner tone="warn">{t('testSuite.broken.failed', { error: failed })}</Banner>}
      {!summary.stats.ok && <Banner tone="warn">{t('testSuite.broken.statsMissing', { error: summary.stats.error })}</Banner>}
      {theirs.length > 0 && (
        <Group title={t('testSuite.broken.theirs')} count={waiting} tone="warn" about={t('testSuite.broken.theirsAbout')}>
          {rows(theirs, true)}
          {!drawOthers && showMore(regressed)}
        </Group>
      )}
      {drawOthers && (
        <Group title={t('testSuite.broken.regressed')} count={Math.max(otherRegressed, others.length)}>
          {others.length > 0 && rows(others, true)}
          {showMore(regressed)}
        </Group>
      )}
      {theirs.length === 0 && !drawOthers && showMore(regressed)}
      {broken.rows.length > 0 && (
        <Group title={t('testSuite.broken.broken')} count={broken.total}>
          {rows(broken.rows, false)}
          {showMore(broken)}
        </Group>
      )}
      {cantRun.rows.length > 0 && (
        <Group title={t('testSuite.broken.cantRun')} count={cantRun.total}>
          {rows(cantRun.rows, false)}
          {showMore(cantRun)}
        </Group>
      )}
    </div>
  );
}
