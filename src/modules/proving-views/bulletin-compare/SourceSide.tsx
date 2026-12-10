import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { BulletinPdf, type ComparePdf } from '@/modules/proving-views/bulletin-compare/BulletinPdf';
import { VerdictCard } from '@/modules/proving-views/bulletin-compare/VerdictCard';
import { sourcePageOf } from '@/modules/proving-views/utils/bulletinCompareModel';
import type { CompareRule } from '@/shared/bulletin-compare-types';
import { Rule } from '@/shared/ui';

const W = 'cerberus.provingViews.bulletinCompare.';

type SourceSideProps = {
  rule: CompareRule;
  pdf: ComparePdf;
  onRetryPdf: () => void;
};

/** A caption over a block of the bulletin's words. */
const CAPTION = 'text-[12px] font-medium text-muted-foreground';

/**
 * THE SOURCE SIDE of the opened rule: what the bulletin says. Read top to bottom: the rule's words as they were lifted,
 * the passage around them in the bulletin's text (or a sentence saying they could not be found in it), the page check's
 * verdict, and the original bulletin at the rule's page.
 *
 * Every word from the bulletin is a text node. The passage flows as one paragraph: the line breaks of the PDF's text fall
 * mid-sentence and would leave a ragged line at every width.
 *
 * Used by the proving-views module's `CompareScreen`, on the left of the entry.
 */
export function SourceSide({ rule, pdf, onRetryPdf }: SourceSideProps) {
  const { t } = useTranslation();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-4">
      <Rule id={headingId}>{t(W + 'source.title')}</Rule>
      <div className="flex flex-col gap-1.5">
        <p className={CAPTION}>{t(W + 'source.ruleWords')}</p>
        <blockquote className="border-l-2 border-foreground pl-3 text-[14px] leading-relaxed [overflow-wrap:anywhere] whitespace-pre-line text-foreground">
          {rule.raw_rule_text || t(W + 'source.noRuleText')}
        </blockquote>
      </div>
      <div className="flex flex-col gap-1.5">
        <p className={CAPTION}>{t(W + 'source.passage')}</p>
        {rule.source_context.matched ? (
          <p className="text-[13px] leading-relaxed [overflow-wrap:anywhere] text-muted-foreground">{rule.source_context.window}</p>
        ) : (
          <p className="text-[13px] text-muted-foreground">{t(W + 'source.noMatch')}</p>
        )}
      </div>
      <VerdictCard verdict={rule.verdict} />
      <BulletinPdf ruleId={rule.id} page={sourcePageOf(rule)} pdf={pdf} onRetry={onRetryPdf} />
    </section>
  );
}
