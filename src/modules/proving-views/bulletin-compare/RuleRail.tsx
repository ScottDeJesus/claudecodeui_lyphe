import { Eye } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { ProvingBadge } from '@/modules/proving-views/ProvingBadge';
import { confidenceBand, percentOf, verdictLook } from '@/modules/proving-views/utils/bulletinCompareModel';
import type { CompareRule } from '@/shared/bulletin-compare-types';
import { Button, Rule } from '@/shared/ui';
import { cn } from '@/shared/utils';

const W = 'cerberus.provingViews.bulletinCompare.';

type RuleRailProps = {
  /** The picked bulletin's rules, in the engine's order. */
  rules: CompareRule[];
  /** The opened rule. */
  openId: string;
  onOpen: (ruleId: string) => void;
};

/**
 * The list keeps its own scroll, so a bulletin of 230 rules never pushes the opened rule off the screen: short while it
 * stands above the detail (a phone), tall once it stands beside it.
 */
const LIST = 'max-h-[264px] overflow-y-auto rounded-md border border-border [@container(min-width:900px)]:max-h-[720px]';

/**
 * A row is the kit's ghost Button made a list row: full width, its words left and wrapping, its two lines stacked, a 2 px
 * mark at its left edge for the opened one. The badges keep their own glyph size inside it.
 */
const ROW = 'flex h-auto w-full flex-col items-start justify-start gap-1.5 rounded-none border-l-2 px-3 py-2.5 text-left font-normal whitespace-normal hover:bg-muted [&_svg]:size-3.5';

/** A rule's confidence: quiet text when high, a neutral badge when mid, the watch tone when low, and its absence in words. */
function Confidence({ confidence }: { confidence: number | null }) {
  const { t } = useTranslation();
  const band = confidenceBand(confidence);
  if (confidence === null || band === 'none') return <span>{t(W + 'rail.noConfidence')}</span>;
  const words = t(W + 'rail.confidence', { percent: percentOf(confidence) });
  if (band === 'high') return <span className="tabular-nums">{words}</span>;
  return <ProvingBadge tone={band === 'low' ? 'warn' : 'neutral'} words={words} />;
}

/**
 * THE RULE RAIL: every extracted rule of the picked bulletin, in the engine's order, the opened one marked. Each row reads:
 * the rule's subject, then its page, its confidence, the page check's verdict when it has one, and "review" when the rule
 * waits on a person. The loud things are the ones to look at: a low confidence, a verdict that is open or not on the page,
 * a review flag. A confirmed rule of high confidence is quiet.
 *
 * Every word from the bulletin is a text node.
 *
 * Used by the proving-views module's `CompareScreen`.
 */
export function RuleRail({ rules, openId, onOpen }: RuleRailProps) {
  const { t } = useTranslation();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-2.5">
      <Rule id={headingId} end={rules.length}>{t(W + 'rail.title')}</Rule>
      <ul className={LIST}>
        {rules.map((rule) => {
          const open = rule.id === openId;
          const look = rule.verdict === null ? null : verdictLook(rule.verdict.verdict);
          return (
            <li key={rule.id} className="border-b border-border last:border-b-0">
              <Button
                type="button"
                variant="ghost"
                aria-current={open ? 'true' : undefined}
                onClick={() => onOpen(rule.id)}
                className={cn(ROW, open ? 'border-l-foreground bg-muted' : 'border-l-transparent')}
              >
                <span className={cn('text-[13.5px] leading-snug [overflow-wrap:anywhere]', rule.subject ? 'text-foreground' : 'text-muted-foreground', open && 'font-medium')}>
                  {rule.subject || t(W + 'rail.noSubject')}
                </span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted-foreground">
                  <span className="tabular-nums">{rule.source_page === null ? t(W + 'rail.noPage') : t(W + 'rail.page', { page: rule.source_page })}</span>
                  <Confidence confidence={rule.confidence} />
                  {look !== null && rule.verdict !== null && (
                    <ProvingBadge tone={look.tone} icon={look.icon} words={look.known === null ? rule.verdict.verdict : t(W + 'verdict.label.' + look.known)} />
                  )}
                  {rule.needs_review && <ProvingBadge tone="warn" icon={Eye} words={t(W + 'rail.review')} />}
                </span>
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
