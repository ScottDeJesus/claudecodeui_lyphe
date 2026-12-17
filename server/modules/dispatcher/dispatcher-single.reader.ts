import type { DispatcherGate, DispatcherPick, DispatcherSingle } from '@/shared/types.js';

import { countOrNullSince, each, field, isCount, isFlag, isRecord, isText, isTextOrNull, need, oneOf } from './dispatcher-state.transport.js';

/**
 * The single session's three facts of the dispatcher's document, read field by field (`hooks/dispatcher/report_gates.py` for a plan's
 * `single` and `gates`, `report_cards.py` for a card's `single`). Each is read as `posture` is: a build older than the key writes none, and
 * an absent key reads as `null` rather than blanking a plan; a key that IS there and does not read is refused by name. Every figure is derived
 * by the dispatcher at its read and never stored (INV-172); this server only carries it.
 */

/** The two ways a model was picked (`single.pick`): the automatic rule sized the design, or the Single session row's own model stood. */
const PICK_WAYS: readonly DispatcherPick['by'][] = ['auto', 'row'];

/** The four gates in the order `report_gates.gates_of` always writes them. */
const GATE_NAMES: readonly DispatcherGate['gate'][] = ['scenarios', 'build', 'review', 'docs'];

/** The five states a gate can be in (`report_gates`). */
const GATE_STATES: readonly DispatcherGate['state'][] = ['next', 'live', 'done', 'failed', 'waiting'];

/** A pick whole, or `null` for the key absent or null (before the launch, or a card in sessions of their own). `where` names the field for every refusal. */
export function pickSince(value: unknown, where: string): DispatcherPick | null {
  if (value === undefined || value === null) return null;
  const pick = need(value, isRecord, where);
  return {
    by: oneOf(field(pick, 'by'), PICK_WAYS, `${where}.by`),
    model: need(field(pick, 'model'), isText, `${where}.model`),
    effort: need(field(pick, 'effort'), isTextOrNull, `${where}.effort`),
    files: need(field(pick, 'files'), isCount, `${where}.files`),
    at: need(field(pick, 'at'), isCount, `${where}.at`),
  };
}

/** A plan's single-session cut and pick, or `null` for any other plan or a build older than the key. */
export function singleSince(value: unknown, where: string): DispatcherSingle | null {
  if (value === undefined || value === null) return null;
  const single = need(value, isRecord, where);
  return {
    files: need(field(single, 'files'), isCount, `${where}.files`),
    pick: pickSince(field(single, 'pick'), `${where}.pick`),
  };
}

/** One gate whole. The spend figures are the stage line's own, so `tokens_cache_read` stays `null` where nothing states it. */
function gateOf(raw: unknown, where: string): DispatcherGate {
  const gate = need(raw, isRecord, where);
  return {
    gate: oneOf(field(gate, 'gate'), GATE_NAMES, `${where}.gate`),
    state: oneOf(field(gate, 'state'), GATE_STATES, `${where}.state`),
    launch_id: need(field(gate, 'launch_id'), isTextOrNull, `${where}.launch_id`),
    sent_back: need(field(gate, 'sent_back'), isFlag, `${where}.sent_back`),
    runtime_s: need(field(gate, 'runtime_s'), isCount, `${where}.runtime_s`),
    cost_usd: need(field(gate, 'cost_usd'), isCount, `${where}.cost_usd`),
    paid_vendor: need(field(gate, 'paid_vendor'), isTextOrNull, `${where}.paid_vendor`),
    tokens: need(field(gate, 'tokens'), isCount, `${where}.tokens`),
    tokens_in: need(field(gate, 'tokens_in'), isCount, `${where}.tokens_in`),
    tokens_out: need(field(gate, 'tokens_out'), isCount, `${where}.tokens_out`),
    tokens_cache_read: countOrNullSince(field(gate, 'tokens_cache_read'), `${where}.tokens_cache_read`),
  };
}

/** A plan's four gates, or `null` for any other plan or a build older than the key. */
export function gatesSince(value: unknown, where: string): DispatcherGate[] | null {
  if (value === undefined || value === null) return null;
  return each(value, where, (entry) => gateOf(entry, `${where}[]`));
}
