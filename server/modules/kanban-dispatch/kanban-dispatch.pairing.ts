import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { dispatcherHome, LIVE_DISPATCHER_HOME } from '@/shared/dispatcher-command.js';

/**
 * The live auth database: where `server/load-env.ts` points DATABASE_PATH when nothing sets it. A copy of that
 * rule, because load-env is the server's first import and runs side effects of its own.
 */
const LIVE_AUTH_DB = path.join(os.homedir(), '.cloudcli', 'auth.db');

/** The switch a probe launcher sets to keep the lane off whatever stores it names. */
const LANE_SWITCH = 'KANBAN_DISPATCH_LANE';
const LANE_OFF = 'off';

/** Errors of realpath that mean "compare the path as written" rather than a fault worth stopping a boot for. */
const UNRESOLVABLE_CODES = new Set(['ENOENT', 'ENOTDIR', 'EACCES', 'ELOOP']);

/**
 * Why this server must not run the board-dispatch lane (note applier, ticket placer, board-on tell), or null when
 * it may. auth.db comes from DATABASE_PATH and the dispatcher store from DISPATCHER_HOME, and nothing else ties
 * them together: a server over a COPY of auth.db with the LIVE store would apply the live notes to its copy and
 * stamp them applied, so the live board never got them (2026-12-01, six notes on two cards).
 */
export function laneRefusal(env: NodeJS.ProcessEnv = process.env): string | null {
  const home = dispatcherHome(env);
  if ((env[LANE_SWITCH] ?? '').trim() === LANE_OFF) {
    return `the board-dispatch lane is off: ${LANE_SWITCH}=${LANE_OFF}, so no note, ticket or tell of the dispatcher store at ${home} is acted on here`;
  }
  const authDb = env.DATABASE_PATH?.trim() || LIVE_AUTH_DB;
  if (isSamePlace(authDb, LIVE_AUTH_DB) || !isSamePlace(home, LIVE_DISPATCHER_HOME)) return null;
  const named = env.DISPATCHER_HOME?.trim() ? `DISPATCHER_HOME=${env.DISPATCHER_HOME}` : 'DISPATCHER_HOME unset';
  return `the board-dispatch lane is off: auth.db is ${authDb}, not the live ${LIVE_AUTH_DB}, but the dispatcher store is the live one (${named}); its notes would land in this copy and be stamped applied, so the live board would never get them. Set DISPATCHER_HOME to a scratch store to run the lane here`;
}

/** Whether two paths name one place: equal once resolved, or once symlinks are followed when both exist. */
function isSamePlace(left: string, right: string): boolean {
  return canonical(left) === canonical(right);
}

function canonical(file: string): string {
  const resolved = path.resolve(file);
  try {
    return fs.realpathSync(resolved);
  } catch (error) {
    if (isUnresolvable(error)) return resolved;
    throw error;
  }
}

function isUnresolvable(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' && UNRESOLVABLE_CODES.has(error.code);
}
