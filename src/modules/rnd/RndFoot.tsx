import { useTranslation } from 'react-i18next';

import { SCREEN_FRAME } from '@/shared/constants';
import { Tabs } from '@/shared/ui';
import { cn } from '@/shared/utils';

/** The R&D place's faces: what the scout found outside, what Arete found could be better, and what her sweep found to remove. */
export type RndFace = 'scout' | 'arete' | 'housekeeping';

type RndFootProps = {
  face: RndFace;
  onFace: (face: RndFace) => void;
  /** Arete's open suggestions, for her face's count; undefined while her picture is not read. */
  suggested?: number;
  /** How many of them are high: the count is warm only while one is. */
  highSuggested?: number;
};

/**
 * THE FOOT OF THE R&D PLACE: the Bugs view's foot without the docked instrument. One control, in the middle of the page's frame
 * (SCREEN_FRAME): the switch between the faces, Scout, Arete and Housekeeping, where a thumb already rests. Arete's face wears the count
 * of her open suggestions, warm only while one of them is high, and says why in words on hover, so the colour is never the
 * whole signal. The foot is lower than the Bugs view's, which is as tall as the instrument it docks.
 *
 * Drawn by RndPlace under whichever face is up.
 */
export function RndFoot({ face, onFace, suggested, highSuggested }: RndFootProps) {
  const { t } = useTranslation();
  return (
    <footer data-rnd-foot="" className={cn(SCREEN_FRAME, 'flex h-16 flex-none items-center justify-center pb-[var(--safe-area-inset-bottom)] md:h-18')}>
      {/* Each face's word stays on one line (the kit makes it a 44 px press under a finger) and is a little smaller there, as on the Bugs
          view's foot, so the three fit a phone; on a screen too narrow for them the strip scrolls sideways in its own room. */}
      <div className="min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&_[role=tab]]:whitespace-nowrap finger:[&_[role=tab]]:px-2 finger:[&_[role=tab]]:text-[12.5px]">
        <Tabs
          variant="segmented"
          ariaLabel={t('rnd.faces.label')}
          active={face}
          onChange={(id) => onFace(id === 'arete' || id === 'housekeeping' ? id : 'scout')}
          tabs={[
            { id: 'scout', label: t('rnd.faces.scout') },
            { id: 'arete', label: t('rnd.faces.arete'), count: suggested, attention: highSuggested ? t('rnd.faces.highSuggested', { count: highSuggested }) : undefined },
            { id: 'housekeeping', label: t('rnd.faces.housekeeping') },
          ]}
        />
      </div>
    </footer>
  );
}
