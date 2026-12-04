import { useCallback, useState } from 'react';

import { readFabPosition, writeFabPosition } from '@/modules/companion/utils/companionFabStorage';
import type { DockableFabPosition } from '@/shared/ui';

/** What the provider hands on about her disc; the context documents each field. */
type CompanionFabState = {
  fabPosition: DockableFabPosition;
  moveFab: (next: DockableFabPosition) => void;
  fabAway: boolean;
  setFabAway: (away: boolean) => void;
};

/**
 * Used by this module's CompanionProvider, once per page: where her disc (CompanionFab, mounted over the whole workspace)
 * rests and whether a look holds it away, kept in the provider so every reader under it shares one answer.
 */
export function useCompanionFab(): CompanionFabState {
  // Where she rests, read once from this browser's storage and set at the release of a drag. State because the disc draws
  // from it; the storage is written beside it, from the same release, so a reload straight after a drop finds it.
  const [fabPosition, setFabPosition] = useState(readFabPosition);
  // Whether a look holds her disc away from its seat. Set by the disc, which knows the look.
  const [fabAway, setFabAway] = useState(false);

  const moveFab = useCallback((next: DockableFabPosition) => {
    setFabPosition(next);
    writeFabPosition(next);
  }, []);

  return { fabPosition, moveFab, fabAway, setFabAway };
}
