/**
 * Wire shapes of the codex-review lane (`api.provingViews.codexReview`), in snake_case as shadow-connector sends
 * them: its home is `api/codex_curate.py` (the queue's SELECT, `CurateRequest`, the curate answer). Only the
 * keys the Proving face's Codex review view reads are typed; a view that reads another key adds it here.
 */

/**
 * What a press asks of one rule. The engine knows a fourth, `review`, which no press of the view sends.
 * Every committed action is a money path: the engine announces `codex.rule_curated` and bills re-price on it.
 */
export type CodexAction = 'approve' | 'reject' | 'reset';

/** The POST body of `/curate`. */
export type CurateRequest = { rule_id: string; action: CodexAction };

/** A 200 of `/curate`: the rule's flags as the flip left them. */
export type CurateAnswer = { rule_id: string; is_active: boolean; needs_review: boolean; rejected: boolean };

/** The mined (or the operator's own) evidence a card draws. */
export type CodexEvidence = {
  /** The operator's own sentence, and the day he said it. */
  said?: string;
  said_on?: string;
  lift?: number | null;
};

/** One rule awaiting curation. */
export type CodexRule = {
  id: string;
  rule_type: string;
  loss_family: string | null;
  scope_level: string | null;
  trigger_category: string | null;
  trigger_selector: string | null;
  trigger_condition: string | null;
  implied_category: string | null;
  implied_selector: string | null;
  implied_unit: string | null;
  quantity_source: string | null;
  min_quantity: number | null;
  source: string | null;
  reason: string | null;
  job_support: number | null;
  confidence: number | null;
  n_examples: number;
  example_estimate_ids: string[];
  evidence: CodexEvidence | null;
  /** Only `satisfied_by` is sent: the selectors that satisfy the rule. */
  payload: { satisfied_by?: string[] } | null;
  is_active: boolean;
  needs_review: boolean;
  rejected: boolean;
};

/** The queue: the operator's own rules first, then the strongest evidence. `count` is `rules.length`. */
export type CodexQueue = { rules: CodexRule[]; count: number };
