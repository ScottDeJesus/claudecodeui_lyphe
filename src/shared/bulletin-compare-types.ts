/**
 * Wire shapes of the bulletin-compare lane (`api.provingViews.bulletinCompare`), in snake_case as shadow-connector
 * sends them: its home is `api/_bulletin_compare_queries.py` (`fetch_carriers`, `fetch_rules`,
 * `compute_source_context`). Only the keys the Proving face's Bulletin compare view reads are typed; a view that
 * reads another key adds it here.
 */

/** One current bulletin in the carrier Select: `carrier_name · bulletin_number (rule_count)`, its value `bulletin_id`. */
export type CompareCarrier = {
  bulletin_id: string;
  carrier_name: string;
  bulletin_number: string | null;
  rule_count: number;
};

/**
 * The house's latest page check of a rule. `verdict` is one of `confirmed`, `corrected`, `duplicate`,
 * `not_on_page`, `unsettled`, or a word the view does not know, which it draws raw: so a string, not a union.
 */
export type CompareVerdict = {
  verdict: string;
  quote: string | null;
  reason: string | null;
  doubt: string | null;
  list_rule_id: string | null;
  list_rule_live: boolean;
  checked_at: string;
};

/** Where the rule's words sit in the bulletin's text; `matched` false means `window` is the rule's own text. */
export type SourceContext = { matched: boolean; window: string; strategy: string };

/** One extracted rule of one bulletin, in the engine's order (source page, then subject). */
export type CompareRule = {
  id: string;
  bulletin_id: string;
  carrier_name: string;
  subject: string | null;
  raw_rule_text: string | null;
  stage: string | null;
  deadline_type: string | null;
  trigger_event: string | null;
  notification_window_hours: number | null;
  threshold_value: number | null;
  threshold_unit: string | null;
  window_time_basis: string | null;
  requires_pre_approval: boolean | null;
  is_cadence: boolean | null;
  cadence_period: string | null;
  loss_types: string[] | null;
  scope_predicate: Record<string, unknown> | null;
  confidence: number | null;
  source_page: number | null;
  is_active: boolean;
  needs_review: boolean;
  rejected: boolean;
  source_context: SourceContext;
  /** Null when no applied page check has reached the rule. */
  verdict: CompareVerdict | null;
};
