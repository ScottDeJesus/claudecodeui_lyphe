import { useCallback, useSyncExternalStore } from 'react';

import {
  getSingleSessionSnapshot,
  refreshSingleSessionSwitches,
  subscribeSingleSessionSwitches,
  writeSingleSessionMaster,
  writeSingleSessionScope,
  type SingleSessionScopeName,
  type SingleSessionSnapshot,
} from '@/shared/hooks/singleSessionSwitchesStore';

/** The narrower switches and the name of one, re-exported from the store so a surface keeps one import. */
export { SINGLE_SESSION_SCOPES } from '@/shared/hooks/singleSessionSwitchesStore';
export type { SingleSessionScopeName } from '@/shared/hooks/singleSessionSwitchesStore';

/** The switches as a surface draws them, and the three ways of acting on them: the Jev hook's contract. */
type SingleSessionSwitches = SingleSessionSnapshot & {
  /** Move the master switch: the mode itself. */
  setMaster: (next: boolean) => Promise<void>;
  /** Move one narrower switch. Its stored value is kept and shown even while the master is off. */
  setScope: (scope: SingleSessionScopeName, next: boolean) => Promise<void>;
  /** Ask the server again: the way out of an unreadable set of rows, and the only press a control with no position can honour. */
  refresh: () => Promise<void>;
};

/**
 * The Usage-saving mode switches, read and written from one place.
 *
 * They are flag FILES on this host, read by Python when a design's cut is owed and when a chain is prepared, which is why every read
 * is a request to the server and why a write RE-READS instead of echoing what was asked for. The state is ONE shared store
 * (`singleSessionSwitchesStore.ts`), so every surface that mounts this hook draws the same positions.
 */
export function useSingleSessionSwitches(): SingleSessionSwitches {
  const snapshot = useSyncExternalStore(subscribeSingleSessionSwitches, getSingleSessionSnapshot);

  const setMaster = useCallback((next: boolean) => writeSingleSessionMaster(next), []);
  const setScope = useCallback((scope: SingleSessionScopeName, next: boolean) => writeSingleSessionScope(scope, next), []);
  const refresh = useCallback(() => refreshSingleSessionSwitches(), []);

  return { ...snapshot, setMaster, setScope, refresh };
}
