import { CASE_WORDS, RUN_TRIGGERS, RUN_WORDS, type CaseListed, type CaseRunTrigger, type CaseRunWord, type CaseWord } from '@/shared/cases-door.js';

import type { SuiteReading } from './test-suite.reading.js';

/**
 * The test suite's reading, counted and cut for the routes. Every count is of the word the door printed; nothing here
 * derives a case's word (the door derives it from its rows at every read, `hooks/cases/__init__.py`).
 */

export type SuiteWordCounts = { cases: number; holding: number; broken: number; regressed: number; cant_run: number; not_run: number; draft: number };

export type TestSuiteSummary = {
  at: number;
  total: SuiteWordCounts;
  suites: Array<{ name: string; repo: string; counts: SuiteWordCounts; areas: Array<{ name: string | null; counts: SuiteWordCounts }> }>;
  stats: SuiteReading['stats'];
};

export type SuiteQuery = {
  suite?: string;
  /** An area's name; null (sent as an empty area=) is the cases with no area, as the summary counts them. */
  area?: string | null;
  word?: CaseWord | 'failing';
  run?: CaseRunWord;
  trigger?: CaseRunTrigger;
  q?: string;
  order?: 'listed' | 'checked';
};

export type Refusal = { refused: string };

const Q_MAX_CHARS = 200;
const LIMIT_DEFAULT = 50;
const LIMIT_MAX = 200;
const OFFSET_MAX = 999_999_999;
const FAILING_WORDS: readonly CaseWord[] = ['broken', 'regressed', "can't run"];
const QUERY_WORDS: readonly (CaseWord | 'failing')[] = [...CASE_WORDS, 'failing'];
const ORDERS: readonly NonNullable<SuiteQuery['order']>[] = ['listed', 'checked'];
const COUNT_KEY: Record<CaseWord, Exclude<keyof SuiteWordCounts, 'cases'>> = {
  holding: 'holding',
  broken: 'broken',
  regressed: 'regressed',
  'not run': 'not_run',
  "can't run": 'cant_run',
  draft: 'draft',
};

/** The reading counted by word: in all, per suite in the order the list first names it, per area by name with no area last. */
export function summarize(reading: SuiteReading): TestSuiteSummary {
  const total = emptyCounts();
  const suites = new Map<string, { repo: string; counts: SuiteWordCounts; areas: Map<string | null, SuiteWordCounts> }>();
  for (const row of reading.cases) {
    let suite = suites.get(row.suite);
    if (suite === undefined) {
      suite = { repo: row.repo, counts: emptyCounts(), areas: new Map() };
      suites.set(row.suite, suite);
    }
    let area = suite.areas.get(row.area);
    if (area === undefined) {
      area = emptyCounts();
      suite.areas.set(row.area, area);
    }
    for (const counts of [total, suite.counts, area]) countInto(counts, row.word);
  }
  return {
    at: reading.at,
    total,
    suites: [...suites].map(([name, suite]) => ({
      name,
      repo: suite.repo,
      counts: suite.counts,
      areas: [...suite.areas].map(([areaName, counts]) => ({ name: areaName, counts })).sort(byAreaName),
    })),
    stats: reading.stats,
  };
}

/** The /cases query read against its closed vocabulary; the first value outside it is refused in a sentence naming it. */
export function readQuery(values: Record<string, unknown>): SuiteQuery | Refusal {
  const suite = textOf(values, 'suite');
  if (isRefusal(suite)) return suite;
  const area = values.area === '' ? null : textOf(values, 'area');
  if (isRefusal(area)) return area;
  if (area !== undefined && suite === undefined) return { refused: 'the area parameter is read only beside suite' };
  const word = wordOf(values, 'word', QUERY_WORDS);
  if (isRefusal(word)) return word;
  const run = wordOf(values, 'run', RUN_WORDS);
  if (isRefusal(run)) return run;
  const trigger = wordOf(values, 'trigger', RUN_TRIGGERS);
  if (isRefusal(trigger)) return trigger;
  const q = textOf(values, 'q');
  if (isRefusal(q)) return q;
  if (q !== undefined && q.length > Q_MAX_CHARS) return { refused: `the q parameter is at most ${Q_MAX_CHARS} characters` };
  const order = wordOf(values, 'order', ORDERS);
  if (isRefusal(order)) return order;
  return { suite, area, word, run, trigger, q, order };
}

/** The page asked for: offset 0 and up (default 0), limit 1 to 200 (default 50). */
export function readPaging(values: Record<string, unknown>): { offset: number; limit: number } | Refusal {
  const offset = countOf(values, 'offset', 0, 0, OFFSET_MAX);
  if (isRefusal(offset)) return offset;
  const limit = countOf(values, 'limit', LIMIT_DEFAULT, 1, LIMIT_MAX);
  if (isRefusal(limit)) return limit;
  return { offset, limit };
}

/** The rows the query leaves, in its order, cut to the page; total counts them before the cut. */
export function page(cases: CaseListed[], query: SuiteQuery, offset: number, limit: number): { total: number; rows: CaseListed[] } {
  const needle = query.q?.toLowerCase();
  const kept = cases.filter((row) => matches(row, query, needle));
  const ordered = query.order === 'checked' ? [...kept].sort(newestCheckFirst) : kept;
  return { total: ordered.length, rows: ordered.slice(offset, offset + limit) };
}

function matches(row: CaseListed, query: SuiteQuery, needle: string | undefined): boolean {
  if (query.suite !== undefined && row.suite !== query.suite) return false;
  if (query.area !== undefined && row.area !== query.area) return false;
  if (query.word === 'failing' && !FAILING_WORDS.includes(row.word)) return false;
  if (query.word !== undefined && query.word !== 'failing' && row.word !== query.word) return false;
  if (query.run !== undefined && row.newest_run?.word !== query.run) return false;
  if (query.trigger !== undefined && row.newest_run?.trigger !== query.trigger) return false;
  if (needle === undefined) return true;
  return [row.name, row.sentence, row.newest_run?.saw ?? ''].some((text) => text.toLowerCase().includes(needle));
}

/** Newest check first; a case never run (or with a time that does not parse) after every case that was. */
function newestCheckFirst(left: CaseListed, right: CaseListed): number {
  const leftAt = checkedAt(left);
  const rightAt = checkedAt(right);
  if (leftAt === rightAt) return 0;
  if (leftAt === null) return 1;
  if (rightAt === null) return -1;
  return rightAt - leftAt;
}

function checkedAt(row: CaseListed): number | null {
  if (row.newest_run === null) return null;
  const at = Date.parse(row.newest_run.at);
  return Number.isNaN(at) ? null : at;
}

function byAreaName(left: { name: string | null }, right: { name: string | null }): number {
  if (left.name === right.name) return 0;
  if (left.name === null) return 1;
  if (right.name === null) return -1;
  return left.name.localeCompare(right.name);
}

function emptyCounts(): SuiteWordCounts {
  return { cases: 0, holding: 0, broken: 0, regressed: 0, cant_run: 0, not_run: 0, draft: 0 };
}

function countInto(counts: SuiteWordCounts, word: CaseWord): void {
  counts.cases += 1;
  counts[COUNT_KEY[word]] += 1;
}

function isRefusal<T>(part: T | Refusal): part is Refusal {
  return typeof part === 'object' && part !== null && 'refused' in part;
}

function textOf(values: Record<string, unknown>, key: string): string | undefined | Refusal {
  const raw = values[key];
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string') return { refused: `the ${key} parameter must be given once, as text` };
  if (raw === '') return { refused: `the ${key} parameter is empty` };
  return raw;
}

function wordOf<T extends string>(values: Record<string, unknown>, key: string, words: readonly T[]): T | undefined | Refusal {
  const raw = textOf(values, key);
  if (raw === undefined || isRefusal(raw)) return raw;
  const found = words.find((word) => word === raw);
  return found ?? { refused: `the ${key} parameter is one of: ${words.join(', ')}` };
}

function countOf(values: Record<string, unknown>, key: string, fallback: number, min: number, max: number): number | Refusal {
  const raw = values[key];
  if (raw === undefined) return fallback;
  if (typeof raw !== 'string' || !/^\d{1,9}$/.test(raw)) return { refused: `the ${key} parameter must be a whole number` };
  const value = Number(raw);
  if (value < min || value > max) return { refused: `the ${key} parameter must be from ${min} to ${max}` };
  return value;
}
