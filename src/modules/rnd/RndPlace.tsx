import { Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AreteStation, suggestedOf, useArete } from '@/modules/arete';
import { RndFoot } from '@/modules/rnd/RndFoot';
import type { RndFace } from '@/modules/rnd/RndFoot';
import { RndPanel } from '@/modules/rnd/RndPanel';
import { Spinner } from '@/shared/ui';

/** Where the face he last stood on is kept, on this device. */
const FACE_KEY = 'rnd.face';

function rememberedFace(): RndFace {
  try {
    return window.localStorage.getItem(FACE_KEY) === 'arete' ? 'arete' : 'scout';
  } catch {
    // A window with no storage opens on Scout.
    return 'scout';
  }
}

/**
 * THE R&D PLACE'S ROOT: one of two faces above, the foot that switches them below (RndFoot). Scout is the panel exactly as it
 * stands (RndPanel: what the scout found outside); Arete is her station, a chunk of its own loaded the first time her face is
 * turned to. Each face draws its own presses into the screen's head, so the head changes with the face and the foot never moves.
 * The face he last stood on is remembered on the device (localStorage, rnd.face), so the place opens where he left it.
 *
 * The door of the rnd tab (lazyRndTab) loads this.
 */
export function RndPlace({ projectPath }: { projectPath: string | null }) {
  const { t } = useTranslation();
  const [face, setFace] = useState<RndFace>(rememberedFace);
  const pickFace = (next: RndFace) => {
    setFace(next);
    try {
      window.localStorage.setItem(FACE_KEY, next);
    } catch {
      // Not kept: the place opens on Scout next time.
    }
  };
  // Arete's one read: the foot's count and her station both draw from it.
  const areteLive = useArete();
  const suggested = suggestedOf(areteLive.read);

  return (
    <div className="flex h-full min-h-0 flex-col" data-rnd-place={face}>
      <div className="min-h-0 flex-1" data-rnd-face={face}>
        {face === 'scout' ? (
          <RndPanel projectPath={projectPath} />
        ) : (
          <Suspense fallback={<div className="grid h-full place-items-center"><Spinner label={t('arete.loading')} /></div>}>
            <AreteStation live={areteLive} />
          </Suspense>
        )}
      </div>
      <RndFoot face={face} onFace={pickFace} suggested={suggested?.open} highSuggested={suggested?.high} />
    </div>
  );
}
