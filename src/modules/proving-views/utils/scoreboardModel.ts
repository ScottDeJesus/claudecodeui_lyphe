import type {
  BehindShape, CalibrationShape, ChecklistDisagreement, ChecklistShape, CohortFigures, ComparedFigure, CorpusShape, DemoSheetShape, EitherShape,
  FidelityRow, FinalBillShape, HeadlineShape, JobLine, JobShape, LayersShape, MeasurementsShape, ScoreboardShape, ScoreboardTest,
  ScoreboardWhose, ScoreboardWindow, WorkTypeRow, WorkTypesShape,
} from '@/modules/proving-views/shadow-scoreboard/scoreboardShapes';
import type {
  Accuracy, ByClass, ByWindow, ChecklistCohort, CohortMembership, FamilyOrderRow, FamilyScore, LayerRow, Scoreboard, ScoreboardJob, ScoreboardLine,
} from '@/shared/shadow-scoreboard-types';
import type { AffectedAreasTrouble, Tone } from '@/shared/types';

/**
 * EVERY SUM THE SHADOW SCOREBOARD'S BROWSER MAKES, and the only place one is made: the engine's payload, the two switches and the
 * work-type fold in, a `ScoreboardShape` out; one job's answer in, a `JobShape` out. Each rule is the standalone page's
 * (`cerberus/static/pages/shadow_scoreboard*.js`), named once here so the screens never sum, round or pick a tone.
 *
 * Used by the proving-views module's `ShadowScoreboardView`.
 */

/** The engine's rule when it sends none: nine comparisons in ten, within 10 % of the total, 90 % of the lines. */
const DEFAULT_RULE = { goal: 0.9, dollar_tolerance: 0.1, line_coverage_floor: 0.9 };
/** At or above half the headline is drawn quiet rather than as a warning. */
const HALFWAY = 0.5;
/** The machine's total over the estimator's: above this it estimates high, below the other low. */
const RATIO_HIGH = 1.05;
const RATIO_LOW = 0.95;
/** A move smaller than this, in percentage points, is drawn as no move. */
const NEUTRAL_POINTS = 0.005;
const DEFAULT_CONFIDENCE_FLOOR = 0.8;
const DEFAULT_WIDEN_DAYS = 7;
/** The two ways of measuring, always drawn (a zero says "so far"); any other the engine reports follows them. */
const FIDELITY_FIRST = ['last_sync_proxy', 'first_ingest_frozen'];
/** The job's lines: both had it, quantity differs, machine added, estimator only; a word the engine adds goes last. */
const STATUS_RANK: Record<string, number> = { UNCHANGED: 0, QTY_CHANGED: 1, ADDED: 2, REMOVED: 3 };
const UNRANKED = 9;
const SERVES = ['model', 'baseline', 'none'] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DASH = '—';

export function scoreboardShapeOf(board: Scoreboard, timeWindow: ScoreboardWindow, whose: ScoreboardWhose, showAllWorkTypes: boolean): ScoreboardShape {
  const accuracy = board.windows[timeWindow]?.accuracy[whose] ?? null;
  return {
    headline: headlineOf(board, accuracy),
    fidelity: fidelityOf(board),
    behind: behindOf(board, accuracy),
    measurements: measurementsOf(board, accuracy, timeWindow, whose),
    finalBill: finalBillOf(board, whose),
    demoSheet: demoSheetOf(board, whose),
    checklist: checklistOf(board, whose),
    either: eitherOf(board.checklist_cohort, whose),
    layers: layersOf(board),
    workTypes: workTypesOf(board, timeWindow, whose, showAllWorkTypes),
    calibration: calibrationOf(board, timeWindow, whose),
    corpus: corpusOf(board),
    recentJobs: board.recent_jobs.map((job) => ({ id: job.job_id, customer: job.customer_name, loss: job.loss_type, date: job.label_date })),
    footnotes: {
      skipped: board.sentinels?.count ?? 0,
      skippedNote: board.sentinels?.note ?? '',
      model: board.model_version || '?',
      corpus: board.corpus_version || '?',
      build: board.generation_version || '?',
    },
  };
}

/** One job's read as the screen draws it: the engine's 404 is "not frozen", any other failure is trouble. */
export function jobShapeOf(read: { value: ScoreboardJob | null; trouble: AffectedAreasTrouble | null }, familyOrder: FamilyOrderRow[]): JobShape {
  if (read.trouble === 'gone') return { state: 'notFrozen' };
  if (read.trouble !== null) return { state: 'trouble', trouble: read.trouble };
  if (read.value === null) return { state: 'reading' };
  const { diff, shadow } = read.value;
  if (diff === null) return { state: 'noComparison' };
  const names = new Map(familyOrder.map((row) => [row.family, row.plain_name]));
  return {
    state: 'lines',
    picks: percent(diff.picks_matched),
    coverage: percent(diff.coverage_found),
    dollars: percent(diff.dollars_covered),
    matched: diff.n_matched,
    machineOnly: diff.n_added,
    estimatorOnly: diff.n_removed,
    total: money(shadow.estimated_total),
    unpriced: unpricedOf(shadow),
    lines: sortJobLines(read.value.lines).map((line, index) => jobLineOf(line, index, names)),
  };
}

/** A typed job id, trimmed and lower-cased; null when it is no uuid, and then nothing is sent. */
export function jobIdOf(text: string): string | null {
  const id = text.trim().toLowerCase();
  return UUID.test(id) ? id : null;
}

/** The goal, the engine's or nine in ten. */
export const scoreboardGoal = (board: Scoreboard): number => finite(board.accuracy_rule?.goal, DEFAULT_RULE.goal);

/** At or above the goal; at or above half; below. A share not yet measured is drawn quiet. */
export function headlineTone(share: number | null, goal: number): HeadlineShape['tone'] {
  if (share === null || share >= goal) return share === null ? 'neutral' : 'positive';
  return share >= HALFWAY ? 'neutral' : 'warn';
}

/** Two decimals under 1 % (where one would hide a real move), else one; zero stays "0.0%". */
export function percentFine(share: number | null | undefined): string | null {
  if (share === null || share === undefined) return null;
  const points = share * 100;
  return (points > 0 && points < 1 ? points.toFixed(2) : points.toFixed(1)) + '%';
}

export function ratioWords(ratio: number): NonNullable<BehindShape['ratio']> {
  if (ratio > RATIO_HIGH) return { way: 'high', times: ratio.toFixed(1) };
  return { way: ratio < RATIO_LOW ? 'low' : 'close', times: ratio.toFixed(2) };
}

/** How `other` stands against `base` in percentage points, never as a relative change. */
export function deltaPill(base: number | null | undefined, other: number | null | undefined): ComparedFigure['delta'] {
  if (base === null || base === undefined || other === null || other === undefined) return null;
  const points = (other - base) * 100;
  const tone: Tone = Math.abs(points) < NEUTRAL_POINTS ? 'neutral' : points > 0 ? 'positive' : 'warn';
  return { points: (points > 0 ? '+' : '') + points.toFixed(2), tone };
}

/** A work type the machine really estimates: its learned model serves it, or it matched a pick. */
export const isSignalWorkType = (meta: FamilyOrderRow | undefined, score: FamilyScore): boolean => meta?.serve === 'model' || (score.picks_matched ?? 0) > 0;

/** The demo sheet's fair test: jobs from the same stretch of time when there are any, else every job with no sheet. */
export const cohortBaseline = (peers: Accuracy | null, uncovered: Accuracy | null): Accuracy | null => (peers?.comparisons_scored ? peers : uncovered);

/** What the machine puts its unpriced lines at, beyond the total it shows; null when the shadow predates the ladder. */
export function unpricedGap(shadow: ScoreboardJob['shadow']): number | null {
  if (shadow.inferred_total === null || shadow.priced_total === null) return null;
  return shadow.inferred_total - shadow.priced_total;
}

/** The lines whose quantity was read off the drying report's rooms, over every layer. */
export const measuredLineCount = (layers: LayerRow[]): number => layers.reduce((sum, row) => sum + (row.measured_qty || 0), 0);

export function sortJobLines(lines: ScoreboardLine[]): ScoreboardLine[] {
  const rank = (status: string) => STATUS_RANK[status] ?? UNRANKED;
  return [...lines].sort((a, b) => rank(a.status) - rank(b.status) || String(a.category).localeCompare(String(b.category)));
}

function headlineOf(board: Scoreboard, accuracy: Accuracy | null): HeadlineShape {
  const goal = scoreboardGoal(board);
  const share = accuracy?.accuracy ?? null;
  return {
    percent: percentFine(share),
    tone: headlineTone(share, goal),
    fill: share === null ? null : Math.min(share * 100, 100),
    goalPercent: Math.round(goal * 100),
    accurate: accuracy?.accurate_comparisons ?? 0,
    scored: accuracy?.comparisons_scored ?? 0,
    ...rulePercents(board),
    jobs: accuracy?.jobs_distinct ?? null,
  };
}

function fidelityOf(board: Scoreboard): FidelityRow[] {
  const split = board.fidelity_split ?? {};
  const keys = [...FIDELITY_FIRST, ...Object.keys(split).filter((key) => !FIDELITY_FIRST.includes(key))];
  return keys.map((key) => {
    const bucket = split[key];
    const comparisons = bucket?.comparisons_scored ?? bucket?.jobs_scored ?? 0;
    return { key, comparisons, accurate: comparisons > 0 ? percentFine(bucket?.accuracy) : null };
  });
}

function behindOf(board: Scoreboard, accuracy: Accuracy | null): BehindShape {
  const ratio = accuracy?.median_signed_ratio ?? null;
  const uplift = accuracy?.amount_ladder?.inferred_uplift_sum ?? null;
  return {
    ...rulePercents(board),
    scored: accuracy?.comparisons_scored ?? 0,
    lines: { rate: percentFine(accuracy?.line_ok_rate), found: accuracy?.line_ok_comparisons ?? 0 },
    dollars: { rate: percentFine(accuracy?.dollar_ok_rate), landed: accuracy?.dollar_ok_comparisons ?? 0 },
    typicallyOff: money(accuracy?.median_abs_dollar_deviation),
    basis: accuracy?.median_basis_comparisons ?? null,
    unpriced: accuracy?.unpriced?.comparisons_with_unpriced_lines ?? 0,
    noTotal: accuracy?.unpriced?.comparisons_null_total ?? 0,
    unpricedLineShare: percentFine(accuracy?.unpriced?.share_of_lines),
    uplift: uplift ? money(uplift) : null,
    ratio: ratio === null ? null : ratioWords(ratio),
  };
}

function measurementsOf(board: Scoreboard, base: Accuracy | null, timeWindow: ScoreboardWindow, whose: ScoreboardWhose): MeasurementsShape | null {
  const block = board.with_measurements;
  if (!block) return null;
  const coverage = block.coverage;
  const said = { note: block.note ?? '', caveat: block.caveat ?? null, days: block.widen_days };
  if (!block.available) return { ...said, scored: null, run: coverage?.available ? { done: coverage.plus7d ?? 0, of: coverage.pairs ?? 0 } : null };
  const waited = block.windows?.[timeWindow]?.[whose] ?? null;
  const typicalBase = money(base?.median_abs_dollar_deviation);
  const typicalOther = money(waited?.median_abs_dollar_deviation);
  return {
    ...said,
    run: null,
    scored: {
      rows: comparedRows(base, waited),
      typical: typicalBase !== null && typicalOther !== null ? { base: typicalBase, other: typicalOther } : null,
      counts: base && waited ? { base: base.comparisons_scored, other: waited.comparisons_scored } : null,
      notRun: coverage?.available ? (coverage.at_label_only ?? 0) : 0,
    },
  };
}

function finalBillOf(board: Scoreboard, whose: ScoreboardWhose): FinalBillShape | null {
  const block = board.final_estimate;
  if (!block?.available) return null;
  const scored = block.by_class[whose] ?? block.by_class.overall ?? null;
  const first = scored?.first_write ?? null;
  const final = scored?.final_bill ?? null;
  const firstRatio = first?.median_signed_ratio ?? null;
  const finalRatio = final?.median_signed_ratio ?? null;
  return {
    note: block.note ?? '',
    rows: comparedRows(first, final),
    ratio: firstRatio !== null && finalRatio !== null ? { first: firstRatio.toFixed(2), final: finalRatio.toFixed(2) } : null,
    supplemented: scored && scored.jobs_with_supplement !== null && scored.jobs_scored ? { jobs: scored.jobs_with_supplement, of: scored.jobs_scored } : null,
    nothingComparable: block.excluded?.first_project_unscoreable ?? 0,
    noFirst: block.excluded?.no_first_project ?? 0,
  };
}

function demoSheetOf(board: Scoreboard, whose: ScoreboardWhose): DemoSheetShape | null {
  const block = board.demosheet_cohort;
  if (!block) return null;
  const said = { machineReads: block.machine_reads_demo, note: block.note ?? '', caveat: block.caveat ?? null };
  if (!block.available) return { ...said, measured: null };
  const atLabel = block.views?.at_label;
  const covered = allTime(atLabel?.covered, whose);
  const uncovered = allTime(atLabel?.uncovered, whose);
  const peers = allTime(atLabel?.era_peers, whose);
  const base = cohortBaseline(peers, uncovered);
  const waitedCovered = allTime(block.views?.plus7d?.covered, whose);
  const waitedBase = cohortBaseline(allTime(block.views?.plus7d?.era_peers, whose), allTime(block.views?.plus7d?.uncovered, whose));
  const typicalBase = money(base?.median_abs_dollar_deviation);
  const typicalCovered = money(covered?.median_abs_dollar_deviation);
  const eraAll = percentFine(uncovered?.line_ok_rate);
  const eraRecent = percentFine(peers?.line_ok_rate);
  const waitedCoveredRate = percentFine(waitedCovered?.accuracy);
  const waitedBaseRate = percentFine(waitedBase?.accuracy);
  return {
    ...said,
    measured: {
      baseIsPeers: base !== null && base === peers,
      covered: covered && { comparisons: covered.comparisons_scored, jobs: covered.jobs_distinct },
      base: base && { comparisons: base.comparisons_scored, jobs: base.jobs_distinct },
      era: peers?.comparisons_scored && uncovered && eraAll !== null && eraRecent !== null ? { comparisons: uncovered.comparisons_scored, allRate: eraAll, recentRate: eraRecent } : null,
      rows: comparedRows(base, covered),
      typical: typicalBase !== null && typicalCovered !== null ? { base: typicalBase, covered: typicalCovered } : null,
      waited: waitedCovered && waitedBase && waitedCoveredRate !== null && waitedBaseRate !== null
        ? { days: widenDays(board), covered: waitedCoveredRate, base: waitedBaseRate, coveredComparisons: waitedCovered.comparisons_scored, baseComparisons: waitedBase.comparisons_scored }
        : null,
      ...witnessOf(block.membership),
    },
  };
}

function checklistOf(board: Scoreboard, whose: ScoreboardWhose): ChecklistShape | null {
  const block = board.checklist_cohort;
  if (!block) return null;
  const said = { note: block.note ?? '', caveat: block.caveat ?? null };
  if (!block.available) return { ...said, measured: null };
  const checklist = allTime(block.views?.at_label?.checklist, whose);
  const waited = allTime(block.views?.plus7d?.checklist, whose);
  const days = widenDays(board);
  const census = block.census?.available ? block.census : null;
  const atLabel = census?.at_label?.pairs != null ? { pairs: census.at_label.pairs, jobs: census.at_label.jobs ?? 0 } : null;
  const plus = census?.plus7d?.pairs != null ? { pairs: census.plus7d.pairs, jobs: census.plus7d.jobs ?? 0, days } : null;
  return {
    ...said,
    measured: {
      figures: checklist && figuresOf(checklist),
      census: atLabel || plus ? { atLabel, waited: plus } : null,
      agreement: agreementOf(census),
      waited: waited && { days, rate: percentFine(waited.accuracy) ?? DASH, comparisons: waited.comparisons_scored },
      ...witnessOf(block.membership),
    },
  };
}

function eitherOf(block: ChecklistCohort | undefined, whose: ScoreboardWhose): EitherShape | null {
  if (!block?.available) return null;
  const union = allTime(block.views?.at_label?.evidence_covered, whose);
  if (!union?.comparisons_scored) return null;
  const measured = block.views?.at_label?.overlap?.measured;
  return {
    figures: figuresOf(union),
    overlap: measured?.comparisons != null ? { comparisons: measured.comparisons, jobs: measured.jobs ?? 0 } : null,
  };
}

/** The two spellings of the checklist's admission rule, per view: 'agree', the views they part on, or null when unjudged. */
function agreementOf(census: ChecklistCohort['census'] | null): NonNullable<ChecklistShape['measured']>['agreement'] {
  const views = ([['atLabel', census?.at_label], ['waited', census?.plus7d]] as const).filter(([, view]) => view?.agrees != null);
  if (views.length === 0) return null;
  const parted: ChecklistDisagreement[] = views.filter(([, view]) => view?.agrees === false).map(([name, view]) => ({
    view: name, pairs: view?.pairs ?? 0, mirrorPairs: view?.mirror_pairs ?? 0, jobs: view?.jobs ?? 0, mirrorJobs: view?.mirror_jobs ?? 0,
  }));
  return parted.length === 0 ? 'agree' : parted;
}

function layersOf(board: Scoreboard): LayersShape | null {
  const block = board.layers;
  if (!block?.available || block.layers.length === 0) return null;
  const pin = block.prior_pin;
  return {
    rows: block.layers.map((row) => ({
      layer: row.layer,
      lines: row.committed,
      lineShare: { percent: cell(percent(row.line_share)), share: row.line_share ?? 0 },
      had: { percent: cell(percent(row.precision)), matched: row.matched },
      quantity: { percent: cell(percent(row.qty_within_10)), comparable: row.banded ?? 0 },
      dollars: { percent: cell(percent(row.dollar_share)), share: row.dollar_share ?? 0, amount: cell(money(row.dollars)) },
      estimates: row.comparisons ?? 0,
    })),
    totalLines: block.total_committed || null,
    totalDollars: block.total_dollars ? money(block.total_dollars) : null,
    measuredLines: measuredLineCount(block.layers),
    heldOut: block.derived_held_out === true && !block.layers.some((row) => row.layer === 'derived' && row.committed > 0),
    pin: pin?.available ? { hit: pin.hit, scored: pin.scored, miss: pin.miss, unpinned: pin.unpinned } : null,
  };
}

function workTypesOf(board: Scoreboard, timeWindow: ScoreboardWindow, whose: ScoreboardWhose, showAll: boolean): WorkTypesShape {
  const meta = new Map(board.family_order.map((row) => [row.family, row]));
  const scored = Object.entries(board.windows[timeWindow]?.families ?? {})
    .flatMap(([code, byClass]) => {
      const score = byClass[whose];
      return score ? [{ code, score, signal: isSignalWorkType(meta.get(code), score) }] : [];
    })
    .sort((a, b) => (b.score.jobs_scored || 0) - (a.score.jobs_scored || 0));
  const shown = showAll ? scored : scored.filter((row) => row.signal);
  return {
    rows: shown.map(({ code, score, signal }): WorkTypeRow => ({
      code,
      name: meta.get(code)?.plain_name || null,
      signal,
      comparisons: score.jobs_scored,
      picks: cell(percent(score.picks_matched)),
      coverage: cell(percent(score.coverage_found)),
      dollars: cell(percent(score.dollars_covered)),
      quantity: cell(percent(score.quantity_accuracy)),
      serve: SERVES.find((serve) => serve === meta.get(code)?.serve) ?? null,
    })),
    more: showAll ? 0 : scored.length - shown.length,
  };
}

function calibrationOf(board: Scoreboard, timeWindow: ScoreboardWindow, whose: ScoreboardWhose): CalibrationShape {
  const agreement = board.windows[timeWindow]?.agreement[whose];
  return {
    floorPercent: Math.round(finite(board.confidence_floor, DEFAULT_CONFIDENCE_FLOOR) * 100),
    agreement: percent(agreement?.agreement),
    matched: agreement?.matched_picks ?? 0,
    confident: agreement?.confident_picks ?? 0,
  };
}

function corpusOf(board: Scoreboard): CorpusShape {
  const corpus = board.corpus;
  if (!corpus?.available) return { available: false, reason: corpus?.reason ?? null };
  const summary = corpus.summary;
  const epochs = corpus.coverage_by_epoch ?? [];
  const pairsInEpochs = epochs.reduce((sum, epoch) => sum + epoch.pairs, 0);
  const marker = corpus.ruby_era_boundary_year;
  return {
    available: true,
    pairs: summary?.pairs ?? null,
    scoring: summary?.non_excluded ?? null,
    setAside: summary?.excluded ?? null,
    lines: summary?.label_lines ?? null,
    markerYear: marker === null || marker === undefined ? null : String(marker),
    epochs: epochs.map((epoch) => ({ key: epoch.evidence_epoch, pairs: epoch.pairs, share: pairsInEpochs > 0 ? epoch.pairs / pairsInEpochs : 0 })),
    earliest: summary?.earliest ?? null,
    latest: summary?.latest ?? null,
    leakClean: corpus.leak_detector_ok === true,
  };
}

function jobLineOf(line: ScoreboardLine, index: number, names: Map<string, string | null>): JobLine {
  const code = (line.category || '') + '/' + (line.selector || '');
  const priced = money(line.shadow_extended);
  const rooms = (line.quantity_source?.rooms ?? []).flatMap((room) => (room.room ? [room.room] : []));
  return {
    key: code + '#' + index,
    status: line.status,
    workType: names.get(line.category) || line.category || DASH,
    line: code,
    machineQty: quantity(line.shadow_qty),
    measured: line.quantity_confidence === 'measured' ? { rooms } : null,
    estimatorQty: quantity(line.label_qty),
    machineAmount: priced ?? money(line.inferred_amount),
    inferred: priced === null && line.inferred_amount != null,
    estimatorAmount: cell(money(line.label_rcv)),
    confidence: cell(percent(line.confidence)),
    source: line.provenance_layer,
  };
}

function unpricedOf(shadow: ScoreboardJob['shadow']): Extract<JobShape, { state: 'lines' }>['unpriced'] {
  const gap = unpricedGap(shadow);
  if (gap === null) return null;
  return gap > 0 ? { lines: shadow.unpriced_line_count ?? 0, gap: cell(money(gap)) } : 'allPriced';
}

type Rates = { accuracy: number | null; line_ok_rate: number | null; dollar_ok_rate: number | null };
function comparedRows(base: Rates | null, other: Rates | null): ComparedFigure[] {
  const row = (test: ScoreboardTest, key: keyof Rates): ComparedFigure => {
    const [baseText, otherText] = comparedPair(base?.[key] ?? null, other?.[key] ?? null);
    return { test, base: baseText, other: otherText, delta: deltaPill(base?.[key], other?.[key]) };
  };
  return [row('estimate', 'accuracy'), row('lines', 'line_ok_rate'), row('dollars', 'dollar_ok_rate')];
}

/** Both sides at the one precision (1, 2 or 3 places) at which they differ, never under the pill's two when the move is under 0.1 point. */
function comparedPair(base: number | null, other: number | null): [string | null, string | null] {
  if (base === null || other === null) return [percentFine(base), percentFine(other)];
  let places = Math.abs((other - base) * 100) < 0.1 ? 2 : 1;
  while (places < 3 && (base * 100).toFixed(places) === (other * 100).toFixed(places)) places += 1;
  return [(base * 100).toFixed(places) + '%', (other * 100).toFixed(places) + '%'];
}

function figuresOf(accuracy: Accuracy): CohortFigures {
  return {
    comparisons: accuracy.comparisons_scored,
    jobs: accuracy.jobs_distinct,
    estimate: percentFine(accuracy.accuracy),
    lines: percentFine(accuracy.line_ok_rate),
    dollars: percentFine(accuracy.dollar_ok_rate),
  };
}

function witnessOf(membership: CohortMembership | undefined): { unused: number; unfound: number } {
  const atLabel = membership?.available ? membership.at_label : undefined;
  return { unused: atLabel?.recompute_only ?? 0, unfound: atLabel?.stamped_only ?? 0 };
}

function rulePercents(board: Scoreboard): { dollarPercent: number; linePercent: number } {
  return {
    dollarPercent: Math.round(finite(board.accuracy_rule?.dollar_tolerance, DEFAULT_RULE.dollar_tolerance) * 100),
    linePercent: Math.round(finite(board.accuracy_rule?.line_coverage_floor, DEFAULT_RULE.line_coverage_floor) * 100),
  };
}

const allTime = (byWindow: ByWindow<ByClass<Accuracy>> | undefined, whose: ScoreboardWhose): Accuracy | null => byWindow?.all?.[whose] ?? null;
const widenDays = (board: Scoreboard): number => board.with_measurements?.widen_days || DEFAULT_WIDEN_DAYS;
const finite = (value: number | null | undefined, fallback: number): number => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const percent = (share: number | null | undefined): string | null => (share === null || share === undefined ? null : (share * 100).toFixed(1) + '%');
const money = (amount: number | null | undefined): string | null => (amount === null || amount === undefined ? null : '$' + amount.toLocaleString(undefined, { maximumFractionDigits: 0 }));
const quantity = (amount: number | null): string => (amount === null ? DASH : amount.toLocaleString(undefined, { maximumFractionDigits: 2 }));
const cell = (text: string | null): string => text ?? DASH;
