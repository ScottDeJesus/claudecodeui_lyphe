import type { ScorecardAnalytics } from '../../../shared/analytics-types.js';

import { runVerbForJson } from './verb.js';
import type { VerbWords } from './verb.js';

const SCORECARD_WORDS: VerbWords = { verb: 'soul-scorecard', command: 'soul-scorecard' };

/**
 * The Soul scorecard section's reader: `soul-scorecard --days N` (~/.claude/scripts/soul-scorecard, which reads the chain
 * and soul files and calls no model) through `verb.ts`. Builds `left_out` key by key and carries the rows of `rows` and
 * `souls`, `weeks`, `trend` and `landings` as printed; computes nothing. A key of the wrong type is a sentence.
 */
export function createScorecardReader(bin: string): (days: number) => Promise<ScorecardAnalytics> {
  return async (days) => narrowAnswer(await runVerbForJson(bin, ['--days', String(days)], SCORECARD_WORDS));
}

type Answer = Record<string, unknown>;

function isRecord(value: unknown): value is Answer {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function misshapen(key: string): Error {
  return new Error(`soul-scorecard answered without ${key} of the type the screen reads`);
}

function recordAt(answer: Answer, key: string): Answer {
  const value = answer[key];
  if (!isRecord(value)) throw misshapen(key);
  return value;
}

function numberAt(answer: Answer, key: string): number {
  const value = answer[key];
  if (typeof value !== 'number') throw misshapen(key);
  return value;
}

/**
 * The rows under one key, carried as the verb printed them: the verb is the one statement of a row and the screen
 * narrows what it draws, so this is the reader's single unchecked step from "a list of objects" to the row type.
 */
function rowsAt<Row>(answer: Answer, key: string): Row[] {
  const value = answer[key];
  if (!Array.isArray(value) || !value.every(isRecord)) throw misshapen(key);
  return value as Row[];
}

function stringAt(answer: Answer, key: string): string {
  const value = answer[key];
  if (typeof value !== 'string') throw misshapen(key);
  return value;
}

function booleanAt(answer: Answer, key: string): boolean {
  const value = answer[key];
  if (typeof value !== 'boolean') throw misshapen(key);
  return value;
}

function leftOutOf(answer: Answer): ScorecardAnalytics['left_out'] {
  const leftOut = recordAt(answer, 'left_out');
  return {
    running: numberAt(leftOut, 'running'),
    no_review: numberAt(leftOut, 'no_review'),
    no_model: numberAt(leftOut, 'no_model'),
    unreadable: numberAt(leftOut, 'unreadable'),
  };
}

function narrowAnswer(answer: unknown): ScorecardAnalytics {
  if (!isRecord(answer)) throw new Error('soul-scorecard answered something other than one JSON object');
  return {
    days: numberAt(answer, 'days'),
    generated_at: numberAt(answer, 'generated_at'),
    since: numberAt(answer, 'since'),
    chains_seen: numberAt(answer, 'chains_seen'),
    counted: numberAt(answer, 'counted'),
    left_out: leftOutOf(answer),
    rows: rowsAt(answer, 'rows'),
    souls: rowsAt(answer, 'souls'),
    min_builds: numberAt(answer, 'min_builds'),
    limit: stringAt(answer, 'limit'),
    heals_known: booleanAt(answer, 'heals_known'),
    weeks: rowsAt(answer, 'weeks'),
    trend: rowsAt(answer, 'trend'),
    landings: rowsAt(answer, 'landings'),
  };
}
