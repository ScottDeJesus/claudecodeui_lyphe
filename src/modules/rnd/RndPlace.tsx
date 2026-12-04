import { Suspense, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { AreteStation, HousekeepingStation, suggestedOf, useArete } from '@/modules/arete';
import { RndFoot } from '@/modules/rnd/RndFoot';
import type { RndFace } from '@/modules/rnd/RndFoot';
import { RndPanel } from '@/modules/rnd/RndPanel';
import { PlaceStrip, usePlaceStrip } from '@/shared/context/PlaceStripContext';
import { Spinner } from '@/shared/ui';

/** Where the face he last stood on is kept, on this device. */
const FACE_KEY = 'rnd.face';

function rememberedFace(): RndFace {
  try {
    const kept = window.localStorage.getItem(FACE_KEY);
    return kept === 'arete' || kept === 'housekeeping' ? kept : 'scout';
  } catch {
    // A window with no storage opens on Scout.
    return 'scout';
  }
}

/**
 * THE R&D PLACE'S ROOT, five faces of the Autopilot place: At work is every agent running now, on a floor (the at-work module's panel,
 * handed in by the workspace as `atWork`, as Heal's is); Scout is the panel exactly as it stands (RndPanel: what the scout found
 * outside); Arete is her station, a chunk of its own loaded the first time her face is turned to; Housekeeping is the same station on her
 * housekeeping line (HousekeepingStation), which makes its own read when turned to, so this place's one read of Arete stays one; Heal is the friction and its heals
 * (the heal module's panel, which stood in the Inbox, handed in by the workspace as `heal`: this module does not lean on that one). Inside the workspace the place's strip over them turns between the faces and
 * Bugs (`PlaceStrip`), and the face is the workspace's to say. Outside it (a fixture, a case) the place keeps its own three faces
 * and its foot (RndFoot), remembered on the device (localStorage, rnd.face). Each face draws its own presses into the screen's head.
 *
 * The door of the rnd tab (lazyRndTab) loads this.
 */
export function RndPlace({ projectPath, heal = null, atWork = null }: { projectPath: string | null; heal?: ReactNode; atWork?: ReactNode }) {
  const { t } = useTranslation();
  const autopilot = usePlaceStrip();
  const [ownFace, setOwnFace] = useState<RndFace>(rememberedFace);
  const pickFace = (next: RndFace) => {
    setOwnFace(next);
    try {
      window.localStorage.setItem(FACE_KEY, next);
    } catch {
      // Not kept: the place opens on Scout next time.
    }
  };
  // Inside the workspace the face is the Autopilot place's; Bugs is another screen, so this one is never asked to draw it.
  const face: RndFace | 'heal' | 'atwork' = autopilot === null ? ownFace : autopilot.rndFace === 'rnd' ? 'scout' : autopilot.rndFace;
  // Arete's one read: her count on the strip (or the foot) and her station both draw from it.
  const areteLive = useArete();
  const suggested = suggestedOf(areteLive.read);
  const waiting = <div className="grid h-full place-items-center"><Spinner label={t('arete.loading')} /></div>;

  return (
    <div className="flex h-full min-h-0 flex-col" data-rnd-place={face}>
      <PlaceStrip
        counts={{ arete: suggested?.open }}
        attention={{ arete: suggested?.high ? t('rnd.faces.highSuggested', { count: suggested.high }) : undefined }}
      />
      <div className="min-h-0 flex-1" data-rnd-face={face}>
        {face === 'atwork' ? (
          <Suspense fallback={waiting}>
            {atWork}
          </Suspense>
        ) : face === 'scout' ? (
          <RndPanel projectPath={projectPath} />
        ) : face === 'arete' ? (
          <Suspense fallback={waiting}>
            <AreteStation live={areteLive} />
          </Suspense>
        ) : face === 'housekeeping' ? (
          <Suspense fallback={waiting}>
            <HousekeepingStation />
          </Suspense>
        ) : (
          <Suspense fallback={waiting}>
            {heal}
          </Suspense>
        )}
      </div>
      {autopilot === null && <RndFoot face={ownFace} onFace={pickFace} suggested={suggested?.open} highSuggested={suggested?.high} />}
    </div>
  );
}
