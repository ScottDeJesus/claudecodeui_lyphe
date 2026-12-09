import { useTranslation } from 'react-i18next';

import type { PromptCacheAnalytics, PromptCacheRow, PromptCacheSoulRow } from '@/shared/prompt-cache-types';
import type { DataTableColumn } from '@/shared/types';
import { EmptyState } from '@/shared/ui';
import { AnalyticsSectionFrame } from '@/modules/analytics/AnalyticsSectionFrame';
import { useAnalyticsSection } from '@/modules/analytics/hooks/useAnalyticsSection';
import { narrowPromptCache, shareWords, tokenWords } from '@/modules/analytics/sections/prompt-cache/promptCacheFigures';
import { PromptCacheTable } from '@/modules/analytics/sections/prompt-cache/PromptCacheTable';

/**
 * THE PROMPT CACHE: how much of each soul launch's input was read from the prompt cache, per soul and per soul in one
 * role on one model, fresh launches apart from resumed ones (a resume re-reads its session). Read from
 * `GET /api/analytics/prompt-cache?days=N` (the house's `prompt-cache` verb, which reads the launch records and calls no
 * model). The rows come most missed input first, so where the cache is being missed leads. Above the tables, the window's
 * overall line, and how many launches were counted and why the rest were left out.
 */
export function PromptCacheSection({ days }: { days: number }) {
  const { reading, refresh } = useAnalyticsSection<PromptCacheAnalytics>('prompt-cache', days, narrowPromptCache);

  return (
    <AnalyticsSectionFrame reading={reading} refresh={refresh} takenAt={(answer) => answer.generated_at}>
      {(answer) => <PromptCacheAnswer answer={answer} />}
    </AnalyticsSectionFrame>
  );
}

/** The section as drawn from one answer: the frame's children, spaced by the frame. */
function PromptCacheAnswer({ answer }: { answer: PromptCacheAnalytics }) {
  const { t } = useTranslation('common');
  const unknown = t('analytics.promptCache.unknown');
  const { days, counted, launches_seen: seen, left_out: leftOut, overall, fresh, resumed } = answer;
  const accounted = t('analytics.promptCache.counted', {
    counted: counted.toLocaleString(),
    seen: seen.toLocaleString(),
    days,
    notEnded: leftOut.not_ended.toLocaleString(),
    noTokens: leftOut.no_tokens.toLocaleString(),
    inconsistent: leftOut.inconsistent.toLocaleString(),
    unreadable: leftOut.unreadable.toLocaleString(),
  });

  if (counted === 0) {
    return <EmptyState title={t('analytics.promptCache.empty', { days })} message={accounted} />;
  }

  const soulColumn: DataTableColumn<PromptCacheSoulRow> = { key: 'soul', label: t('analytics.promptCache.columns.soul'), render: (row) => <span className="font-medium">{row.soul}</span> };
  const launchColumns: DataTableColumn<PromptCacheRow>[] = [
    { key: 'soul', label: t('analytics.promptCache.columns.soul'), render: (row) => <span className="font-medium">{row.soul}</span> },
    { key: 'role', label: t('analytics.promptCache.columns.role'), render: (row) => row.role },
    { key: 'model', label: t('analytics.promptCache.columns.model'), render: (row) => <span className="font-mono text-xs">{row.model}</span> },
    { key: 'start', label: t('analytics.promptCache.columns.start'), render: (row) => (row.resumed ? t('analytics.promptCache.resumed') : t('analytics.promptCache.fresh')) },
  ];

  return (
    <>
      <div className="flex flex-col gap-1 text-xs text-muted-foreground" data-prompt-cache="accounted">
        <p className="text-sm text-foreground">
          {t('analytics.promptCache.overall', {
            launches: overall.launches.toLocaleString(),
            tokens: tokenWords(overall.tokens_in),
            read: shareWords(overall.read_share, unknown),
            written: shareWords(overall.written_share, unknown),
            uncached: tokenWords(overall.tokens_uncached),
          })}
        </p>
        <p>
          {t('analytics.promptCache.byStart', {
            fresh: fresh.launches.toLocaleString(),
            freshRead: shareWords(fresh.read_share, unknown),
            resumed: resumed.launches.toLocaleString(),
            resumedRead: shareWords(resumed.read_share, unknown),
          })}
        </p>
        <p>{accounted}</p>
        <p>{t('analytics.promptCache.about')}</p>
      </div>
      <PromptCacheTable title={t('analytics.promptCache.bySoul')} label={t('analytics.promptCache.bySoulLabel', { days })} rows={answer.souls} leading={[soulColumn]} rowKey={(row) => row.soul} />
      <PromptCacheTable
        title={t('analytics.promptCache.byLaunch')}
        label={t('analytics.promptCache.byLaunchLabel', { days })}
        rows={answer.rows}
        leading={launchColumns}
        rowKey={(row) => [row.soul, row.role, row.model, row.resumed ? 'resumed' : 'fresh'].join('/')}
      />
    </>
  );
}
