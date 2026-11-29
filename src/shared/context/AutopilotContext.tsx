import { useContext } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { AUTOPILOT_FACES, SCREEN_FRAME } from '@/shared/constants';
import { createStableContext } from '@/shared/context/stableContext';
import type { AutopilotFace } from '@/shared/types';
import { Tabs } from '@/shared/ui';
import { cn } from '@/shared/utils';

type AutopilotValue = {
  /** The face on screen. */
  face: AutopilotFace;
  /** Turns the place to a face. */
  pick: (face: AutopilotFace) => void;
};

const AutopilotContext = createStableContext<AutopilotValue | null>(import.meta.hot, 'AutopilotContext', null);

/** The workspace says which face is on screen and how to turn to another. Mounted by project-workspace's `WorkspaceMain`. */
export function AutopilotProvider({ value, children }: { value: AutopilotValue; children: ReactNode }) {
  return <AutopilotContext.Provider value={value}>{children}</AutopilotContext.Provider>;
}

/** The face on screen and the press that turns the place; null outside the workspace (a fixture, a case). */
export function useAutopilot(): AutopilotValue | null {
  return useContext(AutopilotContext);
}

type AutopilotStripProps = {
  /** A count beside a face's name (what waits there), for the faces whose owner has one in hand. */
  counts?: Partial<Record<AutopilotFace, number>>;
  /** Words for a count that wants a look, said as that face's attention. */
  attention?: Partial<Record<AutopilotFace, string>>;
};

/**
 * THE AUTOPILOT PLACE'S STRIP: one row of tabs under the head, the same on each of its faces, so the work that runs itself is one
 * place with four faces and not four places. Bugs · R&D · Arete · Heal. Each face is the screen it always was; the strip only turns
 * between them. It draws nothing outside the workspace.
 *
 * Drawn by the kanban module's `KanbanPanel` (under the Bugs head) and the rnd module's `RndPlace` (over its three faces).
 */
export function AutopilotStrip({ counts, attention }: AutopilotStripProps) {
  const { t } = useTranslation();
  const autopilot = useAutopilot();
  if (autopilot === null) return null;
  const names: Record<AutopilotFace, string> = {
    bugs: t('autopilot.faces.bugs', { defaultValue: 'Bugs' }),
    rnd: t('autopilot.faces.rnd', { defaultValue: 'R&D' }),
    arete: t('autopilot.faces.arete', { defaultValue: 'Arete' }),
    heal: t('autopilot.faces.heal', { defaultValue: 'Heal' }),
  };
  return (
    <div className="border-border flex-none border-b" data-autopilot-strip={autopilot.face}>
      <div className={cn(SCREEN_FRAME, 'flex items-center py-2')}>
        {/* Under a finger each face is a 44 px press, its word on one line. */}
        <div className="finger:[&_[role=tab]]:min-h-11 min-w-0 [&_[role=tab]]:whitespace-nowrap">
        <Tabs
          variant="segmented"
          ariaLabel={t('autopilot.label', { defaultValue: 'Autopilot' })}
          active={autopilot.face}
          onChange={(id) => autopilot.pick(AUTOPILOT_FACES.find((face) => face === id) ?? 'bugs')}
          tabs={AUTOPILOT_FACES.map((face) => ({ id: face, label: names[face], count: counts?.[face], attention: attention?.[face] }))}
        />
        </div>
      </div>
    </div>
  );
}
