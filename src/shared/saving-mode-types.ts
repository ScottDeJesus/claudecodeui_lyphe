/**
 * The Usage-saving mode section's wire types: the answer of `saving-mode --days N` (~/.claude/scripts/saving-mode), read from the
 * dispatcher's store, the chain records and the launch records; no model is called. A BUILD is one finished feature, bug card or
 * inline build, built by one session (single) or by the ordinary pipeline. Every figure is per build: tokens read (input, the
 * cache's included), tokens written, cost in USD at Claude's list price, working time in seconds (while any of its launches ran),
 * and cost per file its design or brief names (the count the automatic model pick reads). Moments are epoch seconds.
 */
export type SavingKind = 'feature' | 'card' | 'inline';

export type SavingArmName = 'single' | 'ordinary';

/** A single session's four gates; a bug card's diagnosis is counted with its scenarios. */
export type SavingGateName = 'scenarios' | 'build' | 'review' | 'docs';

/** A single build's cost split by gate; `other` holds launches no gate names. Null where the gate ran no launch. */
export type SavingGateCost = Record<SavingGateName | 'other', number | null>;

/**
 * How a build's cost was found: `tally`, every launch from its session's running total (what a compaction used included);
 * `priced`, every launch priced from its recorded tokens because its stream was cleared; `mixed`, some of each.
 */
export type SavingCostBasis = 'tally' | 'priced' | 'mixed';

/** An arm's medians per build, or a change's signed percentages ((single - ordinary) / ordinary); null where there is none. */
export type SavingFigures = {
  tokens_read: number | null;
  /** Of tokens read, what the prompt cache served. */
  tokens_cached: number | null;
  tokens_written: number | null;
  cost_usd: number | null;
  wall_s: number | null;
  cost_per_file: number | null;
};

export type SavingArm = SavingFigures & { builds: number };

/** One kind's two arms and the change between them. */
export type SavingKindRow = { kind: SavingKind; single: SavingArm; ordinary: SavingArm; change: SavingFigures };

/** A size band in files named; `to` is null for the last, open band. */
export type SavingBand = { from: number; to: number | null };

/**
 * One build. `model`, `sent_back` (gates their check sent back) and `compacted` are a single build's own; `band_cost_per_file` is
 * the median cost per file of the ordinary builds of its kind in its size band, set on single builds only.
 */
export type SavingBuild = {
  name: string;
  kind: SavingKind;
  arm: SavingArmName;
  chain: string | null;
  model: string | null;
  files: number | null;
  tokens_read: number;
  tokens_cached: number;
  tokens_written: number;
  cost_usd: number;
  wall_s: number;
  cost_per_file: number | null;
  band: number | null;
  band_cost_per_file: number | null;
  sent_back: number | null;
  compacted: boolean | null;
  /** Set on single builds only. */
  gate_cost: SavingGateCost | null;
  finished_at: number;
  cost_basis: SavingCostBasis;
};

/**
 * The whole answer. `records_from` is the day the oldest launch record still kept began (null when none is kept); builds whose
 * records were cleared are counted in `left_out`, never priced from a guess. `launches` says how each counted launch was costed.
 * `builds` come newest first, every arm's rows included.
 */
export type SavingModeAnalytics = {
  days: number;
  generated_at: number;
  since: number;
  records_from: number | null;
  bands: SavingBand[];
  left_out: { no_record: number; other_provider: number; unreadable: number };
  launches: { tally: number; priced: number };
  kinds: SavingKindRow[];
  builds: SavingBuild[];
};
