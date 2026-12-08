import type { UsageAnalytics } from '@/shared/analytics-types';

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

/** A YYYY-MM-DD date or null. */
function isDayOrNull(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

/** The answer as the route carried it, checked key by key at the top; anything else is no answer. It never throws. */
export function narrowUsage(data: unknown): UsageAnalytics | null {
  if (!isRecord(data) || !hasNumbers(data, ['days', 'generated_at', 'since'])) return null;
  const { days, generated_at, since, loads_since, typed_since, skills_whole, guards_since, guards_whole, skills, guards, stale } = data;
  if (!isDayOrNull(loads_since) || !isDayOrNull(typed_since) || !isDayOrNull(guards_since)) return null;
  if (typeof skills_whole !== 'boolean' || typeof guards_whole !== 'boolean') return null;
  if (!Array.isArray(skills) || !Array.isArray(guards) || !isRecord(stale)) return null;
  if ((stale.skills !== null && !Array.isArray(stale.skills)) || (stale.guards !== null && !Array.isArray(stale.guards))) return null;
  // The rows are carried as the verb printed them: the server's reader narrowed the same keys, and the verb is the one writer of their shape.
  return { days, generated_at, since, loads_since, typed_since, skills_whole, guards_since, guards_whole, skills, guards, stale } as UsageAnalytics;
}
