import type { PromptCacheAnalytics, PromptCacheFigures } from '@/shared/prompt-cache-types.js';

import { runVerbForJson } from './verb.js';
import type { VerbWords } from './verb.js';

const PROMPT_CACHE_WORDS: VerbWords = { verb: 'prompt-cache', command: 'prompt-cache' };

/**
 * The Prompt cache section's reader: `prompt-cache --days N` (~/.claude/scripts/prompt-cache, which reads the launch
 * records and calls no model) through `verb.ts`. Builds `left_out` and the three overall figures key by key and carries
 * the rows of `souls` and `rows` as printed; computes nothing. A key of the wrong type is a sentence.
 */
export function createPromptCacheReader(bin: string): (days: number) => Promise<PromptCacheAnalytics> {
  return async (days) => narrowAnswer(await runVerbForJson(bin, ['--days', String(days)], PROMPT_CACHE_WORDS));
}

type Answer = Record<string, unknown>;

function isRecord(value: unknown): value is Answer {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function misshapen(key: string): Error {
  return new Error(`prompt-cache answered without ${key} of the type the screen reads`);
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

function numberOrNullAt(answer: Answer, key: string): number | null {
  const value = answer[key];
  if (value === null) return null;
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

function figuresAt(answer: Answer, key: string): PromptCacheFigures {
  const figures = recordAt(answer, key);
  return {
    launches: numberAt(figures, 'launches'),
    tokens_in: numberAt(figures, 'tokens_in'),
    tokens_read: numberAt(figures, 'tokens_read'),
    tokens_written: numberAt(figures, 'tokens_written'),
    tokens_uncached: numberAt(figures, 'tokens_uncached'),
    tokens_missed: numberAt(figures, 'tokens_missed'),
    tokens_out: numberAt(figures, 'tokens_out'),
    read_share: numberOrNullAt(figures, 'read_share'),
    written_share: numberOrNullAt(figures, 'written_share'),
    uncached_share: numberOrNullAt(figures, 'uncached_share'),
    turns_mean: numberOrNullAt(figures, 'turns_mean'),
  };
}

function leftOutOf(answer: Answer): PromptCacheAnalytics['left_out'] {
  const leftOut = recordAt(answer, 'left_out');
  return {
    not_ended: numberAt(leftOut, 'not_ended'),
    no_tokens: numberAt(leftOut, 'no_tokens'),
    inconsistent: numberAt(leftOut, 'inconsistent'),
    unreadable: numberAt(leftOut, 'unreadable'),
  };
}

function narrowAnswer(answer: unknown): PromptCacheAnalytics {
  if (!isRecord(answer)) throw new Error('prompt-cache answered something other than one JSON object');
  return {
    days: numberAt(answer, 'days'),
    generated_at: numberAt(answer, 'generated_at'),
    since: numberAt(answer, 'since'),
    launches_seen: numberAt(answer, 'launches_seen'),
    counted: numberAt(answer, 'counted'),
    left_out: leftOutOf(answer),
    overall: figuresAt(answer, 'overall'),
    fresh: figuresAt(answer, 'fresh'),
    resumed: figuresAt(answer, 'resumed'),
    souls: rowsAt(answer, 'souls'),
    rows: rowsAt(answer, 'rows'),
  };
}
