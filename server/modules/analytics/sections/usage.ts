import type { UsageAnalytics } from '../../../shared/analytics-types.js';

import { runVerbForJson } from './verb.js';
import type { VerbWords } from './verb.js';

const USAGE_WORDS: VerbWords = { verb: 'skill-usage', command: 'skill-usage' };

/**
 * The Skill and guard usage section's reader: `skill-usage --days N` (~/.claude/scripts/skill-usage, which counts the
 * house's own load and guard logs and calls no model) through `verb.ts`. Builds the dates, the whole-window flag and
 * `stale` key by key and carries the rows as printed; computes nothing. A key of the wrong type is a sentence.
 */
export function createUsageReader(bin: string): (days: number) => Promise<UsageAnalytics> {
  return async (days) => narrowAnswer(await runVerbForJson(bin, ['--days', String(days)], USAGE_WORDS));
}

type Answer = Record<string, unknown>;

function isRecord(value: unknown): value is Answer {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function misshapen(key: string): Error {
  return new Error(`skill-usage answered without ${key} of the type the screen reads`);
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

function dayAt(answer: Answer, key: string): string | null {
  const value = answer[key];
  if (value !== null && typeof value !== 'string') throw misshapen(key);
  return value;
}

function staleOf(answer: Answer): UsageAnalytics['stale'] {
  const stale = recordAt(answer, 'stale');
  return { skills: stale.skills === null ? null : rowsAt(stale, 'skills'), guards: stale.guards === null ? null : rowsAt(stale, 'guards') };
}

function narrowAnswer(answer: unknown): UsageAnalytics {
  if (!isRecord(answer)) throw new Error('skill-usage answered something other than one JSON object');
  const whole = answer.skills_whole;
  if (typeof whole !== 'boolean') throw misshapen('skills_whole');
  const guardsWhole = answer.guards_whole;
  if (typeof guardsWhole !== 'boolean') throw misshapen('guards_whole');
  return {
    days: numberAt(answer, 'days'),
    generated_at: numberAt(answer, 'generated_at'),
    since: numberAt(answer, 'since'),
    loads_since: dayAt(answer, 'loads_since'),
    typed_since: dayAt(answer, 'typed_since'),
    skills_whole: whole,
    guards_since: dayAt(answer, 'guards_since'),
    guards_whole: guardsWhole,
    skills: rowsAt(answer, 'skills'),
    guards: rowsAt(answer, 'guards'),
    stale: staleOf(answer),
  };
}
