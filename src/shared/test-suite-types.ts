import type { CasesStats } from '@/shared/types';

/**
 * THE TEST SUITE'S WIRE: what the cases door prints for a case, listed and whole, and what `/api/test-suite` answers
 * with. Every word here is one of the door's own closed vocabularies: a reader prints it and derives none.
 */

/** The word a case reads now, as the cases door prints it. */
export type CaseWord = 'holding' | 'broken' | 'regressed' | 'not run' | "can't run" | 'draft';

/** The word of one run of a case's check. */
export type CaseRunWord = 'held' | 'broken' | 'cannot-run';

/** What started a run. */
export type CaseRunTrigger = 'written' | 'build' | 'nightly' | 'rerun' | 'hand';

/** One run of a case's check: when (ISO-8601 UTC), what started it, its word and what it saw. */
export type CaseCheck = { at: string; trigger: CaseRunTrigger; word: CaseRunWord; saw: string | null };

/** The board card a case belongs to, named for a person by its title. */
export type CaseCard = { board: string; card: string; title: string };

/** One case as `cases list --json` prints it. `feature` and `epic` are titles; `area` is null for a case with no file. */
export type CaseListed = { suite: string; repo: string; name: string; area: string | null; state: 'draft' | 'active'; word: CaseWord; sentence: string; writes: 'none' | 'live' | null; feature: string | null; epic: string | null; card: CaseCard | null; newest_run: CaseCheck | null };

/** One run in a case's history, with how it ended and how long it took. */
export type CaseRun = CaseCheck & { exit_code: number | null; duration_ms: number | null };

/** One triage ruling on a case. `cure` is true when the ruling launched a cure walk. */
export type CaseTriage = { at: string; cause: 'regression' | 'outdated' | 'flaky'; note: string; by: string; cure: boolean };

/** One case whole, as `cases show NAME --suite SUITE --json` prints it. */
export type CaseWhole = CaseListed & { created_at: string; file: string | null; protects: string[]; reason: string | null; runs: CaseRun[]; triage: CaseTriage[] };

/** Cases counted once each under the word they read. */
export type SuiteWordCounts = { cases: number; holding: number; broken: number; regressed: number; cant_run: number; not_run: number; draft: number };

/** `GET /api/test-suite`: every suite counted, with its areas, and the stats part or the sentence of the read that did not answer. */
export type TestSuiteSummary = { at: number; total: SuiteWordCounts; suites: Array<{ name: string; repo: string; counts: SuiteWordCounts; areas: Array<{ name: string | null; counts: SuiteWordCounts }> }>; stats: { ok: true; value: CasesStats } | { ok: false; error: string } };

/** What `GET /api/test-suite/cases` is asked, every part optional. */
export type SuiteQuery = { suite?: string; area?: string; word?: CaseWord | 'failing'; run?: CaseRunWord; trigger?: CaseRunTrigger; q?: string; order?: 'listed' | 'checked' };

/** One page of `GET /api/test-suite/cases`: `total` counts the rows the filters leave, before the page is cut. */
export type SuiteCasesPage = { at: number; total: number; offset: number; rows: CaseListed[] };
