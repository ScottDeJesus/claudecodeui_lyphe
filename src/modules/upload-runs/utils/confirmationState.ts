import type { UploadConfirmation } from '@/shared/upload-runs-types';

/** What became of one confirmation. `expired` is a grant neither pressed nor revoked whose `expires_at` has passed. */
export type ConfirmationState = 'pressed' | 'revoked' | 'replaced' | 'expired' | 'standing';

/**
 * ONE JUDGE OF A CONFIRMATION, so the sheet's head and its After section never disagree. It mirrors the engine's open-grant
 * predicate (/opt/shadow-connector/core/upload_engine/grants/store.py: consumed_at IS NULL AND revoked_at IS NULL AND
 * expires_at > NOW()): a grant past its expiry is refused by the press, so it is lapsed, never still standing. `now` is the
 * sheet's own clock, the one its head already reads.
 */
export function confirmationState(entry: UploadConfirmation, now: number): ConfirmationState {
  if (entry.consumed_at !== null) return 'pressed';
  if (entry.revoked_at !== null) return entry.bookkeeping_revoke ? 'replaced' : 'revoked';
  if (Date.parse(entry.expires_at) <= now) return 'expired';
  return 'standing';
}

/** True when the confirmation counts as the "Confirmed" step: the press fired on it, or it still stands and could. */
export function isConfirmedStep(state: ConfirmationState): boolean {
  return state === 'pressed' || state === 'standing';
}
