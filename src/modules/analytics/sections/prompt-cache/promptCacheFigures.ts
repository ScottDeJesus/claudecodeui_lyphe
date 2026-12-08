import type { PromptCacheAnalytics } from '@/shared/prompt-cache-types';

const LEFT_OUT_KEYS = ['not_ended', 'no_tokens', 'inconsistent', 'unreadable'] as const;
const FIGURE_KEYS = ['launches', 'tokens_in', 'tokens_read', 'tokens_written', 'tokens_uncached', 'tokens_missed', 'tokens_out'] as const;
const PERCENT = 100;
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
export function narrowPromptCache(data: unknown): PromptCacheAnalytics | null {
  if (!isRecord(data)) return null;
  const { days, generated_at, since, launches_seen, counted, left_out, overall, fresh, resumed, souls, rows } = data;
  if (!hasNumbers(data, ['days', 'generated_at', 'since', 'launches_seen', 'counted'])) return null;
  if (!hasNumbers(left_out, LEFT_OUT_KEYS)) return null;
  if (![overall, fresh, resumed].every((figures) => hasNumbers(figures, FIGURE_KEYS))) return null;
  if (!Array.isArray(rows) || !Array.isArray(souls)) return null;
  // The rows are carried as the verb printed them: the server's reader narrowed the same keys, and the verb is the one writer of their shape.
  return { days, generated_at, since, launches_seen, counted, left_out, overall, fresh, resumed, souls, rows } as PromptCacheAnalytics;
}

/** A share of 0 to 1 as a whole percentage, or the dash when the group had no input. */
export function shareWords(share: number | null, unknown: string): string {
  return share === null ? unknown : Math.round(share * PERCENT) + '%';
}

/** A token count in the reader's locale, compact (1.4M). */
export function tokenWords(tokens: number): string {
  return COMPACT_TOKENS.format(tokens);
}
