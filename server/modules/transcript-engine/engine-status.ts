/**
 * The engine's last known state. A resident's header sets it ok with the header's version, and so does
 * every answer (a done or refused line) of a resident whose header is known; after a lost resident only an
 * answer does (engine-resident.ts); an unexpected close of the resident, a failed search run, a missing or stale
 * binary and a bad TRANSCRIPT_ENGINE_THREADS set it not ok. A search run that exits 0 while the state is
 * not ok asks the recovery listeners to launch a resident, whose header confirms it. Nothing polls.
 * The first known state, and every change between ok and not ok after it, logs one `[transcript-engine]` line.
 */
import type { TranscriptEngineStatus } from './transcript-engine.types.js';

let current: TranscriptEngineStatus = {
  ok: false,
  version: null,
  protocol: null,
  error: 'the engine has not answered yet',
};
let isKnown = false;
const recoveryListeners: Array<() => void> = [];

export function transcriptEngineStatus(): TranscriptEngineStatus {
  return { ...current };
}

/** A resident wrote its header with the door's protocol. */
export function recordEngineReady(version: string, protocol: number): void {
  settle({ ok: true, version, protocol, error: null });
}

/** A search run exited 0. While the state is not ok, that asks the recovery listeners to launch a resident. */
export function recordEngineCompleted(): void {
  if (current.ok) {
    return;
  }
  for (const listener of recoveryListeners) {
    listener();
  }
}

/** The engine could not be run, is stale, is misconfigured, or died on its own. */
export function recordEngineBroken(error: string): void {
  settle({ ok: false, version: null, protocol: null, error });
}

export function onEngineRecovered(listener: () => void): void {
  recoveryListeners.push(listener);
}

function settle(next: TranscriptEngineStatus): void {
  const isFlip = !isKnown || next.ok !== current.ok;
  current = next;
  isKnown = true;
  if (!isFlip) {
    return;
  }
  if (next.ok) {
    console.log(`[transcript-engine] ready: version ${next.version ?? 'unknown'}, protocol ${next.protocol ?? 'unknown'}`);
  } else {
    console.warn(`[transcript-engine] not available: ${next.error}`);
  }
}
