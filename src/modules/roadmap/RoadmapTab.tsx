import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useDispatcherPlans } from '@/modules/dispatcher';
import { useRoadmap } from '@/modules/roadmap/hooks/useRoadmap';
import { RoadmapStackFace } from '@/modules/roadmap/RoadmapStackFace';
import { RoadmapTreeFace } from '@/modules/roadmap/RoadmapTreeFace';
import { RunnerPanel } from '@/modules/runner-tab';
import { SCREEN_FRAME } from '@/shared/constants';
import { usePlaceStrip } from '@/shared/context/PlaceStripContext';
import { Spinner, Tabs } from '@/shared/ui';
import { cn } from '@/shared/utils';

/** The tab's three faces: the roadmap as a tree from its goal, the ring of its features (finished, being built, ready to start), and the live cards of what is in flight. */
type Face = 'path' | 'stack' | 'inFlight';

type RoadmapTabProps = {
  /** The plan a `?runner=` landing named, held by `useRunnerLanding` until its card has been brought into view; `null` on every ordinary visit. */
  revealPlan: string | null;
  /** Called once the reveal has run, whether or not a card was found, so the workspace retires the request. */
  onRevealed: () => void;
  /** The roadmap a `?roadmap=` landing named, held by `useRunnerLanding` until this tab has tried to select it; `null` on every ordinary visit. */
  openRoadmap: string | null;
  /** Called once the landing has run, whether or not the roadmap exists, so the workspace retires the request. */
  onRoadmapOpened: () => void;
  /** The face a visit opens on: In flight, unless the surface names the other (the Roadmap widget at full screen names `path`). */
  startFace?: Face;
};

/**
 * The Roadmap tab: its three faces. IN THE WORKSPACE THEY ARE FACES OF THE ROADMAP PLACE'S ONE STRIP (`PlaceStrip`, beside Asks and
 * Universe), which says the face and turns it, and this tab draws no switch of its own (the operator, 2026-12-08: fix the double
 * tabs; a second row of tabs stood under the place's, with Roadmap in both). Outside the workspace (a fixture, a case) it keeps
 * its own segmented switch and its own face. Roadmap is the tree from the goal
 * (`RoadmapTreeFace`, in viewport fit); Stack is one ring of the roadmap's features, the ones finished and not yet dismissed,
 * being built, or ready to be started (`RoadmapStackFace`); In flight is the live cards (`RunnerPanel`, mounted whole beneath the switch with only a
 * reveal handed down). A visit opens on In flight (`startFace`); the Roadmap widget at full screen opens on Roadmap,
 * the face its column body was already showing. In flight carries a pill and the amber — the cards
 * drawn, and the sentence for the prompts waiting on the operator — so the switch says where the
 * urgent thing is before he turns to it.
 *
 * Both ways onto a card land on In flight: a `?runner=<plan>` landing, whose arrival turns the strip (`useRunnerLanding`, in the
 * commit that hands the plan down), and a feature's "Open its card" or "Answer" on the Roadmap face,
 * which turns it and hands the plan down the same way. `RunnerPanel` does the reveal in both cases and
 * calls back once it has tried; this tab retires whichever request it was handed.
 *
 * A `?roadmap=<name>` landing is the other way in, onto the Roadmap face. THE LANDINGS TURN THE STRIP WHERE THEY ARRIVE
 * (`useRunnerLanding`, once per landing), NEVER HERE: the strip is drawn and pressable before this lazily loaded tab mounts, and a
 * view's memory starts empty at every mount, so a turn made here would undo a press made in that window (card: Tapping In flight on
 * the roadmap page can be undone while the page is still loading, 2026-12-09). This tab shows the face the strip says, and once the
 * picture has been read it selects that roadmap and retires the request. A name the picture lacks selects nothing and is retired all the same:
 * the tab opens on the roadmap that was already on screen.
 *
 * Used by `WorkspaceMain` (project-workspace) as the `runner` tab's pane, through the module's barrel (lazily,
 * `lazyRoadmapTab`).
 */
export function RoadmapTab({ revealPlan, onRevealed, openRoadmap, onRoadmapOpened, startFace = 'inFlight' }: RoadmapTabProps) {
  const { t } = useTranslation();
  const { count, waiting } = useDispatcherPlans();
  const { picture, roadmaps, selected, select } = useRoadmap();
  // The face he stands on: the workspace's to say (the place's strip), this tab's own outside it, where every visit opens on `startFace`.
  const strip = usePlaceStrip();
  const [ownFace, setOwnFace] = useState<Face>(startFace);
  const face: Face = strip === null ? ownFace : strip.roadmapFace;
  const turnRoadmap = strip?.turnRoadmap ?? null;
  const setFace = useCallback((next: Face) => {
    if (turnRoadmap === null) setOwnFace(next);
    else turnRoadmap(next);
  }, [turnRoadmap]);
  // The plan a card press asked to see, held until `RunnerPanel` has tried to bring its card into view. A
  // landing's plan arrives as a prop and is the workspace's to retire; this is the same request made from
  // inside the tab, which only this tab can hold. Never both at once in practice, and a landing wins.
  const [requestedPlan, setRequestedPlan] = useState<string | null>(null);

  // His own press on the tree or the Stack answers any request still pending — a landing's plan the workspace holds, or a card
  // press waiting on `RunnerPanel`'s lazy chunk — so both are retired, and no reveal can fire later on a plain visit to In flight or
  // after a trip to another tab. The first commit counts as arriving on a face (`lastStood` starts empty): a press made on the strip
  // before this lazy tab mounted declines a landing's plan just as a press made after it does.
  const lastStood = useRef<Face | null>(null);
  useLayoutEffect(() => {
    const turnedAway = lastStood.current !== face && face !== 'inFlight';
    lastStood.current = face;
    if (!turnedAway) return;
    // oxlint-disable-next-line react/set-state-in-effect -- retires a request his press on the strip (an external store) answered
    if (requestedPlan !== null) setRequestedPlan(null);
    if (revealPlan !== null) onRevealed();
  }, [face, requestedPlan, revealPlan, onRevealed]);

  // Stable on purpose: `RunnerPanel`'s reveal effect lists it as a dependency, and a fresh identity per
  // render would re-run a reveal the request had already retired. Retires both kinds of request.
  const handleRevealed = useCallback(() => {
    setRequestedPlan(null);
    onRevealed();
  }, [onRevealed]);

  // The press on this tab's own switch (outside the workspace); the effect above retires what a turn away from In flight answers.
  const showFace = (id: string) => setFace(id === 'inFlight' ? 'inFlight' : id === 'stack' ? 'stack' : 'path');

  // The `?roadmap=` landing's selection, answered once there is something to answer it with (the strip
  // was turned where the landing arrived). It waits for the picture: until the lane's first reading lands there is
  // no telling a roadmap that is absent from one not yet read. And it waits for `selected` when the
  // roadmap exists: `selected` is `null` until the preferences have settled (`useRoadmap`), and a pick
  // written on a cold mirror is overwritten by the hydrate that follows. A name the picture lacks needs
  // neither wait — it selects nothing — and is retired at once, so a stale link opens the tab and changes
  // nothing.
  useEffect(() => {
    if (openRoadmap === null || picture === null) return;
    const exists = roadmaps.some((roadmap) => roadmap.name === openRoadmap);
    if (exists && selected === null) return;
    if (exists) select(openRoadmap);
    onRoadmapOpened();
  }, [openRoadmap, picture, roadmaps, selected, select, onRoadmapOpened]);

  // Stable too: the Roadmap face holds it for the feature dialog's Open its card and Answer on its card.
  const openCard = useCallback((plan: string) => {
    setRequestedPlan(plan);
    setFace('inFlight');
  }, [setFace]);

  return (
    <div className="flex h-full min-h-0 flex-col" data-roadmap-tab={face}>
      {/* The switch's rule runs the window's width; the switch keeps to the page's frame (`SCREEN_FRAME`), under the head that
          does. The tree and the ring under it stand in the middle of the window, as the frame does. */}
      {strip === null && (
      <div className="shrink-0 border-b border-border">
        <div className={cn(SCREEN_FRAME, 'flex items-center py-2.5')}>
          {/* Under a finger each face is a 44 px press, as on the other screens' strips. */}
          <div className="min-w-0 finger:[&_[role=tab]]:min-h-11">
          <Tabs
            ariaLabel={t('roadmap.faces.label')}
            tabs={[
              { id: 'path', label: t('roadmap.faces.path') },
              { id: 'stack', label: t('roadmap.faces.stack') },
              {
                id: 'inFlight',
                label: t('roadmap.faces.inFlight'),
                // No pill at zero, and the amber (with its sentence) only while a prompt waits on the operator.
                count: count > 0 ? count : undefined,
                attention: waiting > 0 ? t('runner.waiting', { count: waiting }) : undefined,
              },
            ]}
            active={face}
            onChange={showFace}
          />
          </div>
        </div>
      </div>
      )}

      <div className="min-h-0 flex-1">
        {face === 'path' ? (
          <RoadmapTreeFace fit="viewport" openCard={openCard} />
        ) : face === 'stack' ? (
          <RoadmapStackFace openCard={openCard} />
        ) : (
          // The live cards load the first time the face is drawn; the switch above stays put while they do.
          <Suspense fallback={<div className="grid h-full place-items-center"><Spinner /></div>}>
            <RunnerPanel revealPlan={revealPlan ?? requestedPlan} onRevealed={handleRevealed} />
          </Suspense>
        )}
      </div>
    </div>
  );
}
