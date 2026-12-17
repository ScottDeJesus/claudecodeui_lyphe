import { AppError } from '@/shared/utils.js';

import { SINGLE_SESSION_SCOPE_KEYS } from './single-session-switches.js';
import type { SingleSessionSwitches, SingleSessionSwitchKey } from './single-session-switches.js';

/** What `PUT /single-session` needs of the switches' store: the position as it is now, and one switch written. */
export type SingleSessionStore = {
  read(): Promise<SingleSessionSwitches>;
  write(key: SingleSessionSwitchKey, enabled: boolean): Promise<void>;
};

const SWITCH_FIELDS = ['master', ...SINGLE_SESSION_SCOPE_KEYS].join(', ');
const INVALID_STATE_CODE = 'INVALID_SINGLE_SESSION_SWITCH_STATE';

type SwitchMove = { key: SingleSessionSwitchKey; enabled: boolean };

/**
 * `PUT /api/settings/single-session`, the Jev pair's contract: the body names the switches to move and only those are written; an
 * absent field leaves its switch alone and a field that is not a real boolean refuses the whole body before anything is written.
 * The answer is the position READ BACK from disk, never an echo of the request.
 *
 * The files are separate and there is no transaction between them, so a write that fails puts back every file this request had
 * moved, each from the position read before the first write. When one cannot be put back the error names it.
 */
export async function applySingleSessionPatch(input: unknown, store: SingleSessionStore): Promise<SingleSessionSwitches> {
  const moves = parseMoves(input);
  const before = await store.read();
  const written: SwitchMove[] = [];
  try {
    for (const move of moves) {
      // Recorded BEFORE its write: a file whose write threw is put back too, a no-op when it never moved (a flag lands by rename).
      written.push(move);
      await store.write(move.key, move.enabled);
    }
  } catch (error) {
    await restore(written, before, store, error);
    throw error;
  }
  return store.read();
}

/** The body as the switches it moves, master first. Every field is parsed before any is written. */
function parseMoves(input: unknown): SwitchMove[] {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new AppError(`${SWITCH_FIELDS} must be sent as a JSON object`, { code: INVALID_STATE_CODE, statusCode: 400 });
  }
  const body = input as Record<string, unknown>;
  const moves: SwitchMove[] = [];
  for (const key of ['master', ...SINGLE_SESSION_SCOPE_KEYS] as SingleSessionSwitchKey[]) {
    const value = body[key];
    if (value === undefined) continue;
    if (typeof value !== 'boolean') {
      throw new AppError(`${key} must be a boolean`, { code: INVALID_STATE_CODE, statusCode: 400 });
    }
    moves.push({ key, enabled: value });
  }
  if (moves.length === 0) {
    throw new AppError(`${SWITCH_FIELDS} must be a boolean`, { code: INVALID_STATE_CODE, statusCode: 400 });
  }
  return moves;
}

/** Puts back every file the failed request touched; when one cannot be put back, says which, because the position is then unknown. */
async function restore(
  written: SwitchMove[],
  before: SingleSessionSwitches,
  store: SingleSessionStore,
  cause: unknown,
): Promise<void> {
  const stranded: SingleSessionSwitchKey[] = [];
  for (const { key } of [...written].reverse()) {
    try {
      await store.write(key, before[key]);
    } catch (restoreError) {
      console.error(`Single session: the ${key} switch could not be restored:`, restoreError);
      stranded.push(key);
    }
  }
  if (stranded.length === 0) return;
  throw new AppError(
    `The single-session switches could not be updated and ${stranded.join(', ')} could not be put back. Check ~/.claude/state/single_session*.flag before relying on them.`,
    { code: 'SINGLE_SESSION_SWITCH_WRITE_PARTIAL', statusCode: 500, details: cause instanceof Error ? cause.message : String(cause) },
  );
}
