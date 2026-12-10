import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { CodexAction, CodexRule } from '@/shared/codex-review-types';
import { Button, Card, CardContent, CardFooter, Chip } from '@/shared/ui';

type CodexRuleCardProps = {
  rule: CodexRule;
  /** Which of this card's three presses is out, or null. While one is out all three refuse a press. */
  held: CodexAction | null;
  onCurate: (id: string, action: CodexAction) => void;
};

/**
 * The three presses in the order they stand: the main one filled, the refusal outlined, the way back quiet. On a phone
 * the main one takes the room the other two leave, so the row keeps its width while a press is out.
 */
const PRESSES = [
  { action: 'approve', variant: 'default', className: 'max-md:h-11 max-md:flex-1 md:w-full', word: 'cerberus.provingViews.codexReview.card.approve', out: 'cerberus.provingViews.codexReview.card.approveOut' },
  { action: 'reject', variant: 'outline', className: 'max-md:h-11 md:w-full', word: 'cerberus.provingViews.codexReview.card.reject', out: 'cerberus.provingViews.codexReview.card.rejectOut' },
  { action: 'reset', variant: 'ghost', className: 'max-md:h-11 md:w-full', word: 'cerberus.provingViews.codexReview.card.reset', out: 'cerberus.provingViews.codexReview.card.resetOut' },
] as const;

/** A selector with its category in front, as the engine names a line: WTR/DRY. */
function selectorOf(category: string | null, selector: string) {
  return (category ? category + '/' : '') + selector;
}

/**
 * ONE RULE IN REVIEW, read top to bottom as the standalone page's card: what sets the rule off and the line it implies
 * with its unit (the card's heading, in the engine's own selectors; a rule that implies no line is headed by its trigger alone); where the rule is from, its type and its loss family;
 * the figures behind it as pills (support, confidence to two decimals, lift, where the quantity comes from and the fixed
 * quantity, the scope); the operator's own sentence, quoted, with its date; the selectors that satisfy a job-level rule;
 * the reason; the first three example estimates, each id cut to eight characters, and how many more there are. A part the
 * rule does not carry is left out.
 *
 * The three presses stand under the rule on a phone and in a column at its right at a desk, so they are in the same place
 * on every card. While one is out it alone is busy and says so in its own words, and the other two refuse a press.
 *
 * Used by `CodexReviewScreen`.
 */
export function CodexRuleCard({ rule, held, onCurate }: CodexRuleCardProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const trigger = rule.trigger_selector ? selectorOf(rule.trigger_category, rule.trigger_selector) : rule.trigger_condition || '—';
  const implied = rule.implied_selector ? selectorOf(rule.implied_category, rule.implied_selector) : null;
  const said = rule.evidence?.said ?? '';
  const saidOn = rule.evidence?.said_on ?? '';
  const lift = rule.evidence?.lift ?? null;
  const satisfiedBy = rule.payload?.satisfied_by ?? [];
  const moreExamples = rule.n_examples - 3;
  const fixedQuantity = rule.quantity_source === 'fixed' && rule.min_quantity !== null
    ? String(rule.min_quantity) + (rule.implied_unit ? ' ' + rule.implied_unit : '')
    : null;

  const pills: { key: string; label: string; value: string | null }[] = [];
  if (rule.job_support !== null) pills.push({ key: 'support', label: t('cerberus.provingViews.codexReview.card.support'), value: String(rule.job_support) });
  if (rule.confidence !== null) pills.push({ key: 'confidence', label: t('cerberus.provingViews.codexReview.card.confidence'), value: rule.confidence.toFixed(2) });
  if (lift !== null) pills.push({ key: 'lift', label: t('cerberus.provingViews.codexReview.card.lift'), value: String(lift) });
  if (rule.quantity_source) pills.push({ key: 'quantity', label: t('cerberus.provingViews.codexReview.card.quantity') + ' ' + rule.quantity_source, value: fixedQuantity });
  if (rule.scope_level) pills.push({ key: 'scope', label: rule.scope_level, value: null });

  return (
    <Card role="group" aria-labelledby={titleId} className="md:flex md:items-stretch">
      <CardContent className="flex min-w-0 flex-1 flex-col gap-2.5 p-4">
        <h3 id={titleId} className="m-0 font-mono text-[13.5px] leading-snug font-semibold [overflow-wrap:anywhere] text-foreground">
          {trigger}
          {implied !== null && (
            <>
              <span aria-hidden="true" className="mx-1.5 font-normal text-muted-foreground">→</span>
              <span className="sr-only"> {t('cerberus.provingViews.codexReview.card.implies')} </span>
              {implied}
              {rule.implied_unit && <span className="ml-1.5 font-sans font-normal text-muted-foreground">({rule.implied_unit})</span>}
            </>
          )}
        </h3>
        <p className="m-0 text-xs [overflow-wrap:anywhere] text-muted-foreground">
          <span className="font-medium text-foreground">{rule.source || '—'}</span>
          {' · '}
          {rule.rule_type}
          {' · '}
          {rule.loss_family || '—'}
        </p>
        {pills.length > 0 && (
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {pills.map((pill) => (
              <li key={pill.key}>
                <Chip size="sm">
                  {pill.label}
                  {pill.value !== null && <b className="font-semibold text-foreground tabular-nums">{pill.value}</b>}
                </Chip>
              </li>
            ))}
          </ul>
        )}
        {said && (
          <blockquote className="m-0 max-w-[80ch] border-l-2 border-border pl-3 text-[13.5px] leading-relaxed text-foreground">
            <p className="m-0 [overflow-wrap:anywhere]">“{said}”</p>
            {saidOn && <footer className="mt-0.5 text-xs text-muted-foreground">{t('cerberus.provingViews.codexReview.card.saidBy', { when: saidOn })}</footer>}
          </blockquote>
        )}
        {satisfiedBy.length > 0 && (
          <p className="m-0 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {t('cerberus.provingViews.codexReview.card.satisfiedBy')}
            {satisfiedBy.map((selector) => (
              <code key={selector} className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs [overflow-wrap:anywhere] text-foreground">{selector}</code>
            ))}
          </p>
        )}
        {rule.reason && (
          <p className="m-0 max-w-[80ch] text-[13.5px] leading-relaxed [overflow-wrap:anywhere] text-muted-foreground">{rule.reason}</p>
        )}
        {rule.example_estimate_ids.length > 0 && (
          <p className="m-0 text-xs text-muted-foreground">
            {t('cerberus.provingViews.codexReview.card.examples')}{' '}
            <span className="font-mono">{rule.example_estimate_ids.slice(0, 3).map((id) => String(id).slice(0, 8)).join(', ')}</span>
            {moreExamples > 0 && ' +' + moreExamples}
          </p>
        )}
      </CardContent>
      <CardFooter className="flex flex-wrap items-center gap-2 border-t border-border p-4 pt-3 md:w-51 md:flex-none md:flex-col md:flex-nowrap md:items-stretch md:justify-start md:border-t-0 md:border-l md:pt-4">
        {PRESSES.map(({ action, variant, className, word, out }) => (
          <Button key={action} type="button" variant={variant} size="sm" className={className} busy={held === action} aria-disabled={held !== null && held !== action ? true : undefined} onClick={() => onCurate(rule.id, action)}>
            {t(held === action ? out : word)}
          </Button>
        ))}
      </CardFooter>
    </Card>
  );
}
