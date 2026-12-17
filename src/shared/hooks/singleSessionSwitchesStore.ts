import { api } from '@/shared/api';
import type { SingleSessionSwitchState } from '@/shared/types';

/** The narrower switches, in the order the group draws them: mirrors the server's table (`server/modules/settings/single-session-switches.ts`),
 * which holds the files and the live rule. */
export const SINGLE_SESSION_SCOPES = ['cards', 'inline', 'auto'] as const;
/** A narrower switch. */
export type SingleSessionScopeName = (typeof SINGLE_SESSION_SCOPES)[number];
/** Which switch a write in flight belongs to, so a row can tell its own press from its neighbour's. */
export type SingleSessionSwitchName = 'master' | SingleSessionScopeName;
/** The fields one write names: only the switches moved, never their neighbours. */
type SingleSessionPatch = Partial<Record<SingleSessionSwitchName, boolean>>;
const liveKeyOf = (scope: SingleSessionScopeName): `${SingleSessionScopeName}Live` => `${scope}Live`;

/** Everything about the switches that is not a way of being told about them: ONE object, REPLACED rather than mutated. */
export type SingleSessionSnapshot = {
  state: SingleSessionSwitchState | null; // as the server last read them off disk; `null` until one answers
  unreadable: boolean; // a read failed: the position is unknown, which is not the same as off
  saving: SingleSessionSwitchName | null; // which write is crossing, so a row refuses a second flip
};

/** A GET body as a position, or `null` when the server did not answer the contract: half a row drawn from it would be a guess. */
function positionOf(body: unknown): SingleSessionSwitchState | null {
  if (typeof body !== 'object' || body === null) return null;
  const record = body as Record<string, unknown>;
  if (typeof record.master !== 'boolean') return null;
  const position: Record<string, boolean> = { master: record.master };
  for (const scope of SINGLE_SESSION_SCOPES) {
    const stored = record[scope];
    const live = record[liveKeyOf(scope)];
    if (typeof stored !== 'boolean' || typeof live !== 'boolean') return null;
    position[scope] = stored;
    position[liveKeyOf(scope)] = live;
  }
  return position as SingleSessionSwitchState;
}

/** How long to wait before asking again: one lost packet is cheap next to a control with no position. */
const READ_RETRY_MS = 1200;
/** How long one answer stands for a newly mounting surface. The switches are flag files a human flips, not a stream. */
const FRESH_FOR_MS = 10_000;

/** The switches as the server last answered them, held once for the whole tab, so two surfaces cannot hold two positions. */
let snapshot: SingleSessionSnapshot = { state: null, unreadable: false, saving: null };
const subscribers = new Set<() => void>();
/** Counts authoritative positions, so an answer to a question asked before a write cannot land after the write's own. */
let epoch = 0;
let reading = false;
let queued = false;
let writing = false;
let answeredAt = 0;
let listening = false;

export function getSingleSessionSnapshot(): SingleSessionSnapshot {
  return snapshot;
}

function publish(patch: Partial<SingleSessionSnapshot>): void {
  if ('state' in patch || 'unreadable' in patch) answeredAt = Date.now();
  snapshot = { ...snapshot, ...patch };
  for (const listener of subscribers) listener();
}

async function readPosition(): Promise<SingleSessionSwitchState | null> {
  try {
    return positionOf(await (await api.settings.singleSession()).json());
  } catch (error) {
    console.error('Error loading the single-session switches:', error);
    return null;
  }
}

/** One read at a time for the whole tab; a second ask while one is out queues the newer question. */
async function ask(): Promise<void> {
  if (reading) {
    queued = true;
    return;
  }
  reading = true;
  do {
    queued = false;
    const at = epoch;
    let next = await readPosition();
    if (next === null) {
      await new Promise((resolve) => setTimeout(resolve, READ_RETRY_MS));
      next = await readPosition();
    }
    // `null` is "could not ask", which is not OFF: the rows keep the last position they knew.
    if (at === epoch && !queued) {
      if (next === null) publish({ unreadable: true });
      else publish({ unreadable: false, state: next });
    }
  } while (queued);
  reading = false;
}

/** The position a press draws while its write is in flight: the last one known, the pressed switch moved, every live field re-derived. */
function optimisticOf(patch: SingleSessionPatch): SingleSessionSwitchState | null {
  const previous = snapshot.state;
  if (previous === null) return null;
  const optimistic: SingleSessionSwitchState = { ...previous };
  if (patch.master !== undefined) optimistic.master = patch.master;
  for (const scope of SINGLE_SESSION_SCOPES) {
    const stored = patch[scope];
    if (stored !== undefined) optimistic[scope] = stored;
  }
  for (const scope of SINGLE_SESSION_SCOPES) optimistic[liveKeyOf(scope)] = optimistic.master && optimistic[scope];
  return optimistic;
}

async function write(which: SingleSessionSwitchName, patch: SingleSessionPatch): Promise<void> {
  // Dropped rather than queued, module-wide: two flips racing would let the last-landed answer decide.
  if (writing) return;
  writing = true;
  epoch += 1;
  publish({ saving: which, unreadable: false, state: optimisticOf(patch) });

  let next: SingleSessionSwitchState | null = null;
  try {
    next = positionOf(await (await api.settings.saveSingleSession(patch)).json());
  } catch (error) {
    console.error('Error saving the single-session switches:', error);
  }
  // Re-read on failure, never invert: the files are not this process's.
  if (next === null) next = await readPosition();
  writing = false;

  epoch += 1;
  publish({ saving: null, state: next, unreadable: next === null });
}

/** Ask again: the way out of an unreadable set of rows. */
export async function refreshSingleSessionSwitches(): Promise<void> {
  await ask();
}

export async function writeSingleSessionMaster(on: boolean): Promise<void> {
  await write('master', { master: on });
}

export async function writeSingleSessionScope(scope: SingleSessionScopeName, on: boolean): Promise<void> {
  const patch: SingleSessionPatch = {};
  patch[scope] = on;
  await write(scope, patch);
}

/** Coming back to the page is the one moment a file can have moved under surfaces that would otherwise never ask again. */
function onReturn() {
  if (writing) return;
  void ask();
}

function onVisibilityChange() {
  if (document.visibilityState !== 'visible') return;
  onReturn();
}

/** Draw the shared switches from a surface and be told when they change; the first mount attaches the tab's listeners, the last lets go. */
export function subscribeSingleSessionSwitches(listener: () => void): () => void {
  const first = subscribers.size === 0;
  subscribers.add(listener);
  if (first) {
    listening = true;
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onVisibilityChange);
    if (Date.now() - answeredAt >= FRESH_FOR_MS) void refreshSingleSessionSwitches();
  }
  return () => {
    subscribers.delete(listener);
    if (subscribers.size === 0 && listening) {
      listening = false;
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
  };
}
