import os from 'node:os';
import path from 'node:path';

import { readFlagFile, writeFlagFile } from './deepseek-flash-switch.js';

/**
 * The house single-session switches (Settings → Agents → Usage-saving mode), as the flag files the Python side reads.
 *
 * `~/.claude/hooks/plan_runner/single/switch.py` reads every one of them through `plan_runner.state.reads_on`, the same predicate
 * `deepseek_flash.flag` goes through, so this module reuses `readFlagFile`/`writeFlagFile` and holds no second opinion about what
 * a flag file says. No write here kicks the dispatcher: the files are read when a design's cut is owed and when a chain is
 * prepared, and nothing that already started is read again.
 *
 * MASTER (`single_session.flag`) is the mode itself: off, and no scope counts. Each scope is a narrower consent that counts
 * only while the master is on: `cards` (bug and change cards), `inline` (inline builds) and `auto` (the model picked from the
 * number of files the design names).
 *
 * THE FOLDER IS READ AT CALL TIME from `SINGLE_SESSION_FLAG_DIR`, else `~/.claude/state`: the Python side reads the same word the
 * same way, so a probe moves both to a scratch folder with one variable. That is why each `filePath` is a function.
 */
const FLAG_DIR_ENV = 'SINGLE_SESSION_FLAG_DIR';
const MASTER_FLAG_NAME = 'single_session.flag';

/** The switches' folder, read at every call; `single-session-ceiling.ts` keeps its file here too. */
export function flagDir(): string {
  return process.env[FLAG_DIR_ENV] || path.join(os.homedir(), '.claude', 'state');
}

function scopeFlagPath(scope: string): string {
  return path.join(flagDir(), `single_session_${scope}.flag`);
}

/**
 * One narrower opt-in: the field the panel's API uses (the table's key), the derived field the same answer carries, and the file
 * the Python side reads for that scope.
 */
export const SINGLE_SESSION_SCOPES = {
  /** Bug and change cards walk as one session too. */
  cards: { liveKey: 'cardsLive', filePath: () => scopeFlagPath('cards') },
  /** An inline build runs as one session too. */
  inline: { liveKey: 'inlineLive', filePath: () => scopeFlagPath('inline') },
  /** The session's model is picked from the number of files the design names. */
  auto: { liveKey: 'autoLive', filePath: () => scopeFlagPath('auto') },
} as const;

/** The scope a write names. Derived from the table above, so the two can never disagree. */
export type SingleSessionScopeKey = keyof typeof SINGLE_SESSION_SCOPES;

/** Every switch a write may name: the master or one scope. */
export type SingleSessionSwitchKey = 'master' | SingleSessionScopeKey;

/** Every switch as one answer: the master, each scope's STORED value, and each scope's LIVE one (`master && stored`). */
export type SingleSessionSwitches = { master: boolean }
  & { [Key in SingleSessionScopeKey]: boolean }
  & { [Key in (typeof SINGLE_SESSION_SCOPES)[SingleSessionScopeKey]['liveKey']]: boolean };

/** The scope keys in table order, as a list: `Object.keys` widens them to `string`. */
export const SINGLE_SESSION_SCOPE_KEYS = Object.keys(SINGLE_SESSION_SCOPES) as SingleSessionScopeKey[];

/**
 * Every switch, read from disk right now and answered together: the panel draws them as one group, and a master from one moment
 * beside a scope from another could show a row live under a master that has since gone off.
 */
export async function readSingleSessionSwitches(): Promise<SingleSessionSwitches> {
  const [master, ...stored] = await Promise.all([
    readFlagFile(path.join(flagDir(), MASTER_FLAG_NAME)),
    ...SINGLE_SESSION_SCOPE_KEYS.map((key) => readFlagFile(SINGLE_SESSION_SCOPES[key].filePath())),
  ]);

  // Walks the table so a scope added there is read here without an edit; the cast is the one place the table's runtime order
  // meets the type derived from it.
  const switches: Record<string, boolean> = { master };
  SINGLE_SESSION_SCOPE_KEYS.forEach((key, index) => {
    switches[key] = stored[index];
    switches[SINGLE_SESSION_SCOPES[key].liveKey] = master && stored[index];
  });
  return switches as SingleSessionSwitches;
}

/** One switch, written: the master's file or one scope's. A scope stays stored, and shown, while the master is off. */
export async function writeSingleSessionSwitch(key: SingleSessionSwitchKey, enabled: boolean): Promise<void> {
  const filePath = key === 'master' ? path.join(flagDir(), MASTER_FLAG_NAME) : SINGLE_SESSION_SCOPES[key].filePath();
  return writeFlagFile(filePath, enabled);
}
