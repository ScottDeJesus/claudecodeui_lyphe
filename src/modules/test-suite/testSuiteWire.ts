import { api, refusalSentence } from '@/shared/api';
import type { CaseListed, CaseRunTrigger, CaseRunWord, CaseWhole, CaseWord, SuiteCasesPage, SuiteQuery, TestSuiteSummary } from '@/shared/test-suite-types';

/**
 * THE THREE BODIES OF /api/test-suite, read where they enter the screen. The relay has already read the cases door field by
 * field (server/shared/cases-door.ts) and counted it; what is checked here is the shape the screen draws from, so an answer
 * from another build of the relay is said in one sentence instead of drawn half. A word outside the closed vocabularies is
 * such an answer: the screen prints the word the door printed and derives none.
 */

const CASE_WORDS: ReadonlySet<string> = new Set<CaseWord>(['holding', 'broken', 'regressed', 'not run', "can't run", 'draft']);
const RUN_WORDS: ReadonlySet<string> = new Set<CaseRunWord>(['held', 'broken', 'cannot-run']);
const TRIGGERS: ReadonlySet<string> = new Set<CaseRunTrigger>(['written', 'build', 'nightly', 'rerun', 'hand']);
const CAUSES: ReadonlySet<string> = new Set(['regression', 'outdated', 'flaky']);
const COUNT_KEYS = ['cases', 'holding', 'broken', 'regressed', 'cant_run', 'not_run', 'draft'] as const;

/** GET /api/test-suite: every suite counted; fresh asks the relay to read the door again first. */
export async function readSummary(fresh: boolean): Promise<TestSuiteSummary> {
  const body = await answerOf(await api.testSuite.summary(fresh), 'summary');
  if (!isSummary(body)) throw unreadable('summary');
  return body;
}

/** GET /api/test-suite/cases: one page of the rows the query leaves. */
export async function readCasesPage(query: SuiteQuery, offset: number, limit: number): Promise<SuiteCasesPage> {
  const body = await answerOf(await api.testSuite.cases(query, offset, limit), 'list of cases');
  if (!isCasesPage(body)) throw unreadable('list of cases');
  return body;
}

/** GET /api/test-suite/case: one case whole, its runs and its triage. */
export async function readCaseWhole(suite: string, name: string): Promise<CaseWhole> {
  const body = await answerOf(await api.testSuite.one(suite, name), 'case');
  if (!isCaseWhole(body)) throw unreadable('case');
  return body;
}

/** The sentence a failed read says: the server's own, or the network's. */
export function sentenceOfFailure(caught: unknown): string {
  return caught instanceof Error ? caught.message : String(caught);
}

async function answerOf(response: Response, what: string): Promise<unknown> {
  if (!response.ok) throw new Error((await refusalSentence(response)) ?? `The test suite's ${what} answered ${response.status}.`);
  try {
    return await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) throw unreadable(what);
    throw error;
  }
}

const unreadable = (what: string): Error => new Error(`The test suite's ${what} is not a body this screen can read.`);

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string';
const isTextOrNull = (value: unknown): value is string | null => value === null || typeof value === 'string';
const isNumberOrNull = (value: unknown): value is number | null => value === null || typeof value === 'number';
const isWordOf = (words: ReadonlySet<string>, value: unknown): boolean => isText(value) && words.has(value);

function isCheck(value: unknown): boolean {
  return isRecord(value) && isText(value.at) && isWordOf(TRIGGERS, value.trigger) && isWordOf(RUN_WORDS, value.word) && isTextOrNull(value.saw);
}

function isCaseListed(value: unknown): value is CaseListed {
  return isRecord(value)
    && isText(value.suite) && isText(value.repo) && isText(value.name) && isTextOrNull(value.area)
    && (value.state === 'draft' || value.state === 'active')
    && isWordOf(CASE_WORDS, value.word) && isText(value.sentence)
    && (value.writes === null || value.writes === 'none' || value.writes === 'live')
    && isTextOrNull(value.feature) && isTextOrNull(value.epic)
    && (value.card === null || (isRecord(value.card) && isText(value.card.title)))
    && (value.newest_run === null || isCheck(value.newest_run));
}

function isRun(value: unknown): boolean {
  return isCheck(value) && isRecord(value) && isNumberOrNull(value.exit_code) && isNumberOrNull(value.duration_ms);
}

function isTriage(value: unknown): boolean {
  return isRecord(value) && isText(value.at) && isWordOf(CAUSES, value.cause) && isText(value.note) && isText(value.by) && typeof value.cure === 'boolean';
}

function isCaseWhole(value: unknown): value is CaseWhole {
  if (!isRecord(value)) return false;
  // The whole case's own fields first: once the row reads as a CaseListed the checker no longer sees them.
  const wholeFieldsRead = isText(value.created_at) && isTextOrNull(value.file) && isTextOrNull(value.reason)
    && Array.isArray(value.protects) && value.protects.every(isText)
    && Array.isArray(value.runs) && value.runs.every(isRun)
    && Array.isArray(value.triage) && value.triage.every(isTriage);
  return wholeFieldsRead && isCaseListed(value);
}

function isCounts(value: unknown): boolean {
  return isRecord(value) && COUNT_KEYS.every((key) => typeof value[key] === 'number');
}

function isStatsPart(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (value.ok === false) return isText(value.error);
  return value.ok === true && isRecord(value.value) && isRecord(value.value.regressions)
    && Array.isArray(value.value.regressions.theirs) && Array.isArray(value.value.regressions.open)
    && Array.isArray(value.value.suites) && Array.isArray(value.value.by_day);
}

function isSuite(value: unknown): boolean {
  return isRecord(value) && isText(value.name) && isText(value.repo) && isCounts(value.counts)
    && Array.isArray(value.areas) && value.areas.every((area) => isRecord(area) && isTextOrNull(area.name) && isCounts(area.counts));
}

function isSummary(value: unknown): value is TestSuiteSummary {
  return isRecord(value) && typeof value.at === 'number' && isCounts(value.total)
    && Array.isArray(value.suites) && value.suites.every(isSuite) && isStatsPart(value.stats);
}

function isCasesPage(value: unknown): value is SuiteCasesPage {
  return isRecord(value) && typeof value.at === 'number' && typeof value.total === 'number' && typeof value.offset === 'number'
    && Array.isArray(value.rows) && value.rows.every(isCaseListed);
}
