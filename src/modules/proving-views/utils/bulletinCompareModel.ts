import { Check, Copy, FileX, HelpCircle, Pencil, Tag, type LucideIcon } from 'lucide-react';

import type { CompareCarrier, CompareRule, CompareVerdict } from '@/shared/bulletin-compare-types';
import type { Tone } from '@/shared/types';

/** A confidence's band: none when the engine gave none, high at or above 0.9, mid at or above 0.7, else low. */
export type ConfidenceBand = 'none' | 'high' | 'mid' | 'low';

export function confidenceBand(confidence: number | null): ConfidenceBand {
  if (confidence === null) return 'none';
  if (confidence >= 0.9) return 'high';
  if (confidence >= 0.7) return 'mid';
  return 'low';
}

/** A share as a rounded percent: 0.955 is 96. */
export function percentOf(share: number): number {
  return Math.round(share * 100);
}

/** The verdicts the page check gives today. A word outside them is shown as it came. */
export type KnownVerdict = 'confirmed' | 'corrected' | 'duplicate' | 'not_on_page' | 'unsettled';

/**
 * How each verdict is drawn. Calm for what needs no eye (confirmed, duplicate), the watch tone for the two the operator
 * came to look at: words the page does not say as a duty, and a question the page leaves open.
 */
const VERDICT_LOOK: Record<KnownVerdict, { tone: Tone; icon: LucideIcon }> = {
  confirmed: { tone: 'positive', icon: Check },
  corrected: { tone: 'info', icon: Pencil },
  duplicate: { tone: 'neutral', icon: Copy },
  not_on_page: { tone: 'warn', icon: FileX },
  unsettled: { tone: 'warn', icon: HelpCircle },
};

/** A verdict word's look; `known` is null for a word the view has no name for, which is drawn raw and neutral. */
export function verdictLook(word: string): { known: KnownVerdict | null; tone: Tone; icon: LucideIcon } {
  if (Object.prototype.hasOwnProperty.call(VERDICT_LOOK, word)) {
    const known = word as KnownVerdict;
    return { known, ...VERDICT_LOOK[known] };
  }
  return { known: null, tone: 'neutral', icon: Tag };
}

/** Where a verdict left its rule in the carrier's rule list, from the list row's state now, never from the verdict word alone. */
export type VerdictStanding = 'strict' | 'settled' | 'stopped' | 'none';

export function standingOf(verdict: CompareVerdict): VerdictStanding | null {
  if (verdict.list_rule_live) return verdict.verdict === 'unsettled' ? 'strict' : 'settled';
  if (verdict.list_rule_id) return 'stopped';
  return verdict.verdict === 'unsettled' ? 'none' : null;
}

/** A carrier's option in the picker: "Farmers · FA-2026-03 (230)", the bulletin number left out when there is none. */
export function carrierOptionLabel(carrier: CompareCarrier): string {
  const number = carrier.bulletin_number ? ' · ' + carrier.bulletin_number : '';
  return carrier.carrier_name + number + ' (' + carrier.rule_count + ')';
}

/** The extracted rules across every carrier's current bulletin. */
export function ruleTotal(carriers: CompareCarrier[]): number {
  return carriers.reduce((sum, carrier) => sum + carrier.rule_count, 0);
}

/** How many of the loaded rules need review, counted from the rules on screen so the head names the bulletin shown. */
export function needsReviewCount(rules: CompareRule[]): number {
  return rules.reduce((count, rule) => count + (rule.needs_review ? 1 : 0), 0);
}

/** The page the original bulletin opens at for a rule: its source page when above 0, else the first. */
export function sourcePageOf(rule: CompareRule): number {
  return rule.source_page !== null && rule.source_page > 0 ? rule.source_page : 1;
}

export type FieldKey =
  | 'subject' | 'stage' | 'deadline_type' | 'trigger_event' | 'notification_window_hours' | 'window_time_basis' | 'is_cadence'
  | 'cadence_period' | 'threshold_value' | 'threshold_unit' | 'requires_pre_approval' | 'loss_types' | 'scope_predicate'
  | 'confidence' | 'source_page';

/**
 * The entry's fifteen fields in the order drawn. `accent` marks the rule's teeth, the fields an operator verifies first
 * against the page: the deadline type, the window and its basis, the threshold and its unit, the confidence.
 */
export const FIELD_ROWS: ReadonlyArray<{ key: FieldKey; accent: boolean }> = [
  { key: 'subject', accent: false },
  { key: 'stage', accent: false },
  { key: 'deadline_type', accent: true },
  { key: 'trigger_event', accent: false },
  { key: 'notification_window_hours', accent: true },
  { key: 'window_time_basis', accent: true },
  { key: 'is_cadence', accent: false },
  { key: 'cadence_period', accent: false },
  { key: 'threshold_value', accent: true },
  { key: 'threshold_unit', accent: true },
  { key: 'requires_pre_approval', accent: false },
  { key: 'loss_types', accent: false },
  { key: 'scope_predicate', accent: false },
  { key: 'confidence', accent: true },
  { key: 'source_page', accent: false },
];

/** A field's value as drawn: empty (a dash, or {} for a scope with no key), a yes or no, or its text. */
export type FieldValue = { kind: 'empty'; text: string } | { kind: 'flag'; yes: boolean } | { kind: 'text'; text: string };

export function fieldValue(key: FieldKey, rule: CompareRule): FieldValue {
  const value = rule[key];
  if (value === null || value === undefined || value === '') return { kind: 'empty', text: '—' };
  if (Array.isArray(value)) return value.length > 0 ? { kind: 'text', text: value.join(', ') } : { kind: 'empty', text: '—' };
  if (typeof value === 'object') return Object.keys(value).length === 0 ? { kind: 'empty', text: '{}' } : { kind: 'text', text: JSON.stringify(value, null, 1).replace(/\n\s*/g, ' ') };
  if (typeof value === 'boolean') return { kind: 'flag', yes: value };
  if (key === 'confidence' && typeof value === 'number') return { kind: 'text', text: percentOf(value) + '%' };
  return { kind: 'text', text: String(value) };
}
