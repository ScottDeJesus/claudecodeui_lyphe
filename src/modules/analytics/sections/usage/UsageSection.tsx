import { useTranslation } from 'react-i18next';

import type { UsageAnalytics } from '@/shared/analytics-types';
import { AnalyticsSectionFrame } from '@/modules/analytics/AnalyticsSectionFrame';
import { useAnalyticsSection } from '@/modules/analytics/hooks/useAnalyticsSection';
import { narrowUsage } from '@/modules/analytics/sections/usage/usageFigures';
import { UsageGuards, UsageSkills, UsageStaleList } from '@/modules/analytics/sections/usage/UsageTables';

/**
 * SKILL AND GUARD USAGE: each skill's loads (through the Skill tool and typed as `/name`), each guard's firings by the word
 * it logged, and the stale list of what is installed or registered but unused. Read from `GET /api/analytics/skill-usage?days=N`
 * (the house's `skill-usage` verb, which counts the house's own logs and calls no model). The line on top says from when
 * typed loads are counted, and says plainly when they are not yet counted across the window.
 */
export function UsageSection({ days }: { days: number }) {
  const { reading, refresh } = useAnalyticsSection<UsageAnalytics>('skill-usage', days, narrowUsage);

  return (
    <AnalyticsSectionFrame reading={reading} refresh={refresh} takenAt={(answer) => answer.generated_at}>
      {(answer) => <UsageAnswer answer={answer} />}
    </AnalyticsSectionFrame>
  );
}

/** The section as drawn from one answer: the frame's children, spaced by the frame. */
function UsageAnswer({ answer }: { answer: UsageAnalytics }) {
  const { t } = useTranslation('common');
  const { days, typed_since: typedSince } = answer;
  const typedWords = answer.skills_whole
    ? t('analytics.usage.typedSince', { date: typedSince })
    : typedSince === null
      ? t('analytics.usage.typedNone')
      : t('analytics.usage.typedNotYet', { date: typedSince });

  return (
    <>
      <p className="text-xs text-muted-foreground" data-usage="typed">{typedWords}</p>
      <UsageSkills skills={answer.skills} days={days} />
      <UsageGuards guards={answer.guards} days={days} />
      <UsageStaleList stale={answer.stale} days={days} />
    </>
  );
}
