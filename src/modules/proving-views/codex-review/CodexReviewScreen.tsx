import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { CodexFilterBar } from '@/modules/proving-views/codex-review/CodexFilterBar';
import { CODEX_CARDS_PER_STEP, type CodexFilterValues } from '@/modules/proving-views/codex-review/codexReviewShapes';
import { CodexRuleCard } from '@/modules/proving-views/codex-review/CodexRuleCard';
import { ProvingTrouble } from '@/modules/proving-views/ProvingTrouble';
import { RefreshButton } from '@/modules/proving-views/RefreshButton';
import type { CodexAction, CodexRule } from '@/shared/codex-review-types';
import type { AffectedAreasTrouble } from '@/shared/types';
import { Button, EmptyState, Spinner } from '@/shared/ui';

type CodexReviewScreenProps = {
  /** The rules that pass the three filters, in the engine's order; null while no read has brought an answer. */
  shown: CodexRule[] | null;
  /** How many rules are in review: the engine's `count` less the cards a press took out; null while it is not known. */
  inReview: number | null;
  /** How many of `shown` are drawn as cards: 50 at first, 50 more a press. */
  drawn: number;
  /** Why the read brought no answer, or null. */
  trouble: AffectedAreasTrouble | null;
  /** A Refresh is out while a list stands. */
  refreshing: boolean;
  filters: CodexFilterValues;
  lossFamilies: string[];
  /** The presses that are out, by rule id: each such card's three presses are held. */
  held: ReadonlyMap<string, CodexAction>;
  onWords: (next: string) => void;
  onRuleType: (next: string) => void;
  onLossFamily: (next: string) => void;
  onClearFilters: () => void;
  onShowMore: () => void;
  onRefresh: () => void;
  onCurate: (id: string, action: CodexAction) => void;
};

/**
 * CODEX REVIEW: the estimating codex's rules that stay closed until the operator approves them.
 *
 * Read top to bottom: the answer as the headline, "N shown · M in review" (N after the filters, M what is left in the
 * queue), with one line under it saying what an approval does, since an approved rule re-prices bills at once, and the
 * face's Refresh at the right, held while a read is out; the three filters; then the rules as cards, 50 at a time, "Show 50 more" under them beside how many of the
 * shown are on screen.
 *
 * States: the first read out (the headline is the view's name, the filters keep their place and take no input, the kit's
 * loop says what is being read); the lane's fault (the face's warn banner with Try again, above whatever list still
 * stands, and no filters when none does: a failed read is never drawn as an empty list); a queue with nothing in review
 * (said as good news); filters that leave no rule (said with how many are in review, and Clear filters right there); a
 * press out (its card's three presses held); and the cards.
 *
 * The gutter, the air above and below and the width cap are this root's own, the same as the face's other two views: the
 * face keeps none.
 *
 * Used by `CodexReviewView`, the view's root, which holds the read and the presses.
 */
export function CodexReviewScreen({
  shown, inReview, drawn, trouble, refreshing, filters, lossFamilies, held,
  onWords, onRuleType, onLossFamily, onClearFilters, onShowMore, onRefresh, onCurate,
}: CodexReviewScreenProps) {
  const { t } = useTranslation();
  const headId = useId();
  const reading = shown === null && trouble === null;
  const cards = shown === null ? [] : shown.slice(0, drawn);
  const left = shown === null ? 0 : shown.length - cards.length;

  let body = null;
  if (reading) {
    body = (
      <div className="flex justify-center py-12">
        <Spinner label={t('cerberus.provingViews.codexReview.reading')} />
      </div>
    );
  } else if (shown !== null && shown.length === 0) {
    body = (inReview ?? 0) === 0 ? (
      <EmptyState
        title={t('cerberus.provingViews.codexReview.empty.title')}
        message={t('cerberus.provingViews.codexReview.empty.message')}
      />
    ) : (
      <EmptyState
        title={t('cerberus.provingViews.codexReview.noMatch.title')}
        message={t('cerberus.provingViews.codexReview.noMatch.message', { count: inReview ?? 0 })}
        actionLabel={t('cerberus.provingViews.codexReview.filters.clear')}
        onAction={onClearFilters}
      />
    );
  } else if (shown !== null) {
    body = (
      <>
        <ul aria-labelledby={headId} aria-busy={refreshing || undefined} className="m-0 flex list-none flex-col gap-3 p-0">
          {cards.map((rule) => (
            <li key={rule.id}>
              <CodexRuleCard rule={rule} held={held.get(rule.id) ?? null} onCurate={onCurate} />
            </li>
          ))}
        </ul>
        {left > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button type="button" variant="outline" className="max-md:h-11" onClick={onShowMore}>
              {t('cerberus.provingViews.codexReview.more', { n: Math.min(CODEX_CARDS_PER_STEP, left) })}
            </Button>
            <span className="text-xs text-muted-foreground tabular-nums">
              {t('cerberus.provingViews.codexReview.drawn', { drawn: cards.length, shown: shown.length })}
            </span>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="flex max-w-295 min-w-0 flex-col gap-4 px-[clamp(16px,4cqi,32px)] pt-5 pb-7">
      <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-3 md:gap-x-8">
        <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1">
          <h2 id={headId} aria-live="polite" className="m-0 text-[20px] leading-tight font-bold tracking-[-0.01em] [text-wrap:balance] text-foreground tabular-nums max-md:text-[18px]">
            {shown !== null && inReview !== null
              ? t('cerberus.provingViews.codexReview.head', { shown: shown.length, inReview })
              : t('cerberus.provingViews.codexReview.title')}
          </h2>
          <p className="m-0 text-[13.5px] text-muted-foreground">{t('cerberus.provingViews.codexReview.lede')}</p>
        </div>
        <RefreshButton busy={refreshing || reading} onRefresh={onRefresh} />
      </header>
      {(shown !== null || trouble === null) && (
        <CodexFilterBar
          values={filters}
          lossFamilies={lossFamilies}
          disabled={shown === null}
          onWords={onWords}
          onRuleType={onRuleType}
          onLossFamily={onLossFamily}
        />
      )}
      {trouble !== null && <ProvingTrouble trouble={trouble} subject="codexQueue" onRetry={onRefresh} />}
      {body}
    </div>
  );
}
