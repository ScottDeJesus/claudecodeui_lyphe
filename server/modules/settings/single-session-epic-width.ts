import path from 'node:path';

import { AppError, readFlagWord } from '@/shared/utils.js';

import { writeFlagText } from './deepseek-flash-switch.js';
import { flagDir } from './single-session-switches.js';

/**
 * THE EPIC WIDTH (Settings → Agents → Usage-saving mode): how many of ONE epic's one-session features may build at once, as the flag
 * file `~/.claude/hooks/plan_runner/single/switch.py` (`epic_width`) reads at every start the dispatcher takes up.
 *
 * At 1 an epic's one-session features run strictly one after another in the epic's order; above 1, features that do not wait on each
 * other may run side by side. Crewed features and features of no epic are not bound by it. A session already building keeps going, and a
 * lower width only holds the next start; a raised one releases held features, so the service kicks the dispatcher after a write that landed.
 *
 * ONE GRAMMAR ON BOTH SIDES. The file's first word is a whole number from `EPIC_WIDTH_MIN` to `EPIC_WIDTH_MAX`; any other word, an empty
 * file, one past `FLAG_MAX_BYTES` or none at all is `EPIC_WIDTH_DEFAULT`. The file sits in the switches' folder
 * (`SINGLE_SESSION_FLAG_DIR`, else `~/.claude/state`), read at call time.
 */
const EPIC_WIDTH_FILE_NAME = 'single_session_epic_width.flag';
/** The Python reader's bound (`switch._CEILING_MAX_BYTES`): a file past it reads as the default on both sides. */
const FLAG_MAX_BYTES = 64;
const WIDTH_WORD = /^[0-9]+$/;
const EPIC_WIDTH_DEFAULT = 1;
const EPIC_WIDTH_MIN = 1;
const EPIC_WIDTH_MAX = 8;

/** The width as read off the file. */
type SingleSessionEpicWidth = { width: number };

function epicWidthPath(): string {
  return path.join(flagDir(), EPIC_WIDTH_FILE_NAME);
}

/** The file, read: the default whenever it does not hold a width in range, never an error to the caller. */
async function readEpicWidth(): Promise<SingleSessionEpicWidth> {
  const text = await readFlagWord(epicWidthPath(), FLAG_MAX_BYTES);
  const word = text?.split(/\s+/)[0] ?? '';
  const width = WIDTH_WORD.test(word) ? Number(word) : EPIC_WIDTH_DEFAULT;
  return { width: width >= EPIC_WIDTH_MIN && width <= EPIC_WIDTH_MAX ? width : EPIC_WIDTH_DEFAULT };
}

/** Used by `settings.service.ts` (`getSingleSessionEpicWidth`, behind `GET /single-session-epic-width`); that file takes call-in lines only. */
export async function getSingleSessionEpicWidthState(): Promise<SingleSessionEpicWidth> {
  return readEpicWidth();
}

/**
 * Writes the width and answers what the file then holds. Anything but a whole number from 1 to 8 is the API's usual 400 (`AppError`) and
 * writes nothing. Used by `settings.service.ts` (`setSingleSessionEpicWidth`, behind its `PUT`).
 */
export async function setSingleSessionEpicWidthState(widthInput: unknown): Promise<SingleSessionEpicWidth> {
  const isWidth = typeof widthInput === 'number' && Number.isInteger(widthInput)
    && widthInput >= EPIC_WIDTH_MIN && widthInput <= EPIC_WIDTH_MAX;
  if (!isWidth) {
    throw new AppError(`width must be a whole number from ${EPIC_WIDTH_MIN} to ${EPIC_WIDTH_MAX}`, {
      code: 'INVALID_SINGLE_SESSION_EPIC_WIDTH',
      statusCode: 400,
    });
  }
  await writeFlagText(epicWidthPath(), `${widthInput}\n`);
  return readEpicWidth();
}
