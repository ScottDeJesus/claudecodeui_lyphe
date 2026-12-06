/**
 * The idle-account reader's clock: `claude-account read-idle --json` on a cadence, watched or not.
 *
 * The free usage read answers only the live login, so an account not in use goes stale unless the house
 * reads it. The door decides by itself which accounts are DUE (not the live login, newest reading missing,
 * past its reset or six hours old, not held) and reads each with one Haiku request; a tick that finds
 * nothing due spends nothing. So a tick every fifteen minutes bounds vendor reads to about four a day per
 * idle account — the cadence asks, the door's due rule decides.
 *
 * It runs with no socket watching: the auto switch is a consumer of the figure, and it must have one when
 * no tab is open. When at least one account was read, `onRead` tells the panel (the accounts hint), so
 * an open tab redraws that account's figure and age without a reload.
 *
 * Every tick writes one journal line; a failed door (non-zero, timeout, unparseable answer) is one line
 * and changes nothing else.
 */

import { execFileViaHelper } from '@/shared/spawn-helper/index.js';

import { doorBin } from './account-door-relay.js';
import { isRecord } from './usage-windows.js';

/** A minute after boot: the server is still opening its doors, and an idle read is nobody's emergency. */
const FIRST_TICK_DELAY_MS = 60_000;

/** How often the door is asked; its due rule, not this number, bounds the vendor reads. */
const TICK_INTERVAL_MS = 15 * 60_000;

/** Each due account costs one request of at most fifteen seconds, read one at a time; this bounds a stuck door. */
const READ_IDLE_TIMEOUT_MS = 120_000;

const LOG_PREFIX = '[accounts idle read]';

type IdleOutcome = { slug: string; outcome: string; why: string };

type IdleReaderDependencies = {
  /** Called once per tick that filed at least one reading. */
  onRead: () => void;
  logError: (message: string) => void;
};

/**
 * Arms the reader: a first tick a minute from now, then one every fifteen minutes, both unref'd so the
 * reader never keeps the process alive. A tick still in flight makes the next one skip.
 *
 * Consumer: `accounts-lanes.ts`'s `startAccountsLanes`, the module's startup, which hands it the
 * accounts hint as `onRead`.
 */
export function startIdleUsageReader({ onRead, logError }: IdleReaderDependencies): void {
  let isReading = false;

  const runTick = async (): Promise<void> => {
    if (isReading) return;
    isReading = true;
    try {
      const { stdout } = await execFileViaHelper(doorBin(), ['read-idle', '--json'], { timeout: READ_IDLE_TIMEOUT_MS });
      if (isBusyAnswer(stdout)) {
        console.log(`${LOG_PREFIX} another read-idle is running; this tick read nothing`);
        return;
      }
      const outcomes = parseOutcomes(stdout);
      if (outcomes === null) {
        logError(`${LOG_PREFIX} claude-account read-idle answered no outcome list`);
        return;
      }
      console.log(`${LOG_PREFIX} ${describe(outcomes)}`);
      if (outcomes.some((found) => found.outcome === 'read')) onRead();
    } catch (error) {
      logError(`${LOG_PREFIX} claude-account read-idle failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      isReading = false;
    }
  };

  const firstTick = setTimeout(() => void runTick(), FIRST_TICK_DELAY_MS);
  const tick = setInterval(() => void runTick(), TICK_INTERVAL_MS);
  firstTick.unref();
  tick.unref();
}

/** True when the door answered that another run holds its lock (`{"accounts": [], "busy": true}`). */
function isBusyAnswer(stdout: string): boolean {
  try {
    const parsed: unknown = JSON.parse(stdout);
    return isRecord(parsed) && parsed.busy === true;
  } catch {
    return false;
  }
}

/** The door's `{"accounts": [...]}`, or null when the answer is not that shape. */
function parseOutcomes(stdout: string): IdleOutcome[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.accounts)) return null;
  const outcomes: IdleOutcome[] = [];
  for (const entry of parsed.accounts) {
    if (!isRecord(entry) || typeof entry.slug !== 'string' || typeof entry.outcome !== 'string') return null;
    outcomes.push({ slug: entry.slug, outcome: entry.outcome, why: typeof entry.why === 'string' ? entry.why : '' });
  }
  return outcomes;
}

/** One line for the journal: each account's outcome in the door's words. */
function describe(outcomes: IdleOutcome[]): string {
  if (outcomes.length === 0) return 'no accounts';
  return outcomes.map((found) => `${found.slug}: ${found.outcome.replace('_', ' ')} — ${found.why}`).join(' · ');
}
