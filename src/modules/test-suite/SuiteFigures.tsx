import { useTranslation } from 'react-i18next';

import type { SuiteWordCounts } from '@/shared/test-suite-types';
import { Readout } from '@/shared/ui';

/**
 * THE SUITES NOW, AS FIVE FIGURES: what is wrong first (regressed, broken, can't run), then what holds, then every
 * case, the order the Bugs dashboard gives its suite columns.
 *
 * ONE LARGE FIGURE: the regressed count, the cases that held once and broke again. It is the only figure that wears
 * amber, and only while it is not zero; under it stands how many of those wait on the operator. Every other figure is
 * ink at the smaller weight, so the eye lands once.
 *
 * A NUMBER SAYS COMPARED TO WHAT: the holding count stands against the total, and the total names its suites.
 *
 * On a phone the large figure takes the first row whole and the other four stand two by two under it.
 */

type SuiteFiguresProps = {
  /** Every suite's cases, counted by word. */
  total: SuiteWordCounts;
  /** How many suites the total counts. */
  suites: number;
  /** How many regressed cases wait on the operator, or null when the stats part did not answer. */
  waiting: number | null;
};

/** Rendered by TestSuiteTab, at the head of every view. */
export function SuiteFigures({ total, suites, waiting }: SuiteFiguresProps) {
  const { t } = useTranslation();
  const unknownLabel = t('testSuite.head.unknown');
  return (
    <div className="grid min-w-0 grid-cols-2 gap-x-8 gap-y-4 md:flex md:flex-wrap md:items-start md:gap-x-10" role="group" aria-label={t('testSuite.head.label')} data-suite-figures="">
      <div className="col-span-2 md:col-auto">
        <Readout
          size="lg"
          label={t('testSuite.head.regressed')}
          value={total.regressed}
          tone={total.regressed > 0 ? 'warn' : undefined}
          note={waiting !== null && waiting > 0 ? t('testSuite.head.waiting', { count: waiting }) : undefined}
          unknownLabel={unknownLabel}
        />
      </div>
      <Readout label={t('testSuite.head.broken')} value={total.broken} unknownLabel={unknownLabel} />
      <Readout label={t('testSuite.head.cantRun')} value={total.cant_run} unknownLabel={unknownLabel} />
      <Readout label={t('testSuite.head.holding')} value={total.holding} note={t('testSuite.head.ofCases', { total: total.cases.toLocaleString() })} unknownLabel={unknownLabel} />
      <Readout label={t('testSuite.head.cases')} value={total.cases} note={t('testSuite.head.suites', { count: suites })} unknownLabel={unknownLabel} />
    </div>
  );
}
