/** How many cards the list draws at first, and how many "Show 50 more" adds. */
export const CODEX_CARDS_PER_STEP = 50;

/**
 * The rule types the filter offers, in the standalone page's order: every `rule_type` of the engine's
 * `core/estimating_codex/models.py` `RULE_TYPES`. A filter only: a card prints its rule's type as it was sent, so a type
 * missing here still stands under "All rule types".
 */
export const CODEX_RULE_TYPES = [
  'disposition',
  'companion',
  'job_level',
  'room_profile',
  'labor_decomposition',
  'note_template',
  'negotiation_marker',
  'quantity_source',
  'surface_treatment',
  'pack_out',
  'consequence',
] as const;

/** What the three filters hold. An empty string is "all" (and, for the words, no filter). */
export type CodexFilterValues = { words: string; ruleType: string; lossFamily: string };

