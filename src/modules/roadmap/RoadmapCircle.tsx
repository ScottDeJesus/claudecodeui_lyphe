import { X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useDispatcherPlans } from '@/modules/dispatcher';
import { RoadmapDialogHost } from '@/modules/roadmap/RoadmapDialogHost';
import { StackOf } from '@/modules/roadmap/stack/StackOf';
import { useIsPageHeld } from '@/shared/context/HeldPageContext';
import { useHostWindow } from '@/shared/context/HostWindowContext';
import { useRevealCard } from '@/shared/hooks/useRevealCard';
import type { RoadmapStackRest } from '@/shared/types';
import { Button } from '@/shared/ui';
import { OWNS_ESCAPE, modalInFrontHoldsEscape } from '@/shared/ui/overlayEscape';
import { cn } from '@/shared/utils';

type RoadmapCircleProps = {
  /** Where the circle rests, in the pixels of the box this is laid over: its middle and its radius. The page keeps that place clear for it. */
  rest: RoadmapStackRest;
  /**
   * How many times the reader has come back to this page from one where the stack stood: each time the count goes up, the circle is shown
   * standing for an instant and lies down into its place, so the one drawing is seen to come back. Absent, or zero: it is simply there.
   */
  returns?: number;
};

/**
 * WHAT IS IN FLIGHT, ON A PAGE THAT IS NOT THE ROADMAP'S: one small circle that takes little room until it is pressed. The circle is the In flight
 * board's plans seen from above, whichever roadmap or project they belong to, an arc for each: what is finished and not yet dismissed (in the positive
 * colour), what is being built, and what is held. One press, or one tap, stands it up as the ring over the page (`StackOf`), in the same drawing, where
 * each can be started, queued, held or put away. STANDING, IT IS A POP-OUT over the dimmed page, never a page of its own: one × at its corner,
 * Escape, or a press on the dimmed page puts it away, and it draws no back arrow, its cards included (`StackOf`'s `cardBack`), so the page's
 * own way back is the only arrow on screen.
 *
 * IT LIES OVER ITS OWNER'S WHOLE BOX (`absolute inset-0`, so the owner is a positioned box) and takes no press but the circle's while it is small: the
 * page under it stays in reach. Standing, it is fixed over the window and states that it owns Escape (`OWNS_ESCAPE`, present only while
 * it stands). Its own Escape stands down for whatever is open in front of it: a feature's card, one of the roadmap's dialogs.
 *
 * Nothing is drawn while nothing is in flight: the lane's picture still on its way, or no plan on it.
 *
 * The roadmap's dialogs (a feature's questions) open over the page through `RoadmapDialogHost`.
 *
 * Exported through the roadmap barrel for project-workspace's sessions home (`WorkspaceHome`), at its head's start side, its chat desk (`ChatDesk`),
 * over the chat's core, and the station's phone arrangement.
 */
export function RoadmapCircle({ rest, returns }: RoadmapCircleProps) {
  const { t } = useTranslation();
  const { plans } = useDispatcherPlans();
  const hostWindow = useHostWindow();
  const isPageHeld = useIsPageHeld();
  const reveal = useRevealCard();
  const rootRef = useRef<HTMLDivElement>(null);
  // Whether the stack stands over the page. His press alone says so: nothing in the picture stands it up or lays it down.
  const [standing, setStanding] = useState(false);
  const layDown = useCallback(() => setStanding(false), []);

  const drawable = plans.length > 0;
  // The last plan leaving while the ring stands leaves nothing standing.
  if (!drawable && standing) setStanding(false);

  // Escape lays it down, unless something in front of it owns the key (the open card, a dialog) or its page is held under another.
  useEffect(() => {
    if (!standing) return undefined;
    const hostDocument = hostWindow.document;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || isPageHeld()) return;
      event.preventDefault();
      if (modalInFrontHoldsEscape(rootRef.current, hostDocument)) return;
      event.stopPropagation();
      layDown();
    };
    hostWindow.addEventListener('keydown', onKeyDown, true);
    return () => hostWindow.removeEventListener('keydown', onKeyDown, true);
  }, [standing, hostWindow, isPageHeld, layDown]);

  // While it stands, the document says so, for what lies outside this page's own box to dim with it (the navigation's rail).
  useEffect(() => {
    if (!standing) return undefined;
    document.documentElement.setAttribute('data-roadmap-popout', '');
    return () => document.documentElement.removeAttribute('data-roadmap-popout');
  }, [standing]);

  if (!drawable) return null;
  return (
    <>
      {/* Standing, the page under the pop-out is dimmed, and a press on it puts the pop-out away. */}
      {standing && <div data-roadmap-circle-scrim="" aria-hidden="true" className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px]" onClick={layDown} />}
      <div
        ref={rootRef}
        data-roadmap-circle={standing ? 'standing' : 'small'}
        {...(standing ? { ...OWNS_ESCAPE, role: 'dialog', 'aria-modal': true, 'aria-label': t('roadmap.stack.openInFlight', { count: plans.length }) } : {})}
        className={cn(
          standing
            ? 'fixed inset-3 z-50 overflow-hidden rounded-2xl border border-border bg-background shadow-2xl md:inset-x-[6vw] md:inset-y-[5vh]'
            : 'pointer-events-none absolute inset-0',
        )}
      >
        <RoadmapDialogHost onOpenCard={reveal}>
          {() => (
            <StackOf
              rest={rest}
              standing={standing}
              onStand={() => setStanding(true)}
              returns={returns}
              restLabel={t('roadmap.stack.openInFlight', { count: plans.length })}
              cardBack={false}
            />
          )}
        </RoadmapDialogHost>
        {standing && (
          <Button
            data-roadmap-circle-close
            variant="outline"
            size="icon"
            className="absolute right-3 top-3 z-20 size-9 bg-background finger:size-11"
            aria-label={t('roadmap.stack.close', { defaultValue: 'Close' })}
            title={t('roadmap.stack.close', { defaultValue: 'Close' })}
            onClick={layDown}
          >
            <X aria-hidden="true" />
          </Button>
        )}
      </div>
    </>
  );
}
