import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { LeanContextAnalytics } from '@/shared/lean-analytics-types';
import { EmptyState, Rule } from '@/shared/ui';
import { AnalyticsSectionFrame } from '@/modules/analytics/AnalyticsSectionFrame';
import { useAnalyticsSection } from '@/modules/analytics/hooks/useAnalyticsSection';
import { LeanCostCharts } from '@/modules/analytics/sections/lean-context/LeanCostCharts';
import { LeanFreedPart } from '@/modules/analytics/sections/lean-context/LeanFreedPart';

const SERVICE_STATES = ['up', 'down'];

/** A JSON object: not null, not an array. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The answer as the route carried it, checked key by key at the top; anything else is no answer. It never throws. */
function narrowLeanContext(data: unknown): LeanContextAnalytics | null {
  if (!isRecord(data)) return null;
  if (!['days', 'generated_at', 'since', 'ordinary_chats', 'unread'].every((key) => typeof data[key] === 'number')) return null;
  if (!SERVICE_STATES.includes(String(data.service)) || !Array.isArray(data.models) || !Array.isArray(data.chats)) return null;
  if (!(data.totals === null || isRecord(data.totals))) return null;
  // The rows are carried as the server's reader built them: it narrowed every figure the screen draws.
  return data as LeanContextAnalytics;
}

/**
 * LEAN CONTEXT: what a turn of a Lean chat costs against a turn of an ordinary chat on the same model, cost first, from
 * `GET /api/analytics/lean-context?days=N` (the chats' own transcripts, read by the house's `lean-turns` verb; no model is called),
 * drawn as paired bars in the Code Mode section's language. Then what Lean set aside, per chat and in total, as one bar a chat cut
 * at the share fetched back; when the service does not answer, one line says so and the cost comparison stands. Used by the
 * analytics module's section registry (`registry.ts`), loaded lazily.
 */
export function LeanContextSection({ days }: { days: number }) {
  const { reading, refresh } = useAnalyticsSection<LeanContextAnalytics>('lean-context', days, narrowLeanContext);

  return (
    <AnalyticsSectionFrame reading={reading} refresh={refresh} takenAt={(answer) => answer.generated_at}>
      {(answer) => <LeanContextAnswer answer={answer} />}
    </AnalyticsSectionFrame>
  );
}

/** The section as drawn from one answer: the frame's children, spaced by the frame. */
function LeanContextAnswer({ answer }: { answer: LeanContextAnalytics }) {
  const { t } = useTranslation('common');
  const headingId = useId();
  const { days } = answer;

  return (
    <>
      <section className="flex min-w-0 flex-col gap-4" aria-labelledby={headingId} data-lean-part="cost">
        <Rule id={headingId}>{t('analytics.leanContext.costTitle')}</Rule>
        {answer.models.length === 0 ? <EmptyState title={t('analytics.leanContext.noChats', { days })} /> : <LeanCostCharts models={answer.models} />}
        <div className="flex flex-col gap-1 text-xs text-muted-foreground">
          {answer.models.length > 0 && <p>{t('analytics.leanContext.costAbout', { days, ordinary: answer.ordinary_chats })}</p>}
          {answer.unread > 0 && <p>{t('analytics.leanContext.unread', { count: answer.unread })}</p>}
        </div>
      </section>
      {answer.service === 'down' && (
        <p className="text-sm text-foreground" role="status" data-lean-service="down">
          {t('analytics.leanContext.down')}
        </p>
      )}
      <LeanFreedPart answer={answer} />
    </>
  );
}
