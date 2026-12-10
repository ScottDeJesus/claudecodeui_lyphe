import type { CodexFilterValues } from '@/modules/proving-views/codex-review/codexReviewShapes';
import { api } from '@/shared/api';
import type { CodexAction, CodexRule, CurateAnswer } from '@/shared/codex-review-types';

/** What the presses did to one answer of the queue: the cards an approve or a reject took out, and the flags a reset brought back. */
export type CodexPressOutcomes = {
  taken: ReadonlySet<string>;
  flags: ReadonlyMap<string, CurateAnswer>;
};

export const NO_PRESS_OUTCOMES: CodexPressOutcomes = { taken: new Set(), flags: new Map() };

/** How a press ended: the engine's answer, or the sentence it was refused with (null when it gave none). */
export type CurateOutcome = { kind: 'answered'; answer: CurateAnswer } | { kind: 'refused'; said: string | null };

/** The answer's rules less the cards a press took out, each reset card carrying the flags its answer brought. */
export function rulesAfterPresses(rules: CodexRule[], outcomes: CodexPressOutcomes): CodexRule[] {
  return rules
    .filter((rule) => !outcomes.taken.has(rule.id))
    .map((rule) => {
      const flags = outcomes.flags.get(rule.id);
      if (flags === undefined) return rule;
      return { ...rule, is_active: flags.is_active, needs_review: flags.needs_review, rejected: flags.rejected };
    });
}

/** One press's answer, folded into what the presses did: an approve or a reject takes the card out, a reset re-flags it. */
export function recordPress(outcomes: CodexPressOutcomes, id: string, action: CodexAction, answer: CurateAnswer): CodexPressOutcomes {
  if (action === 'reset') return { taken: outcomes.taken, flags: new Map(outcomes.flags).set(id, answer) };
  return { taken: new Set(outcomes.taken).add(id), flags: outcomes.flags };
}

/**
 * The rules that pass the three filters, in the engine's order: the rule type and the loss family exactly, the words
 * case-blind over the trigger and implied fields, the reason, the source, the operator's sentence and "satisfied by".
 */
export function filterRules(rules: CodexRule[], filters: CodexFilterValues): CodexRule[] {
  const needle = filters.words.trim().toLowerCase();
  return rules.filter((rule) => (filters.ruleType === '' || rule.rule_type === filters.ruleType)
    && (filters.lossFamily === '' || rule.loss_family === filters.lossFamily)
    && (needle === '' || wordsOf(rule).includes(needle)));
}

/** The queue's own loss families, each once, sorted. */
export function lossFamiliesOf(rules: CodexRule[]): string[] {
  const families = new Set<string>();
  for (const rule of rules) if (rule.loss_family) families.add(rule.loss_family);
  return [...families].sort();
}

/** One curate press through the lane: the engine's answer on 200, else the sentence it was refused with. */
export async function curateRule(id: string, action: CodexAction): Promise<CurateOutcome> {
  try {
    const response = await api.provingViews.codexReview.curate(id, action);
    if (!response.ok) return { kind: 'refused', said: await refusalOf(response) };
    return { kind: 'answered', answer: (await response.json()) as CurateAnswer };
  } catch (failure) {
    return { kind: 'refused', said: failure instanceof Error ? failure.message : null };
  }
}

function wordsOf(rule: CodexRule): string {
  return [
    rule.trigger_category, rule.trigger_selector, rule.trigger_condition, rule.implied_category, rule.implied_selector,
    rule.reason, rule.source, rule.evidence?.said, ...(rule.payload?.satisfied_by ?? []),
  ].filter((word) => typeof word === 'string' && word !== '').join('\n').toLowerCase();
}

/**
 * The sentence a refusal carries: shadow-connector's `detail` (a string, or a validation list whose first `msg` is read),
 * else the lane's own `error`; null when the body says neither or is not JSON.
 */
async function refusalOf(response: Response): Promise<string | null> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return null;
  }
  if (body === null || typeof body !== 'object') return null;
  const { detail, error } = body as { detail?: unknown; error?: unknown };
  if (typeof detail === 'string' && detail !== '') return detail;
  if (Array.isArray(detail)) {
    const first: unknown = detail[0];
    if (first !== null && typeof first === 'object') {
      const { msg } = first as { msg?: unknown };
      if (typeof msg === 'string' && msg !== '') return msg;
    }
  }
  return typeof error === 'string' && error !== '' ? error : null;
}
