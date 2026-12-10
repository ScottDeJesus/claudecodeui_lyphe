import { useTranslation } from 'react-i18next';

import type { ComparePdf } from '@/modules/proving-views/bulletin-compare/BulletinPdf';
import { EntrySide } from '@/modules/proving-views/bulletin-compare/EntrySide';
import { RuleRail } from '@/modules/proving-views/bulletin-compare/RuleRail';
import { SourceSide } from '@/modules/proving-views/bulletin-compare/SourceSide';
import { ProvingTrouble } from '@/modules/proving-views/ProvingTrouble';
import { RefreshButton } from '@/modules/proving-views/RefreshButton';
import { carrierOptionLabel, needsReviewCount, ruleTotal } from '@/modules/proving-views/utils/bulletinCompareModel';
import type { CompareCarrier, CompareRule } from '@/shared/bulletin-compare-types';
import type { AffectedAreasTrouble } from '@/shared/types';
import { EmptyState, Select, Spinner } from '@/shared/ui';
import { cn } from '@/shared/utils';

const W = 'cerberus.provingViews.bulletinCompare.';

/** What the view holds, as the screen draws it. */
export type CompareHeld = {
  /** Every carrier's current bulletin; null while the first read is out and when it failed. */
  carriers: CompareCarrier[] | null;
  carriersTrouble: AffectedAreasTrouble | null;
  /** The picked bulletin; null until one is picked. */
  bulletinId: string | null;
  /** The picked bulletin's rules, in the engine's order; null while their read is out and when it failed. */
  rules: CompareRule[] | null;
  rulesTrouble: AffectedAreasTrouble | null;
  /** The opened rule; null opens the first. */
  openRuleId: string | null;
  pdf: ComparePdf;
  /** A read of the carriers or of the picked bulletin's rules is out: Refresh holds, and its glyph turns, until it lands. */
  reading: boolean;
};

export type CompareScreenProps = CompareHeld & {
  onPick: (bulletinId: string) => void;
  onOpenRule: (ruleId: string) => void;
  /** Reads the carriers again, and the picked bulletin's rules with them. */
  onRefresh: () => void;
  onRetryRules: () => void;
  onRetryPdf: () => void;
};

/** The rail beside the opened rule once the panel holds both; under that, the rail stands above it. */
const BODY = 'grid items-start gap-5 [@container(min-width:900px)]:grid-cols-[minmax(0,300px)_minmax(0,1fr)]';
/**
 * The source beside the entry once the panel holds both: the entry a fixed column, the source every pixel left, because
 * the bulletin's page is what must be read at size. The view carries no width cap for the same reason.
 */
const DETAIL = 'grid min-w-0 items-start gap-5 [@container(min-width:1100px)]:grid-cols-[minmax(0,1fr)_minmax(0,320px)]';

/** A read that is out: the waiting ring with what is being read. */
function Waiting({ label }: { label: string }) {
  return (
    <div className="flex justify-center py-10">
      <Spinner label={label} />
    </div>
  );
}

/**
 * BULLETIN COMPARE: each rule the machine extracted from a carrier's SERVPRO bulletin, beside the page it came from. The
 * operator picks a carrier and reads, rule by rule, whether the entry on the right says what the bulletin on the left
 * says. Read-only: nothing here changes a rule.
 *
 * Read top to bottom: the view's name with what is on file ("5 carrier bulletins · 431 extracted rules", then how many of
 * the picked bulletin's rules need review), the carrier picker and Refresh; then the rule rail, and beside it the opened
 * rule: its source (`SourceSide`) and its entry (`EntrySide`). Wide, the three stand in a row; narrower, the rail
 * stands above the rule, then the source above the entry.
 *
 * States: the carriers loading, their read failed (the banner alone), no carrier with a bulletin, no carrier picked, the
 * rules loading (a long bulletin takes seconds: the waiting ring stands where the rail will), their read failed, a bulletin with no rule, and
 * the compare. A failed read is its banner, never an empty list: alone when nothing is held, above what stands when a
 * re-read failed over a value still on screen. While a read is out, Refresh holds and its glyph turns.
 *
 * Used by the proving-views module's `BulletinCompareView`, the view's root, which holds the reads and the presses.
 */
export function CompareScreen({
  carriers, carriersTrouble, bulletinId, rules, rulesTrouble, openRuleId, pdf, reading, onPick, onOpenRule, onRefresh, onRetryRules, onRetryPdf,
}: CompareScreenProps) {
  const { t } = useTranslation();
  const open = rules === null || rules.length === 0 ? null : rules.find((rule) => rule.id === openRuleId) ?? rules[0];
  // How many of the rules on screen need review; null until a picked bulletin's rules are loaded.
  const review = bulletinId !== null && rules !== null && rules.length > 0 ? needsReviewCount(rules) : null;

  // A read that failed with nothing held is its banner alone. One that failed over a value still on screen (a quiet
  // re-read) is its banner above what stands: a failed Refresh never takes the opened rule, or the rail's place, away.
  // A Refresh that failed both reads says so once: the carriers' banner, whose Try again reads both.
  let body;
  if (carriers === null) body = carriersTrouble === null ? <Waiting label={t(W + 'loadingCarriers')} /> : null;
  else if (carriers.length === 0) body = <EmptyState title={t(W + 'noCarriers.title')} message={t(W + 'noCarriers.message')} />;
  else if (bulletinId === null) body = <EmptyState title={t(W + 'pick.title')} message={t(W + 'pick.message')} />;
  else if (rules === null) body = rulesTrouble === null ? <Waiting label={t(W + 'loadingRules')} /> : null;
  else if (open === null) body = <EmptyState title={t(W + 'noRules')} />;
  else {
    body = (
      <div className={BODY}>
        <RuleRail rules={rules} openId={open.id} onOpen={onOpenRule} />
        <div className={DETAIL}>
          <SourceSide rule={open} pdf={pdf} onRetryPdf={onRetryPdf} />
          <EntrySide rule={open} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
        <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1">
          <h2 className="text-[20px] leading-tight font-bold tracking-[-0.01em] text-foreground">{t(W + 'title')}</h2>
          {carriers !== null && (
            <p className="text-[13.5px] text-muted-foreground">
              {t(W + 'head.bulletins', { count: carriers.length })}{' · '}{t(W + 'head.rules', { count: ruleTotal(carriers) })}
              {review !== null && (
                <>
                  {' · '}
                  <span className={cn(review > 0 && 'font-medium text-foreground')}>{t(W + 'head.review', { count: review })}</span>
                </>
              )}
            </p>
          )}
        </div>
        <div className="flex max-w-full min-w-0 flex-[0_1_420px] items-center gap-2">
          <div className="min-w-0 flex-1">
            <Select
              ariaLabel={t(W + 'carrier.label')}
              placeholder={t(W + 'carrier.placeholder')}
              options={(carriers ?? []).map((carrier) => ({ value: carrier.bulletin_id, label: carrierOptionLabel(carrier) }))}
              value={bulletinId ?? ''}
              onChange={onPick}
              disabled={carriers === null || carriers.length === 0}
            />
          </div>
          <RefreshButton onRefresh={onRefresh} busy={reading} />
        </div>
      </header>
      {carriersTrouble !== null && <ProvingTrouble trouble={carriersTrouble} subject="carriers" onRetry={onRefresh} />}
      {carriersTrouble === null && carriers !== null && bulletinId !== null && rulesTrouble !== null && <ProvingTrouble trouble={rulesTrouble} subject="rules" onRetry={onRetryRules} />}
      {body}
    </div>
  );
}
