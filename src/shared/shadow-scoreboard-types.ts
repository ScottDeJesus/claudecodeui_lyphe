/**
 * Wire shapes of the shadow-scoreboard lane (`api.provingViews.shadowScoreboard`), in snake_case as shadow-connector
 * sends them: their home is `core/shadow_estimator` (`build_scoreboard` in scoreboard.py, `job_drilldown` in
 * drilldown.py). Only the keys the Proving face's Shadow scoreboard view reads are typed; a view that reads another
 * key adds it here. A rate or median is null when nothing was scored for it, and a block the engine may leave out is optional.
 */

/** The Time window switch: All time, Last 180 days, Last 30 days. */
export type ScoreWindow = 'all' | '180d' | '30d';
/** The Whose estimates switch: Everyone, the estimator's own, corporate assignments. */
export type ScoreClass = 'overall' | 'authored' | 'corp';
/** A class with nothing scored in it is absent. */
export type ByClass<T> = Partial<Record<ScoreClass, T>>;
export type ByWindow<T> = Partial<Record<ScoreWindow, T>>;

export type AccuracyRule = { goal: number; dollar_tolerance: number; line_coverage_floor: number; unit: string };

export type Accuracy = {
  comparisons_scored: number;
  jobs_distinct: number;
  accurate_comparisons: number;
  accuracy: number | null;
  line_ok_comparisons: number;
  line_ok_rate: number | null;
  dollar_ok_comparisons: number;
  dollar_ok_rate: number | null;
  median_abs_dollar_deviation: number | null;
  /** The comparisons where both totals exist: the median's own denominator. */
  median_basis_comparisons?: number | null;
  median_signed_ratio: number | null;
  unpriced?: { comparisons_null_total: number; comparisons_with_unpriced_lines: number; share_of_lines: number | null };
  amount_ladder?: { inferred_uplift_sum: number | null };
};

export type Agreement = { confident_picks: number; matched_picks: number; agreement: number | null };

/** One work type's figures; `dollars_covered` is the table's (and the job tile's) dollars figure. */
export type FamilyScore = {
  jobs_scored: number;
  picks_matched: number | null;
  coverage_found: number | null;
  dollars_covered: number | null;
  quantity_accuracy: number | null;
};

export type ScoreWindowBlock = {
  accuracy: ByClass<Accuracy>;
  agreement: ByClass<Agreement>;
  families: Record<string, ByClass<FamilyScore>>;
};

/** `serve` is `'model'` when the learned model serves the work type, `'baseline'` or `'none'` otherwise; null when it wrote none. */
export type FamilyOrderRow = { family: string; plain_name: string | null; serve: string | null };

export type FidelityBucket = {
  jobs_scored: number;
  comparisons_scored?: number | null;
  accuracy: number | null;
};

export type WithMeasurements = {
  available: boolean;
  widen_days: number;
  windows?: ByWindow<ByClass<Accuracy>>;
  /** `plus7d`: comparisons run this way; `at_label_only`: those not run this way yet. */
  coverage?: { available: boolean; pairs?: number; plus7d?: number; at_label_only?: number };
  note: string | null;
  caveat: string | null;
};

export type FinalStage = {
  accuracy: number | null;
  line_ok_rate: number | null;
  dollar_ok_rate: number | null;
  median_signed_ratio: number | null;
};
export type FinalEstimate = {
  available: boolean;
  by_class: ByClass<{ jobs_scored: number; jobs_with_supplement: number | null; first_write: FinalStage; final_bill: FinalStage }>;
  excluded?: { first_project_unscoreable?: number; no_first_project?: number };
  note: string | null;
};

/** A cohort's sets of comparisons, each by window and class, under the score view (`at_label`, `plus7d`). */
export type CohortSets<Name extends string> = Partial<Record<Name, ByWindow<ByClass<Accuracy>>>>;
/** Which comparisons a cohort holds, reconciled: sheets on file the comparison did not use, and claims nobody can find (must be 0). */
export type CohortMembership = { available: boolean; at_label?: { recompute_only?: number; stamped_only?: number } };
export type DemosheetCohort = {
  available: boolean;
  machine_reads_demo: boolean;
  note: string | null;
  caveat: string | null;
  views?: Partial<Record<'at_label' | 'plus7d', CohortSets<'covered' | 'era_peers' | 'uncovered'>>>;
  membership?: CohortMembership;
};
/** One view's census of the checklist's admission rule, spelled twice: `agrees` when the two spellings count alike. */
export type ChecklistCensusView = { pairs?: number | null; jobs?: number | null; agrees?: boolean | null; mirror_pairs?: number; mirror_jobs?: number };
export type ChecklistCohort = {
  available: boolean;
  note: string | null;
  caveat: string | null;
  views?: {
    at_label?: CohortSets<'checklist' | 'evidence_covered'> & { overlap?: { measured?: { comparisons?: number | null; jobs?: number | null } } };
    plus7d?: CohortSets<'checklist' | 'evidence_covered'>;
  };
  census?: { available: boolean; at_label?: ChecklistCensusView; plus7d?: ChecklistCensusView };
  membership?: CohortMembership;
};

export type LayerRow = {
  layer: string;
  committed: number;
  comparisons?: number;
  matched: number;
  precision: number | null;
  qty_within_10?: number | null;
  banded?: number;
  measured_qty: number;
  dollars: number;
  dollar_share: number | null;
  line_share: number | null;
};
export type Layers = {
  available: boolean;
  layers: LayerRow[];
  total_committed: number;
  total_dollars: number;
  derived_held_out?: boolean;
  prior_pin?: { available: boolean; hit: number; miss: number; unpinned: number; scored: number };
};

export type Corpus = {
  available: boolean;
  reason?: string | null;
  summary?: { pairs?: number; non_excluded?: number; excluded?: number; label_lines?: number; earliest: string | null; latest: string | null };
  ruby_era_boundary_year?: number | string | null;
  coverage_by_epoch?: { evidence_epoch: string; pairs: number }[];
  leak_detector_ok?: boolean;
};

export type Sentinels = { count: number; note: string | null };

export type RecentJob = { job_id: string; customer_name: string | null; loss_type: string | null; label_date: string | null };

/** The whole scoreboard; the two switches re-draw from it without reading again. */
export type Scoreboard = {
  accuracy_rule: AccuracyRule | null;
  confidence_floor: number | null;
  model_version: string;
  corpus_version: string;
  generation_version: string;
  windows: ByWindow<ScoreWindowBlock>;
  family_order: FamilyOrderRow[];
  fidelity_split?: Partial<Record<string, FidelityBucket>>;
  with_measurements?: WithMeasurements;
  final_estimate?: FinalEstimate;
  demosheet_cohort?: DemosheetCohort;
  checklist_cohort?: ChecklistCohort;
  layers?: Layers;
  corpus?: Corpus;
  sentinels?: Sentinels;
  recent_jobs: RecentJob[];
};

/** One line of the job's diff; `status` is the engine's word (`ADDED`, ...), sorted by the view. */
export type ScoreboardLine = {
  status: string;
  category: string;
  selector: string;
  label_qty: number | null;
  label_rcv: number | null;
  shadow_qty: number | null;
  shadow_extended: number | null;
  /** What a line with no catalog price is usually worth; left out of the machine's total. */
  inferred_amount?: number | null;
  /** `'measured'` when the quantity was read off the drying report's rooms. */
  quantity_confidence?: string | null;
  quantity_source?: { rooms?: { room?: string | null }[] } | null;
  confidence: number | null;
  provenance_layer: string | null;
};

/** One job's frozen shadow, its diff against the label and its lines. A job with no frozen shadow is a 404. */
export type ScoreboardJob = {
  job_id: string;
  shadow: {
    estimated_total: number | null;
    priced_total: number | null;
    inferred_total: number | null;
    unpriced_line_count?: number | null;
  };
  diff: {
    picks_matched: number | null;
    coverage_found: number | null;
    dollars_covered: number | null;
    n_matched: number;
    n_added: number;
    n_removed: number;
  } | null;
  lines: ScoreboardLine[];
};
