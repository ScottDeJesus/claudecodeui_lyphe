import type { ScorecardAnalytics } from '@/shared/analytics-types';

const LEFT_OUT_KEYS = ['running', 'no_review', 'no_model', 'unreadable'] as const;
const PERCENT = 100;
const SECONDS_PER_MINUTE = 60;
const COMPACT_TOKENS = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });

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
  const { days, generated_at, since, chains_seen, counted, left_out, rows, souls } = data;
  if (!hasNumbers(data, ['days', 'generated_at', 'since', 'chains_seen', 'counted'])) return null;
  if (!hasNumbers(left_out, LEFT_OUT_KEYS) || !Array.isArray(rows) || !Array.isArray(souls)) return null;
  // The rows are carried as the verb printed them: the server's reader narrowed the same keys, and the verb is the one writer of their shape.
  return { days, generated_at, since, chains_seen, counted, left_out, rows, souls } as ScorecardAnalytics;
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
