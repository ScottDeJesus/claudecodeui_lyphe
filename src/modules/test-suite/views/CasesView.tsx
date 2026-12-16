import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { CaseRow } from '@/modules/test-suite/CaseRow';
import { useSettledText } from '@/modules/test-suite/hooks/useSettledText';
import { useSuiteCases } from '@/modules/test-suite/hooks/useSuiteCases';
import { caseKey } from '@/modules/test-suite/suiteWords';
import type { CaseKey } from '@/modules/test-suite/suiteWords';
import type { CaseWord, SuiteQuery, TestSuiteSummary } from '@/shared/test-suite-types';
import type { DataTableColumn } from '@/shared/types';
import { Badge, Banner, Button, DataTable, EmptyState, Input, Select, Shimmer } from '@/shared/ui';

/**
 * EVERY CASE, NARROWED. First the suites as a table, what is wrong next to each suite's name so the columns a phone
 * shows without scrolling are the ones a reader came for; a suite's name is a press that narrows the list to it.
 *
 * THEN ONE ROW OF FILTERS, in the order a reader narrows: the suite, its area (offered once a suite is chosen, each
 * with its count), the word, and a search of the sentences, the names and what a run saw. The filters wrap on a
 * phone; only the table scrolls sideways, inside its own frame.
 *
 * The search field stands as tall as the pickers beside it, 48 px, so the row reads as one line of controls.
 *
 * THE COUNT SAYS SHOWN OF TOTAL, so a list cut at fifty never reads as the whole. Show more adds the next fifty.
 *
 * NOTHING FITS is said in words, with the way back (Clear the filters) beside it.
 */

type CasesViewProps = {
  /** The reading the head shows: the suites, their areas and their counts. */
  summary: TestSuiteSummary;
  /** Moves each time a new reading lands; the read follows it. */
  turn: number;
  /** Opens a case's sheet. */
  onOpen: (key: CaseKey) => void;
};

type SuiteRow = TestSuiteSummary['suites'][number];

/** The value a filter holds while it narrows nothing. */
const ALL = '*';
/** How many rows one Show more adds. */
const PAGE = 50;
/** How long the search waits after the last key before it asks. */
const SEARCH_SETTLE_MS = 300;
/** The longest search the relay reads (Q_MAX_CHARS in server/modules/test-suite/test-suite.query.ts): the field stops there, so it never asks what the relay refuses. */
const SEARCH_MAX_CHARS = 200;
/** The area choice for the cases with no file, which the relay reads as an empty area=; a slash is never an area's name, so it collides with none. */
const NO_AREA = '/';

const WORD_CHOICES: Array<{ value: CaseWord | 'failing'; key: string }> = [
  { value: 'failing', key: 'testSuite.cases.failing' },
  { value: 'holding', key: 'roadmap.cases.word.holding' },
  { value: 'broken', key: 'roadmap.cases.word.broken' },
  { value: 'regressed', key: 'roadmap.cases.word.regressed' },
  { value: "can't run", key: 'roadmap.cases.word.cantRun' },
  { value: 'not run', key: 'roadmap.cases.word.notRun' },
  { value: 'draft', key: 'testSuite.word.draft' },
];

/** Rendered by TestSuiteTab while the tray stands on Cases. */
export function CasesView({ summary, turn, onOpen }: CasesViewProps) {
  const { t } = useTranslation();
  const [suite, setSuite] = useState(ALL);
  const [area, setArea] = useState(ALL);
  const [word, setWord] = useState(ALL);
  const [typed, setTyped] = useState('');
  const q = useSettledText(typed, SEARCH_SETTLE_MS).trim();

  const query = useMemo<SuiteQuery>(() => {
    const chosenWord = WORD_CHOICES.find((choice) => choice.value === word)?.value;
    return {
      ...(suite !== ALL ? { suite } : {}),
      ...(suite !== ALL && area !== ALL ? { area: area === NO_AREA ? '' : area } : {}),
      ...(chosenWord !== undefined ? { word: chosenWord } : {}),
      ...(q !== '' ? { q } : {}),
    };
  }, [suite, area, word, q]);
  const read = useSuiteCases(query, turn);

  const chosen = summary.suites.find((item) => item.name === suite) ?? null;
  const narrowed = suite !== ALL || word !== ALL || typed !== '';
  const left = read.total - read.rows.length;
  const figure = (count: number) => count.toLocaleString();
  const chooseSuite = (next: string) => {
    setSuite(next);
    setArea(ALL);
  };
  const clear = () => {
    chooseSuite(ALL);
    setWord(ALL);
    setTyped('');
  };

  const columns: DataTableColumn<SuiteRow>[] = [
    {
      key: 'suite',
      label: t('testSuite.cases.columns.suite'),
      render: (row) => (
        <Button
          variant="link"
          size="sm"
          className="h-auto min-h-9 justify-start px-0 text-left finger:min-h-11 finger:min-w-11"
          aria-pressed={row.name === suite}
          title={t('testSuite.cases.narrowTo', { suite: row.name })}
          onClick={() => chooseSuite(row.name)}
        >
          {row.name}
        </Button>
      ),
    },
    {
      key: 'regressed',
      label: t('testSuite.cases.columns.regressed'),
      align: 'end',
      render: (row) => (row.counts.regressed > 0 ? <Badge tone="warn" className="vv-badge--compact">{figure(row.counts.regressed)}</Badge> : figure(row.counts.regressed)),
    },
    { key: 'broken', label: t('testSuite.cases.columns.broken'), align: 'end', render: (row) => figure(row.counts.broken) },
    { key: 'cantRun', label: t('testSuite.cases.columns.cantRun'), align: 'end', render: (row) => figure(row.counts.cant_run) },
    { key: 'holding', label: t('testSuite.cases.columns.holding'), align: 'end', render: (row) => figure(row.counts.holding) },
    { key: 'cases', label: t('testSuite.cases.columns.cases'), align: 'end', render: (row) => figure(row.counts.cases) },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-5" data-suite-view="cases">
      <DataTable rows={summary.suites} columns={columns} rowKey={(row) => row.name} label={t('testSuite.cases.suitesLabel')} />

      <div className="flex min-w-0 flex-wrap items-center gap-2" role="group" aria-label={t('testSuite.cases.filters')}>
        <Select
          ariaLabel={t('testSuite.cases.suite')}
          options={[{ value: ALL, label: t('testSuite.cases.allSuites') }, ...summary.suites.map((item) => ({ value: item.name, label: item.name, hint: figure(item.counts.cases) }))]}
          value={suite}
          onChange={chooseSuite}
        />
        {chosen !== null && (
          <Select
            ariaLabel={t('testSuite.cases.area')}
            options={[{ value: ALL, label: t('testSuite.cases.allAreas') }, ...chosen.areas.map((item) => ({ value: item.name ?? NO_AREA, label: item.name ?? t('testSuite.cases.noArea'), hint: figure(item.counts.cases) }))]}
            value={area}
            onChange={setArea}
          />
        )}
        <Select
          ariaLabel={t('testSuite.cases.word')}
          options={[{ value: ALL, label: t('testSuite.cases.allWords') }, ...WORD_CHOICES.map((choice) => ({ value: choice.value, label: t(choice.key) }))]}
          value={word}
          onChange={setWord}
        />
        <Input
          type="search"
          className="h-12 finger:h-12 min-w-0 flex-1 basis-56"
          aria-label={t('testSuite.cases.search')}
          placeholder={t('testSuite.cases.searchHint')}
          value={typed}
          maxLength={SEARCH_MAX_CHARS}
          onChange={(event) => setTyped(event.target.value)}
        />
      </div>

      {read.error !== null && <Banner tone="warn">{t('testSuite.cases.failed', { error: read.error })}</Banner>}
      {read.rows.length === 0 && read.loading && <Shimmer as="p" className="text-sm">{t('testSuite.cases.reading')}</Shimmer>}
      {read.rows.length === 0 && !read.loading && read.error === null && (
        <EmptyState
          size="sm"
          title={t('testSuite.cases.none')}
          message={t('testSuite.cases.noneAbout')}
          actionLabel={narrowed ? t('testSuite.cases.clear') : undefined}
          onAction={narrowed ? clear : undefined}
        />
      )}
      {read.rows.length > 0 && (
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
            {t('testSuite.cases.shown', { shown: figure(read.rows.length), total: figure(read.total) })}
          </p>
          <ul className="flex min-w-0 flex-col divide-y divide-border" aria-busy={read.loading || undefined}>
            {read.rows.map((item) => <CaseRow key={caseKey(item)} item={item} onOpen={onOpen} />)}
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
    </div>
  );
}
