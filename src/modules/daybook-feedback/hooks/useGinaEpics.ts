import { useCallback, useMemo, useState } from 'react';

import { openEpicsOf, type GinaEpic } from '@/modules/daybook-feedback/utils/ginaModel';
import { useRoadmap } from '@/modules/roadmap';

/** The epic last chosen for a Gina feature, kept on this device (a choice of the person at it, not of the account). */
const LAST_EPIC_KEY = 'daybook-feedback.last-epic';

type GinaEpics = {
  /** Every epic the roadmap's picture holds that is not complete; null until the picture has landed. */
  epics: GinaEpic[] | null;
  /** The epic last chosen for a Gina feature, or null. */
  lastEpic: string | null;
  keepEpic: (name: string) => void;
};

/**
 * THE EPICS A GINA FEATURE CAN GO UNDER, from the roadmap's own picture (`useRoadmap`): every epic not complete, with the
 * roadmap and milestone it stands in, and the one last chosen for a Gina feature. The picture is on the live bus, so a
 * feature form reads nothing of its own.
 *
 * Used by this module's `FeatureForm`.
 */
export function useGinaEpics(): GinaEpics {
  const { picture } = useRoadmap();
  const epics = useMemo(() => (picture === null ? null : openEpicsOf(picture)), [picture]);
  const [lastEpic, setLastEpic] = useState<string | null>(readLastEpic);
  const keepEpic = useCallback((name: string) => {
    setLastEpic(name);
    writeLastEpic(name);
  }, []);
  return { epics, lastEpic, keepEpic };
}

function readLastEpic(): string | null {
  try {
    return window.localStorage.getItem(LAST_EPIC_KEY);
  } catch (failure) {
    console.warn('The last epic chosen for a Gina feature could not be read from this device.', failure);
    return null;
  }
}

function writeLastEpic(name: string): void {
  try {
    window.localStorage.setItem(LAST_EPIC_KEY, name);
  } catch (failure) {
    console.warn('The epic chosen for a Gina feature could not be kept on this device.', failure);
  }
}
