import type { ScorecardAnalytics } from '@/shared/analytics-types';

const LEFT_OUT_KEYS = ['running', 'no_review', 'no_model', 'unreadable'] as const;
const PERCENT = 100;
const SECONDS_PER_MINUTE = 60;
const COMPACT_TOKENS = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
const MS_PER_SECOND = 1000;
const ISO_DAY_LENGTH = 10;
const WEEK_DAY = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const LANDED_AT = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** A JSON object: not null, not an array. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** An object whose every named key holds a number. */
function hasNumbers(value: unknown, keys: readonly string[]): boolean {
  if (!isRecord(value)) return false;
  const record = value;
  return keys.every((key) => typeof record[key] === 'number');
}

/** The answer as the route carried it, checked key by key at the top; anything else is no answer. It never throws. */
export function narrowScorecard(data: unknown): ScorecardAnalytics | null {
  if (!isRecord(data)) return null;
  const { days, generated_at, since, chains_seen, counted, left_out, rows, souls, min_builds, limit, heals_known, weeks, trend, landings } = data;
  if (!hasNumbers(data, ['days', 'generated_at', 'since', 'chains_seen', 'counted', 'min_builds'])) return null;
  if (typeof limit !== 'string' || typeof heals_known !== 'boolean' || !Array.isArray(weeks) || !Array.isArray(trend) || !Array.isArray(landings)) return null;
  if (!hasNumbers(left_out, LEFT_OUT_KEYS) || !Array.isArray(rows) || !Array.isArray(souls)) return null;
  // The rows are carried as the verb printed them: the server's reader narrowed the same keys, and the verb is the one writer of their shape.
  return { days, generated_at, since, chains_seen, counted, left_out, rows, souls, min_builds, limit, heals_known, weeks, trend, landings } as ScorecardAnalytics;
}

/** A share of 0 to 1 as a whole percentage. */
export function percentWords(share: number): string {
  return `${Math.round(share * PERCENT)}%`;
}

/** The what-if figure: the build's launches priced at API rates. Never money spent; the house runs on a subscription. */
export function usdWords(usd: number): string {
  return `$${usd.toFixed(2)}`;
}

/** A token count in the reader's locale, compact (1.4M). */
export function tokenWords(tokens: number): string {
  return COMPACT_TOKENS.format(tokens);
}

export function minutesOf(seconds: number): number {
  return Math.round(seconds / SECONDS_PER_MINUTE);
}

/** A week's Monday (epoch seconds, 00:00 UTC) as the day the chart keys it by: YYYY-MM-DD. */
export function weekDayOf(start: number): string {
  return new Date(start * MS_PER_SECOND).toISOString().slice(0, ISO_DAY_LENGTH);
}

/** A week's Monday in the reader's words ("Dec 1"). */
export function weekWords(start: number): string {
  return WEEK_DAY.format(start * MS_PER_SECOND);
}

/** When a heal landed, in the reader's words and zone ("Dec 3, 2:05 PM"). */
export function landedWords(at: number): string {
  return LANDED_AT.format(at * MS_PER_SECOND);
}

/** A heal's kind as plain words: tool-error reads "tool error". */
export function kindWords(kind: string): string {
  return kind.replace(/[-_]+/g, ' ');
}
