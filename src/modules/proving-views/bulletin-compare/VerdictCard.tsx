import { useTranslation } from 'react-i18next';

import { ProvingBadge } from '@/modules/proving-views/ProvingBadge';
import { standingOf, verdictLook } from '@/modules/proving-views/utils/bulletinCompareModel';
import type { CompareVerdict } from '@/shared/bulletin-compare-types';
import { Card } from '@/shared/ui';

const W = 'cerberus.provingViews.bulletinCompare.';

type VerdictCardProps = {
  /** The page check's verdict on the opened rule; null until an applied run has reached it. */
  verdict: CompareVerdict | null;
};

/**
 * THE PAGE CHECK'S VERDICT on the opened rule, beside the page it cites. Read top to bottom: the verdict as a badge with
 * the day it was checked, what that verdict establishes, the page's own words when the check quoted them, the check's
 * reason (its doubt when it had one), and where the rule stands in the carrier's rule list now. A verdict word the view
 * has no name for is shown as it came, with no sentence put in its mouth. A rule no applied run has reached says so.
 *
 * The quote is the bulletin's text and the reason the check's: both are text nodes.
 *
 * Used by the proving-views module's `SourceSide`.
 */
export function VerdictCard({ verdict }: VerdictCardProps) {
  const { t } = useTranslation();
  if (verdict === null) {
    return (
      <Card className="flex flex-col gap-1.5 p-4">
        <p className="text-[13.5px] font-medium text-foreground">{t(W + 'verdict.title')}</p>
        <p className="text-[13px] text-muted-foreground">{t(W + 'verdict.unchecked')}</p>
      </Card>
    );
  }
  const look = verdictLook(verdict.verdict);
  const meaning = look.known === null ? null : t(W + 'verdict.meaning.' + (look.known === 'not_on_page' && verdict.quote ? 'not_on_page_quoted' : look.known));
  const why = verdict.doubt || verdict.reason;
  const standing = standingOf(verdict);
  return (
    <Card className="flex flex-col gap-2 p-4">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <ProvingBadge tone={look.tone} icon={look.icon} words={look.known === null ? verdict.verdict : t(W + 'verdict.label.' + look.known)} />
        <span className="text-[13.5px] font-medium text-foreground">{t(W + 'verdict.title')}</span>
        {verdict.checked_at && (
          <span className="ml-auto text-[12.5px] text-muted-foreground tabular-nums">{t(W + 'verdict.checked', { date: verdict.checked_at.slice(0, 10) })}</span>
        )}
      </div>
      {meaning !== null && <p className="text-[13.5px] text-foreground">{meaning}</p>}
      {verdict.quote && (
        <blockquote className="border-l-2 border-border pl-3 text-[13px] leading-relaxed [overflow-wrap:anywhere] whitespace-pre-line text-foreground">{verdict.quote}</blockquote>
      )}
      {why && <p className="text-[13px] [overflow-wrap:anywhere] text-muted-foreground">{t(W + 'verdict.reason', { reason: why })}</p>}
      {standing !== null && <p className="text-[13px] text-muted-foreground">{t(W + 'verdict.standing.' + standing)}</p>}
    </Card>
  );
}
