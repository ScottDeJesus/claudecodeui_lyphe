import { RotateCw } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { CaseSheet } from '@/modules/test-suite/CaseSheet';
import { useTestSuite } from '@/modules/test-suite/hooks/useTestSuite';
import { SuiteFigures } from '@/modules/test-suite/SuiteFigures';
import type { CaseKey } from '@/modules/test-suite/suiteWords';
import { BrokenView } from '@/modules/test-suite/views/BrokenView';
import { CasesView } from '@/modules/test-suite/views/CasesView';
import { ChecksView } from '@/modules/test-suite/views/ChecksView';
import { Banner, Button, SegmentedControl, Shimmer } from '@/shared/ui';
import { formatRelativeTime } from '@/shared/utils';

/**
 * THE TEST SUITE: every regression case of the house on one face. The suites are the house's, not the open
 * project's, so the face reads the same whatever project is open.
 *
 * THE HEAD STANDS OVER EVERY VIEW: what is wrong, counted (regressed, broken, can't run), what holds, and every case;
 * when that reading was taken; and a quiet Refresh. The figures answer "is anything wrong" before a view is chosen.
 *
 * THE TRAY OPENS ON BROKEN, EVERY TIME: the face is opened to see what is wrong, so that is where it lands, and the
 * tray never remembers another view across visits. Cases is every case, narrowed; Checks is the runs.
 *
 * A READING THAT DID NOT ANSWER IS SAID IN THE SCREEN'S PLACE, in the server's own sentence, with the way to ask again
 * beside it. When a later reading fails, the last one stays on screen under that sentence, and its age says how old.
 * While the first reading is out the face says so and draws no figure.
 *
 * A case's sheet opens over whichever view listed it, and that view stays as it was underneath.
 */

type SuiteView = 'broken' | 'cases' | 'checks';

/** The pane's column: one readable measure, with the page's gutters at each width. */
const FRAME = 'mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-6 px-4 py-5 md:px-8 md:py-6';

export function TestSuiteTab() {
  const { t } = useTranslation();
  const { summary, error, loading, turn, refresh } = useTestSuite();
  const [view, setView] = useState<SuiteView>('broken');
  const [openKey, setOpenKey] = useState<CaseKey | null>(null);

  const askAgain = (
    <Button
      variant="outline"
      size="sm"
      className="finger:h-11"
      onClick={refresh}
    >
      {t('testSuite.head.retry')}
    </Button>
  );

  if (summary === null) {
    return (
      <div className="h-full overflow-y-auto" data-test-suite={error !== null ? 'unread' : 'reading'}>
        <div className={FRAME}>
          {error !== null ? (
            <Banner tone="warn" action={askAgain}>{t('testSuite.head.failed', { error })}</Banner>
          ) : (
            <Shimmer as="p" className="text-sm">{t('testSuite.head.reading')}</Shimmer>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto" data-test-suite="read" aria-busy={loading || undefined}>
      <div className={FRAME}>
        {error !== null && <Banner tone="warn" action={askAgain}>{t('testSuite.head.failedStale', { error })}</Banner>}
        <header className="flex min-w-0 flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <SuiteFigures total={summary.total} suites={summary.suites.length} waiting={summary.stats.ok ? summary.stats.value.regressions.theirs.length : null} />
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-xs text-muted-foreground tabular-nums">{t('testSuite.head.read', { when: formatRelativeTime(new Date(summary.at).toISOString()) })}</p>
            <Button
              variant="ghost"
              size="sm"
              className="finger:h-11"
              busy={loading}
              onClick={refresh}
            >
              <RotateCw aria-hidden="true" />
              {t('testSuite.head.refresh')}
            </Button>
          </div>
        </header>
        <SegmentedControl
          label={t('testSuite.views.label')}
          options={[
            { value: 'broken', label: t('testSuite.views.broken') },
            { value: 'cases', label: t('testSuite.views.cases') },
            { value: 'checks', label: t('testSuite.views.checks') },
          ]}
          value={view}
          onChange={setView}
        />
        {view === 'broken' && <BrokenView summary={summary} turn={turn} onOpen={setOpenKey} />}
        {view === 'cases' && <CasesView summary={summary} turn={turn} onOpen={setOpenKey} />}
        {view === 'checks' && <ChecksView summary={summary} turn={turn} onOpen={setOpenKey} />}
      </div>
      <CaseSheet openKey={openKey} turn={turn} onClose={() => setOpenKey(null)} />
    </div>
  );
}
