import path from 'node:path';

import { AppError, readFlagWord } from '@/shared/utils.js';

import { writeFlagText } from './deepseek-flash-switch.js';
import { flagDir } from './single-session-switches.js';

/**
 * THE SINGLE-SESSION CEILING (Settings → Agents → Usage-saving mode): the one wall clock a single-session gate can carry, as the
 * flag file `~/.claude/hooks/plan_runner/single/switch.py` (`ceiling_hours`) reads when each gate starts.
 *
 * A gate has no time limit of its own: it runs while it works, and is ended only when it stalls (`plan_runner/single/clock.py`).
 * This is the operator's backstop over that: off by default; on, a number of hours after which a gate is ended whatever it is
 * doing, and not relaunched. A gate already running keeps the ceiling it started with, so no write here kicks anything.
 *
 * ONE GRAMMAR ON BOTH SIDES. The file's first word is the hours while it is on: digits, with a decimal part read (a probe sets
 * seconds' worth) though a write here names whole hours. `off`, any other word, an empty file, one past `FLAG_MAX_BYTES` or none
 * at all is off. The file sits in the switches' folder (`SINGLE_SESSION_FLAG_DIR`, else `~/.claude/state`), read at call time.
 */
const CEILING_FILE_NAME = 'single_session_ceiling.flag';
/** The Python reader's bound (`switch._CEILING_MAX_BYTES`): a file past it reads off on both sides. */
const FLAG_MAX_BYTES = 64;
const OFF_WORD = 'off';
const HOURS_WORD = /^[0-9]+(\.[0-9]+)?$/;
/** The hours a write may name: whole hours, from one to thirty days. */
const CEILING_HOURS_MIN = 1;
const CEILING_HOURS_MAX = 720;

/** The ceiling as read off the file: its hours while it is on, `null` while it is off. */
type SingleSessionCeiling = { hours: number | null };

function ceilingPath(): string {
  return path.join(flagDir(), CEILING_FILE_NAME);
}

/** The file, read: off whenever it does not hold an hours word, never an error to the caller. */
async function readCeiling(): Promise<SingleSessionCeiling> {
  const text = await readFlagWord(ceilingPath(), FLAG_MAX_BYTES);
  const word = text?.split(/\s+/)[0] ?? '';
  const hours = HOURS_WORD.test(word) ? Number(word) : 0;
  return { hours: hours > 0 ? hours : null };
}

/** Used by `settings.service.ts` (`getSingleSessionCeiling`, behind `GET /single-session-ceiling`); that file takes call-in lines only. */
export async function getSingleSessionCeilingState(): Promise<SingleSessionCeiling> {
  return readCeiling();
}

/**
 * Turns the ceiling on at `hoursInput` whole hours, or off with `null`, and answers what the file then holds. Anything else is the
 * API's usual 400 (`AppError`) and writes nothing. Used by `settings.service.ts` (`setSingleSessionCeiling`, behind its `PUT`).
 */
export async function setSingleSessionCeilingState(hoursInput: unknown): Promise<SingleSessionCeiling> {
  const isHours = typeof hoursInput === 'number' && Number.isInteger(hoursInput)
    && hoursInput >= CEILING_HOURS_MIN && hoursInput <= CEILING_HOURS_MAX;
  if (hoursInput !== null && !isHours) {
    throw new AppError(`hours must be a whole number from ${CEILING_HOURS_MIN} to ${CEILING_HOURS_MAX}, or null for off`, {
      code: 'INVALID_SINGLE_SESSION_CEILING',
      statusCode: 400,
    });
  }
  await writeFlagText(ceilingPath(), `${hoursInput === null ? OFF_WORD : hoursInput}\n`);
  return readCeiling();
}
