import { useTranslation } from 'react-i18next';

import type { ScorecardAnalytics } from '@/shared/analytics-types';
import { EmptyState } from '@/shared/ui';
import { AnalyticsSectionFrame } from '@/modules/analytics/AnalyticsSectionFrame';
import { useAnalyticsSection } from '@/modules/analytics/hooks/useAnalyticsSection';
import { narrowScorecard } from '@/modules/analytics/sections/scorecard/scorecardFigures';
import { ScorecardTable } from '@/modules/analytics/sections/scorecard/ScorecardTable';

/**
 * THE SOUL SCORECARD: per builder soul, and per soul on each model, how often the first review found no blocking and no
 * high finding, and how many fix passes the chain took. Read from `GET /api/analytics/soul-scorecard?days=N` (the house's
 * `soul-scorecard` verb, which reads the chain files and calls no model). Above the tables, how many chains of the window
 * were counted and why the rest were left out, so the numbers never shrink silently.
 */
export function ScorecardSection({ days }: { days: number }) {
  const { reading, refresh } = useAnalyticsSection<ScorecardAnalytics>('soul-scorecard', days, narrowScorecard);

  return (
    <AnalyticsSectionFrame reading={reading} refresh={refresh} takenAt={(answer) => answer.generated_at}>
      {(answer) => <ScorecardAnswer answer={answer} />}
    </AnalyticsSectionFrame>
  );
}

/** The section as drawn from one answer: the frame's children, spaced by the frame. */
function ScorecardAnswer({ answer }: { answer: ScorecardAnalytics }) {
  const { t } = useTranslation('common');
  const { days, counted, chains_seen: seen, left_out: leftOut } = answer;
  const accounted = t('analytics.scorecard.counted', {
    counted,
    seen,
    days,
    running: leftOut.running,
    noReview: leftOut.no_review,
    noModel: leftOut.no_model,
    unreadable: leftOut.unreadable,
  });

  if (counted === 0) {
    return <EmptyState title={t('analytics.scorecard.empty', { days })} message={accounted} />;
  }

  return (
    <>
      <div className="flex flex-col gap-1 text-xs text-muted-foreground" data-scorecard="accounted">
        <p>{accounted}</p>
        <p>{t('analytics.scorecard.about')}</p>
      </div>
      <ScorecardTable title={t('analytics.scorecard.bySoul')} label={t('analytics.scorecard.bySoulLabel', { days })} rows={answer.souls} withModel={false} />
      <ScorecardTable title={t('analytics.scorecard.byModel')} label={t('analytics.scorecard.byModelLabel', { days })} rows={answer.rows} withModel />
    </>
  );
}
