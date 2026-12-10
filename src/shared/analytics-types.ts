// ---------------------------
//----------------- ANALYTICS CONTRACTS ------------
// The shapes the Analytics area puts on a wire, in one home of their own.
//
// It is a SIBLING of `server/shared/types.ts` rather than an addition to it, for the reason
// `app-types.ts` beside it is: that file is far past the house ceiling for a module.
//
// This is the client mirror of `server/shared/analytics-types.ts`, field for field. A change here
// without the same change there is an answer the screen cannot read, so the two are edited together, always.
//
// The Code Mode shapes are the house verb's object (`code-mode analytics`), key for key as it prints
// them: snake_case is kept, and "all" is spelled null, never "" — a launch with no model already
// reads as the model "". The server carries the rows as printed and computes nothing.

/** What GET /api/analytics answers: the sections the server holds a reader for, in its order. */
export type AnalyticsSectionList = { sections: { id: string }[] };

/** What GET /api/analytics/:section answers: the area's envelope around one section's data. */
export type AnalyticsAnswer<T> = { section: string; days: number; data: T };

/** One kind the verb knows, with the label the screen draws for it. */
export type CodeModeKind = { kind: string; label: string };

/**
 * The figures every Code Mode row carries. Medians are per launch; the `_total` keys and the
 * fault counts (the house's `faults.COUNT_FIELDS`) are sums over the row's launches.
 */
export type CodeModeFigures = {
  launches: number;
  ok: number;
  turns: number;
  tokens_in: number;
  tokens_out: number;
  tokens: number;
  seconds: number;
  turns_total: number;
  tokens_in_total: number;
  tokens_out_total: number;
  seconds_total: number;
  merges_asked: number;
  merges_merged: number;
  scripts: number;
  thrown: number;
  timed_out: number;
  refused: number;
  failed: number;
  declined: number;
  resent: number;
  /** Automatic saves the house refused, which no longer stop a script's other work. */
  saves_skipped: number;
};

/**
 * One (kind, code_mode, model) row of `groups`, or a rollup of `rollups`: across models
 * (`model` null), or across kinds as well (`kind` and `model` null).
 */
export type CodeModeGroup = CodeModeFigures & { kind: string | null; code_mode: boolean; model: string | null };

/** One (day, kind, code_mode) row of `series`; `kind` null is the day across kinds. `day` is YYYY-MM-DD, box-local. */
export type CodeModeDay = CodeModeFigures & { day: string; kind: string | null; code_mode: boolean };

/** One family of failures, ranked by count; `top` is its three commonest sentences. */
export type CodeModeCause = {
  fault: string;
  helper: string;
  hook: string;
  count: number;
  threw: number;
  launches: number;
  kinds: string[];
  top: { cause: string; count: number }[];
};

/** Every fault in the window: the total, and the count per fault as the journals name it. */
export type CodeModeFaultTotals = { total: number; by_fault: Record<string, number> };

/** The whole answer of `code-mode analytics --days N`. Dates are YYYY-MM-DD in the box's zone. */
export type CodeModeAnalytics = {
  days: number;
  generated_at: number;
  today: string;
  first_day: string | null;
  kinds: CodeModeKind[];
  uncounted: CodeModeKind[];
  groups: CodeModeGroup[];
  rollups: CodeModeGroup[];
  series: CodeModeDay[];
  faults: CodeModeFaultTotals;
  causes: CodeModeCause[];
};

/** The nudge's bars, as web_walk/settled.py holds them: what turns warning to refusing, and what turns it back. Shares are 0 to 1. */
export type WebWalkBars = {
  min_launches: number;
  share: number;
  min_walks: number;
  fault_share: number;
  release_min_walks: number;
  release_fault_share: number;
};

/** The nudge's verdict over its own window_days. since is epoch seconds, null while it has never refused; share is null with no launch. */
export type WebWalkSettled = {
  refusing: boolean;
  since: number | null;
  window_days: number;
  launches_walking: number;
  launches_by_hand: number;
  share: number | null;
  walks: number;
  faults: number;
  bars: WebWalkBars;
};

/** The window's sums. A launch is one owner: a soul's run or a chat. */
export type WebWalkTotals = {
  walks: number;
  launches_walking: number;
  launches_by_hand: number;
  custom_steps: number;
  walks_with_custom: number;
  checks_false: number;
  faults: number;
  unreached: number;
};

/** One day of series that held a walk or a launch by hand. day is YYYY-MM-DD, box-local. */
export type WebWalkDay = { day: string; walks: number; launches_walking: number; launches_by_hand: number; custom_steps: number; faults: number };

/** One premade check: how many times it ran, and how many of those it answered false. */
export type WebWalkCheck = { check: string; ran: number; false: number };

/** The walks by the door they came through: web() in a Code Mode script, or the command. */
export type WebWalkDoors = { execute: number; command: number };

/** One screen of an app: how many times it was opened, and how many times its landmark never showed. */
export type WebWalkScreen = { screen: string; opened: number; unreached: number };

/** One app the walks opened, with its screens. */
export type WebWalkApp = { app: string; walks: number; screens: WebWalkScreen[] };

/** One entry of Autocorrect's table (hooks/web_walk/node/autocorrect.mjs), its label in plain words as that table states it, and how many steps it rewrote. */
export type WebWalkAutocorrected = { entry: string; label: string; steps: number };

/**
 * One step refusal Autocorrect did not rewrite, one row per whole wording. `whole` is the wording with the step number gone and
 * quoted values and numbers blanked. `refusal` is its first 120 characters, the kind's key the helper and heal share, which two
 * rows can carry. `walks` is how many walks met it. `on_purpose` is the name of the helper's rule that refuses it deliberately
 * and `reason` that rule's own plain words (node/refusals.json); both null when it is not one.
 */
export type WebWalkUncorrected = { refusal: string; whole: string; walks: number; on_purpose: string | null; reason: string | null };

/** Autocorrect over the window: the steps it rewrote by entry, and the step refusals still met. */
export type WebWalkAutocorrect = { corrected: WebWalkAutocorrected[]; refused: WebWalkUncorrected[] };

/** The whole answer of web-walk reading --days N. Dates are YYYY-MM-DD in the box's zone. */
export type WebWalkAnalytics = {
  days: number;
  generated_at: number;
  today: string;
  first_day: string | null;
  settled: WebWalkSettled;
  totals: WebWalkTotals;
  series: WebWalkDay[];
  checks: WebWalkCheck[];
  doors: WebWalkDoors;
  apps: WebWalkApp[];
  autocorrect: WebWalkAutocorrect;
};

/** One day of the Repeats answer: the launches that wrote a program by hand, their programs and characters, and the characters a family holds. `day` is YYYY-MM-DD, box-local. */
export type RepeatsDay = { day: string; launches_writing: number; programs: number; chars: number; chars_in_families: number };

/** One day of one family. */
export type RepeatsFamilyDay = { day: string; launches: number; programs: number; chars: number };

/** What already does a family's work: a shared file on the shelf (`path`) or a built-in tool (`tool`), how alike it is (0 to 1), and how many of the family's launches used it. */
export type RepeatsExisting = { path?: string; tool?: string; likeness: number; used_by: number };

/**
 * One family: the same work written by hand in many launches. `raised` is the filing predicate (it is an item in the heal
 * tab); `cured_at` is when its newest landed heal ended, and `since_cure` what was written after it. A step family
 * (`tool` "step") counts `uses` and how many `worked`; every other family has both null.
 */
export type RepeatsFamily = {
  id: string;
  sentence: string;
  tool: 'program' | 'commands' | 'step';
  features: string[];
  first_seen: number;
  cured_at: number | null;
  raised: boolean;
  launches: number;
  programs: number;
  chars: number;
  uses: number | null;
  worked: number | null;
  since_cure: { launches: number; programs: number; chars: number } | null;
  names: { name: string; count: number }[];
  examples: { owner: string; path: string; chars: number }[];
  existing: RepeatsExisting[];
  series: RepeatsFamilyDay[];
};

/** The custom steps one shared helper sent. */
export type RepeatsStepHelper = { helper: string; uses: number; worked: number; launches: number };

/** The whole answer of `heal-repeats reading --days N`. Dates are YYYY-MM-DD in the box's zone; moments are epoch seconds. Families are ordered by characters. */
export type RepeatsAnalytics = {
  days: number;
  generated_at: number;
  today: string;
  first_day: string | null;
  window_days: number;
  thresholds: { launches: number; chars: number };
  totals: { launches: number; launches_writing: number; programs: number; chars: number; chars_in_families: number };
  steps: { uses: number; worked: number; launches: number; by_helper: RepeatsStepHelper[] };
  series: RepeatsDay[];
  families: RepeatsFamily[];
};

/**
 * The measure an adopted feature's design named (the dispatcher's rnd_measures row), key for key as
 * dispatcher rnd readings --json prints it. Its command is never on the wire.
 */
export type RndMeasure = {
  says: string;
  promised: string;
  baseline: number;
  unit: string;
  better: 'lower' | 'higher';
  section: string | null;
  set_at: string;
  set_by: string;
};

/** One reading of a measure: the number its command printed, and how it stands against the baseline, derived by the dispatcher. */
export type RndReading = { value: number; detail: string | null; against: 'better' | 'level' | 'worse' };

/** One stored point of a feature's trend: its day's last reading (day is YYYY-MM-DD on the box's clock). */
export type RndReadingPoint = { day: string; taken_at: string; value: number; used: number | null };

/**
 * One feature Adopt made from an R&D candidate. state: none, no measure named; not_built, a measure and the
 * plan not complete; read, the command answered (reading); failed, it did not (fault, one sentence).
 */
export type RndFeatureReading = {
  candidate: string;
  plan: string;
  title: string;
  epic: string | null;
  word: string | null;
  adopted_at: string;
  measure: RndMeasure | null;
  state: 'none' | 'not_built' | 'read' | 'failed';
  reading: RndReading | null;
  fault: string | null;
  /** How often the feature was used, as its measure's command counts it, in used_unit; null when it reports no usage. */
  used: number | null;
  used_unit: string | null;
  /** The last use its log holds, ISO UTC; null when unknown. */
  last_used_at: string | null;
  /** The stored daily readings, oldest first: the trend. */
  history: RndReadingPoint[];
};

/** What GET /api/analytics/rnd carries as data: every adopted feature, newest adoption first. generated_at is ISO. */
export type RndReadingsAnalytics = { generated_at: string; features: RndFeatureReading[] };

/**
 * One row of the Soul scorecard: a builder soul on one model (`model` null on the soul's roll-up). Shares are 0 to 1; a
 * mean is null when no chain recorded it. Tokens are per build, summed over its launches; `whatif_api_usd_mean` is those
 * launches priced at API rates, a what-if (the house runs on a subscription); `duration_mean_s` is working time.
 */
export type ScorecardRow = {
  soul: string;
  model: string | null;
  chains: number;
  first_pass: number;
  first_pass_share: number;
  zero_fix: number;
  zero_fix_share: number;
  fix_mean: number;
  fix_max: number;
  tokens_mean: number | null;
  tokens_in_mean: number | null;
  tokens_out_mean: number | null;
  whatif_api_usd_mean: number | null;
  tokens_chains: number;
  duration_mean_s: number | null;
  duration_chains: number;
};

/** The whole answer of `soul-scorecard --days N` (moments are epoch seconds). `counted` plus every `left_out` count is `chains_seen`. */
/**
 * One group's builds over one span: a week, or one side of a landing. A share is 0 to 1; shares and the mean are null when
 * no build fell in the span or, beside a landing, when either side is too thin to compare. thin is fewer builds than the
 * answer's min_builds.
 */
export type ScorecardMeasures = {
  chains: number;
  first_pass: number;
  first_pass_share: number | null;
  zero_fix: number;
  zero_fix_share: number | null;
  fix_mean: number | null;
  thin: boolean;
};

/** One week of the window, from its Monday 00:00 UTC (epoch seconds): the heals that landed in it (status done, by ended_at) and the rules lifted from corrections. */
export type ScorecardWeek = { start: number; heals_landed: number; rules_lifted: number };

/** One group's weeks, in the order of the answer's weeks; soul null is every builder together. */
export type ScorecardTrend = { soul: string | null; weeks: ScorecardMeasures[] };

/** Before and after one landing for one group: too_few when either side holds fewer than min_builds, and then neither side carries a share. */
export type ScorecardComparison = { too_few: boolean; before: ScorecardMeasures; after: ScorecardMeasures };

/** One heal that landed in the window (newest first), with the builds of span_days before and after it, every builder and each soul. */
export type ScorecardLanding = ScorecardComparison & {
  heal: string | null;
  kind: string | null;
  at: number;
  span_days: number;
  /** Other heals that landed inside the same span: the comparison cannot tell them apart. */
  others_landed: number;
  souls: (ScorecardComparison & { soul: string })[];
};

export type ScorecardAnalytics = {
  days: number;
  generated_at: number;
  since: number;
  chains_seen: number;
  counted: number;
  left_out: { running: number; no_review: number; no_model: number; unreadable: number };
  rows: ScorecardRow[];
  souls: ScorecardRow[];
  /** Fewer builds than this in a week or on a side, and its share is not to be read. */
  min_builds: number;
  /** The verb's own sentence on what a before and after cannot show. */
  limit: string;
  /** Whether the heal ledger was on disk and readable: false, and no heal or rule could be counted. */
  heals_known: boolean;
  weeks: ScorecardWeek[];
  trend: ScorecardTrend[];
  landings: ScorecardLanding[];
};

export type UsageKind = 'skill' | 'command' | 'other';
/** One skill loaded in the window: through the `Skill` tool and typed as `/name`; dates are YYYY-MM-DD, box-local. */
export type UsageSkill = { name: string; kind: UsageKind; tool_loads: number; typed_loads: number; loads: number; last_loaded: string };
/** One guard that fired in the window, a session rail or a script-nudge row, its firings split by the word each line logged. */
export type UsageGuard = { guard: string; source: 'rail' | 'nudge'; firings: number; words: { word: string; count: number }[]; last_fired: string };
/** One installed skill or registered guard with no use in the window; `last_used` is null when the logs never saw it. */
export type UsageStale = { name: string; kind: UsageKind | 'rail' | 'nudge'; last_used: string | null };
/** The whole answer of `skill-usage --days N`. `stale.skills` is a list only when `skills_whole` (both kinds of load recorded over the whole window), `stale.guards` only when `guards_whole` (both guard logs began before it). */
export type UsageAnalytics = {
  days: number;
  generated_at: number;
  since: number;
  loads_since: string | null;
  typed_since: string | null;
  skills_whole: boolean;
  guards_since: string | null;
  guards_whole: boolean;
  skills: UsageSkill[];
  guards: UsageGuard[];
  stale: { skills: UsageStale[] | null; guards: UsageStale[] | null };
};
