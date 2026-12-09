import { useContext } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { PLACE_GROUPS, SCREEN_FRAME } from '@/shared/constants';
import { createStableContext } from '@/shared/context/stableContext';
import type { PlaceGroupId } from '@/shared/types';
import { Tabs } from '@/shared/ui';
import { cn } from '@/shared/utils';

type PlaceStripValue = {
  /** The grouped place the screen on show is a face of; null on a screen that is a place by itself. */
  group: PlaceGroupId | null;
  /** The face on screen, by its id in `PLACE_GROUPS`; null with no group. */
  face: string | null;
  /** Turns the place to another of its faces. */
  pick: (face: string) => void;
  /** Which of the R&D view's faces is turned to: At work (every agent running now), the scout, Arete (Optimizations), Housekeeping or Heal. */
  rndFace: 'atwork' | 'rnd' | 'arete' | 'housekeeping' | 'heal';
  /** Which of the Roadmap view's faces is turned to: the tree from its goal, the Stack, or what is In flight. */
  roadmapFace: 'path' | 'stack' | 'inFlight';
  /** Turns the Roadmap view to a face without going anywhere (a landing or a card press inside it, which is already on that view). */
  turnRoadmap: (face: 'path' | 'stack' | 'inFlight') => void;
  /** Which of the Inbox view's sections is turned to: the memories proposed, or the roadmap's asks. */
  inboxSection: 'memory' | 'roadmap';
  /** Which of the Analytics view's faces is turned to: the day's summary, or the analytics' own sections. */
  insightsFace: 'today' | 'analytics';
};

const PlaceStripContext = createStableContext<PlaceStripValue | null>(import.meta.hot, 'PlaceStripContext', null);

/** The navigation says which face is on screen and how to turn to another. Mounted by project-workspace's `PlacesProvider`. */
export function PlaceStripProvider({ value, children }: { value: PlaceStripValue; children: ReactNode }) {
  return <PlaceStripContext.Provider value={value}>{children}</PlaceStripContext.Provider>;
}

/** The face on screen and the press that turns the place; null outside the workspace (a fixture, a case). */
export function usePlaceStrip(): PlaceStripValue | null {
  return useContext(PlaceStripContext);
}

type PlaceStripProps = {
  /** A count beside a face's name (what waits there), for the faces whose owner has one in hand. */
  counts?: Record<string, number | undefined>;
  /** Words for a count that wants a look, said as that face's attention. */
  attention?: Record<string, string | undefined>;
};

/**
 * A GROUPED PLACE'S STRIP: one row of tabs under the head, the same on each of its faces, so several screens are one place and not
 * several (`PLACE_GROUPS`: Autopilot, Roadmap, Cerberus, Insights). Each face is the screen it always was; the strip only turns
 * between them. It draws nothing on a screen that is a place by itself, and nothing outside the workspace.
 *
 * Drawn by project-workspace's `WorkspaceMain` under the screen's head (which hands it the Roadmap's In flight count), by the kanban module's `KanbanPanel` under the Bugs head, and
 * by the rnd module's `RndPlace` over its faces (which hands it Arete's count).
 */
export function PlaceStrip({ counts, attention }: PlaceStripProps) {
  const { t } = useTranslation();
  const strip = usePlaceStrip();
  if (strip === null || strip.group === null || strip.face === null) return null;
  const group = PLACE_GROUPS[strip.group];
  return (
    <div className="flex-none border-b border-border" data-place-strip={strip.group} data-place-face={strip.face} data-autopilot-strip={strip.group === 'autopilot' ? strip.face : undefined}>
      <div className={cn(SCREEN_FRAME, 'flex items-center py-2')}>
        {/* Under a finger each face is a 44 px press, its word on one line; a strip wider than a phone scrolls under its own edge. */}
        <div className="scrollbar-none min-w-0 overflow-x-auto [&_[role=tab]]:whitespace-nowrap finger:[&_[role=tab]]:min-h-11">
          <Tabs
            variant="segmented"
            ariaLabel={t('places.groups.' + strip.group, { defaultValue: group.label })}
            active={strip.face}
            onChange={strip.pick}
            tabs={group.faces.map((face) => ({ id: face.id, label: t('places.faces.' + face.id, { defaultValue: face.label }), count: counts?.[face.id], attention: attention?.[face.id] }))}
          />
        </div>
      </div>
    </div>
  );
}
