import type { GinaAct, GinaMade, GinaOutcome } from '@/shared/daybook-feedback-types';

/*
 * THE LANE'S ANSWERS TO AN ACT, read where they enter. The lane answers 201 and 409 with a decision, 422 and the
 * rest with `{ error }`, 502 with what was made; nothing past this file trusts a body it has not been read from.
 * Pure: nothing here sends, holds or draws.
 */

/** What one press came to. `unread` is an answer (or none) this build cannot make sense of: the face says so in its own words. */
export type ActAnswer =
  | { kind: 'recorded'; outcome: GinaOutcome }
  | { kind: 'refused'; words: string }
  | { kind: 'unmade'; made: GinaMade }
  | { kind: 'unread' };

/** The act's answer from its status and its JSON body (null when it had none). */
export function readActAnswer(status: number, body: unknown): ActAnswer {
  const record = recordOf(body);
  // 409 is a note someone decided first: its standing decision is what the sheet shows, as after a 201.
  if (status === 201 || status === 409) {
    const outcome = readOutcome(record?.outcome);
    return outcome === null ? { kind: 'unread' } : { kind: 'recorded', outcome };
  }
  if (status === 502) {
    const made = readMade(record?.made);
    if (made !== null) return { kind: 'unmade', made };
  }
  const line = record !== null && typeof record.error === 'string' && record.error !== '' ? record.error : null;
  return line === null ? { kind: 'unread' } : { kind: 'refused', words: line };
}

function recordOf(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : null;
}

function actOf(value: unknown): GinaAct | null {
  return value === 'bug' || value === 'feature' || value === 'aside' ? value : null;
}

function isTextOrNull(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function readOutcome(value: unknown): GinaOutcome | null {
  const record = recordOf(value);
  if (record === null) return null;
  const act = actOf(record.act);
  const { ref, title, note, by, at } = record;
  if (act === null || !isTextOrNull(ref) || !isTextOrNull(title) || !isTextOrNull(note) || typeof by !== 'string' || typeof at !== 'string') return null;
  return { act, ref, title, note, by, at };
}

function readMade(value: unknown): GinaMade | null {
  const record = recordOf(value);
  if (record === null) return null;
  const act = actOf(record.act);
  const { ref, title } = record;
  return act === null || !isTextOrNull(ref) || !isTextOrNull(title) ? null : { act, ref, title };
}
