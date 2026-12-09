import type { AffectedAreasTrouble, Tone } from '@/shared/types';

/**
 * WHAT THE SHADOW SCOREBOARD'S SCREENS DRAW, section by section: figures already worded for the reader (a percent at its
 * precision, a dollar amount) and counts, and nothing of the engine's payload. `utils/scoreboardModel.ts` turns the payload held,
 * the two switches and the work-type fold into a `ScoreboardShape`, and one job's answer into a `JobShape`; the screens only
 * place what these carry, so no screen sums, rounds or picks a tone.
 *
 * A percent or an amount is a string as it is read ("0.67%", "$3,355"). On a readout it is null where the engine sent none (the
 * kit draws its unknown dash); in a table cell the model words the dash itself. A count is a number, drawn by `count`.
 */

/** The Time window switch's choices: the keys of the payload's `windows`. */
export type ScoreboardWindow = 'all' | '180d' | '30d';
/** The Whose estimates switch's choices: the classes the engine scores apart. */
export type ScoreboardWhose = 'overall' | 'authored' | 'corp';
/** The three tests a comparison is put to: both halves right, the lines found, the dollars landed on. */
export type ScoreboardTest = 'estimate' | 'lines' | 'dollars';

/** A count as the reader sees it, with the locale's grouping. */
export const count = (value: number): string => value.toLocaleString();

/** One test's figure on two yardsticks, both at the one precision at which they can be told apart. */
export type ComparedFigure = {
  test: ScoreboardTest;
  base: string | null;
  other: string | null;
  /** How `other` stands against `base` in percentage points, a signed figure the screen words ("+0.34"): `positive` up, `warn` down, `neutral` under 0.005 points; null when either side is unknown. */
  delta: { points: string; tone: Tone } | null;
};

/** A set of jobs' own three figures, and its size, which is read before them. */
export type CohortFigures = {
  comparisons: number;
  jobs: number;
  estimate: string | null;
  lines: string | null;
  dollars: string | null;
};

export type HeadlineShape = {
  /** The share of comparisons the machine got whole ("0.67%"); null with no reading. */
  percent: string | null;
  /** How it stands against the goal: `positive` at or above it, `neutral` at or above half, `warn` below. */
  tone: 'positive' | 'neutral' | 'warn';
  /** The same share as a length of the goal bar, 0 to 100; null with no reading. */
  fill: number | null;
  /** The goal as a whole percent (90): where the bar's tick stands. */
  goalPercent: number;
  accurate: number;
  /** Comparisons scored in this view; at 0 the screen says nothing is scored yet. */
  scored: number;
  /** The rule's two tolerances as whole percents: within this of the estimator's total, and this much of the estimator's lines. */
  dollarPercent: number;
  linePercent: number;
  /** The distinct jobs those comparisons sit on; null when the engine sent none. */
  jobs: number | null;
};

/** One way the comparisons were measured (`fidelity_split`): the engine's key, how many it holds, how many of them were accurate. */
export type FidelityRow = { key: string; comparisons: number; accurate: string | null };

export type BehindShape = {
  scored: number;
  linePercent: number;
  dollarPercent: number;
  lines: { rate: string | null; found: number };
  dollars: { rate: string | null; landed: number };
  /** The middle dollar miss ("$3,355") and how many comparisons it is the middle of (those where both totals exist). */
  typicallyOff: string | null;
  basis: number | null;
  /** Comparisons with at least one line the machine could not price, and those that came out with no total; 0 draws no sentence. */
  unpriced: number;
  noTotal: number;
  unpricedLineShare: string | null;
  /** What the unpriced lines are usually worth across these comparisons (`amount_ladder.inferred_uplift_sum`); null draws no sentence. */
  uplift: string | null;
  /** The machine's total over the estimator's on a typical comparison: above 1.05 it estimates high, below 0.95 low. */
  ratio: { way: 'high' | 'low' | 'close'; times: string } | null;
};

export type MeasurementsShape = {
  note: string;
  caveat: string | null;
  /** How many more days of measurements the second column admits (`widen_days`). */
  days: number;
  /** null: not scored this way yet. */
  scored: null | {
    rows: ComparedFigure[];
    typical: { base: string; other: string } | null;
    counts: { base: number; other: number } | null;
    /** Comparisons not run this way yet; 0 draws no sentence. */
    notRun: number;
  };
  /** With `scored` null: how far the run has got; null when the engine does not say. */
  run: { done: number; of: number } | null;
};

export type FinalBillShape = {
  note: string;
  rows: ComparedFigure[];
  ratio: { first: string; final: string } | null;
  supplemented: { jobs: number; of: number } | null;
  /** Jobs left out, shown and never scored as a miss: nothing comparable on the first estimate, and no telling which was first. */
  nothingComparable: number;
  noFirst: number;
};

export type DemoSheetShape = {
  /** Whether the serving machine reads demo sheets: it words the title and the covered column truthfully. */
  machineReads: boolean;
  note: string;
  caveat: string | null;
  /** null: not measured yet. */
  measured: null | {
    /** Whether the base is jobs from the same stretch of time (the fair test), or every job with no sheet. */
    baseIsPeers: boolean;
    covered: { comparisons: number; jobs: number } | null;
    base: { comparisons: number; jobs: number } | null;
    /** Why the base is the same period: the line test over every comparison with no sheet, and over the recent ones alone. */
    era: { comparisons: number; allRate: string; recentRate: string } | null;
    rows: ComparedFigure[];
    typical: { base: string; covered: string } | null;
    waited: { days: number; covered: string; base: string; coveredComparisons: number; baseComparisons: number } | null;
    /** Comparisons on jobs with sheets on file that this comparison did not use. */
    unused: number;
    /** Comparisons that claim a sheet nobody can find: a fault, drawn as one. It must read 0. */
    unfound: number;
  };
};

/** One view on which the two spellings of the checklist's admission rule disagree: a fault, drawn as one. */
export type ChecklistDisagreement = { view: 'atLabel' | 'waited'; pairs: number; mirrorPairs: number; jobs: number; mirrorJobs: number };

export type ChecklistShape = {
  note: string;
  caveat: string | null;
  /** null: not measured yet. */
  measured: null | {
    figures: CohortFigures | null;
    census: null | { atLabel: { pairs: number; jobs: number } | null; waited: { pairs: number; jobs: number; days: number } | null };
    agreement: 'agree' | ChecklistDisagreement[] | null;
    waited: { days: number; rate: string; comparisons: number } | null;
    unused: number;
    unfound: number;
  };
};

/** Jobs with a demo sheet or a tagged checklist, counted once: its figures, and how many carry both (null: not measured). */
export type EitherShape = { figures: CohortFigures; overlap: { comparisons: number; jobs: number } | null };

export type LayerRow = {
  /** The engine's key (`derived`, `rulebook`, `learned`, `prior`), which picks the row's name and its one-line explanation; a key with no word is drawn as it came. */
  layer: string;
  lines: number;
  lineShare: { percent: string; share: number };
  had: { percent: string; matched: number };
  quantity: { percent: string; comparable: number };
  dollars: { percent: string; share: number; amount: string };
  estimates: number;
};

export type LayersShape = {
  rows: LayerRow[];
  totalLines: number | null;
  totalDollars: string | null;
  /** The lines whose quantity was read off the drying report's rooms, summed over the layers; 0 draws no sentence. */
  measuredLines: number;
  /** Code-required lines are worked out and held out of the scored estimate, and no row shows them. */
  heldOut: boolean;
  pin: { hit: number; scored: number; miss: number; unpinned: number } | null;
};

export type WorkTypeRow = {
  code: string;
  /** The category's plain name; null when the engine has none, and the code stands alone. */
  name: string | null;
  /** The machine really estimates this work type (its model serves it, or it matched a pick); the rest are drawn quiet. */
  signal: boolean;
  comparisons: number;
  picks: string;
  coverage: string;
  dollars: string;
  quantity: string;
  serve: 'model' | 'baseline' | 'none' | null;
};

/** The rows shown now, by comparisons down (the signal rows, or every one once all are asked for), and how many the fold holds back. */
export type WorkTypesShape = { rows: WorkTypeRow[]; more: number };

export type CalibrationShape = { floorPercent: number; agreement: string | null; matched: number; confident: number };

export type CorpusShape =
  | { available: false; reason: string | null }
  | {
    available: true;
    pairs: number | null;
    scoring: number | null;
    setAside: number | null;
    lines: number | null;
    /** A year, as written ("2021"): a tag, never a cutoff. */
    markerYear: string | null;
    epochs: { key: string; pairs: number; share: number }[];
    earliest: string | null;
    latest: string | null;
    leakClean: boolean;
  };

export type RecentJob = { id: string; customer: string | null; loss: string | null; date: string | null };

export type JobLine = {
  key: string;
  /** `UNCHANGED`, `QTY_CHANGED`, `ADDED`, `REMOVED`, or a word the engine adds, drawn raw. */
  status: string;
  workType: string;
  line: string;
  machineQty: string;
  /** The rooms a measured quantity was read from; null for a predicted one, which cites nothing. */
  measured: { rooms: string[] } | null;
  estimatorQty: string;
  /** The machine's amount; null draws the dash. `inferred`: it has no catalog price and is not in the machine's total. */
  machineAmount: string | null;
  inferred: boolean;
  estimatorAmount: string;
  confidence: string;
  /** The engine's key for where the line came from (`rulebook`, `derived`, `learned`, `prior`); null draws the dash. */
  source: string | null;
};

/** One job, line by line, in each state it can be in once a job is asked for. */
export type JobShape =
  | { state: 'reading' }
  /** The engine's 404: no shadow estimate frozen for this job. */
  | { state: 'notFrozen' }
  | { state: 'trouble'; trouble: AffectedAreasTrouble }
  /** A shadow estimate exists and nothing on file to score it against. */
  | { state: 'noComparison' }
  | {
    state: 'lines';
    picks: string | null;
    coverage: string | null;
    /** `dollars_covered`: the estimator's dollars carried by lines the machine also found. Never money collected. */
    dollars: string | null;
    matched: number;
    machineOnly: number;
    estimatorOnly: number;
    total: string | null;
    /** What the total leaves out: lines with no catalog price and what they are put at; `allPriced`; null when the shadow predates the ladder. */
    unpriced: { lines: number; gap: string } | 'allPriced' | null;
    /** Sorted: both had it, quantity differs, machine added, estimator only; then by category. */
    lines: JobLine[];
  };

export type FootnotesShape = { skipped: number; skippedNote: string; model: string; corpus: string; build: string };

export type ScoreboardShape = {
  headline: HeadlineShape;
  fidelity: FidelityRow[];
  behind: BehindShape;
  /** null: the engine sent no such block, and the card is not drawn. The same holds for each nullable section below. */
  measurements: MeasurementsShape | null;
  finalBill: FinalBillShape | null;
  demoSheet: DemoSheetShape | null;
  checklist: ChecklistShape | null;
  either: EitherShape | null;
  layers: LayersShape | null;
  workTypes: WorkTypesShape;
  calibration: CalibrationShape;
  corpus: CorpusShape;
  recentJobs: RecentJob[];
  footnotes: FootnotesShape;
};
