import { useSyncExternalStore } from 'react';

import { OUTCOME_RATE_IDS } from '@/modules/outcomes/outcomeFigures';
import type { OutcomeRateId } from '@/modules/outcomes/outcomeFigures';

/** Where the chosen rate is kept on this device, and the model it is until one is chosen. */
const RATE_KEY = 'outcomes.rate';
const RATE_DEFAULT: OutcomeRateId = 'opus';

const listeners = new Set<() => void>();

function readRate(): OutcomeRateId {
  try {
    const kept = window.localStorage.getItem(RATE_KEY);
    return OUTCOME_RATE_IDS.find((id) => id === kept) ?? RATE_DEFAULT;
  } catch {
    // A window with no storage values at the default.
    return RATE_DEFAULT;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function writeRate(id: OutcomeRateId): void {
  try {
    window.localStorage.setItem(RATE_KEY, id);
  } catch {
    // Not kept: the choice lasts until the page is left.
  }
  listeners.forEach((listener) => listener());
}

/**
 * WHICH MODEL'S API RATE subscription tokens are valued at, kept on this device and the same on every page that says a worth (the
 * Outcomes section, where it is chosen, and Today). The dispatcher does not record which Claude model a stage ran on, so the
 * reader says which to value at.
 */
export function useOutcomeRate(): [OutcomeRateId, (id: OutcomeRateId) => void] {
  return [useSyncExternalStore(subscribe, readRate, () => RATE_DEFAULT), writeRate];
}
