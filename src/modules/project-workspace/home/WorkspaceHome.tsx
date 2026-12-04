import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCurrentApplication } from '@/modules/app-switcher';
import { CompanionCore, useCompanion } from '@/modules/companion';
import { useProjectSidebarState } from '@/modules/project-workspace/context/ProjectsStateContext';
import { PlacesMenu } from '@/modules/project-workspace/PlacesMenu';
import { RoadmapCircle } from '@/modules/roadmap';
import { SessionsBoard } from '@/modules/sidebar';
import { openStation } from '@/shared/cloudcliDoors';
import { HEAD_MENU_ROOM, HEAD_ROW, HOLDS_PLACES, ROADMAP_CIRCLE_AT_DESK, ROADMAP_CIRCLE_ON_PHONE, SCREEN_FRAME } from '@/shared/constants';
import { HeadToolsPlace, HeadToolsProvider } from '@/shared/context/HeadToolsContext';
import { useStationDoors } from '@/shared/context/StationLayerContext';
import { useHoopView } from '@/shared/hooks/useHoopView';
import type { Project, RecentConversationListItem, RoadmapStackRest } from '@/shared/types';
import { HoopViewSwitch } from '@/shared/ui';
import { cn, frameStartIn } from '@/shared/utils';

/** The side of the square Kaylee's docked core is drawn in, in px: on a phone, and larger at a desk, where the foot has the room. */
const CORE_SIZE = 60;
const CORE_SIZE_AT_DESK = 76;

/**
 * Where the roadmap's circle rests at the head, in the home's own pixels, at a desk and on a phone: its middle on the line Kaylee's core stands on at the
 * foot, so the two are one above the other. At a desk it is measured from the start of the home's frame (`frameStartIn`). The head is as tall as the
 * circle needs; the menu stands at its end.
 */
const CIRCLE_AT_DESK: RoadmapStackRest = ROADMAP_CIRCLE_AT_DESK;
const CIRCLE_ON_PHONE: RoadmapStackRest = ROADMAP_CIRCLE_ON_PHONE;

/** How far the head reaches below the circle's middle, in px: its radius, half an arc's band and a little air. */
const HEAD_BELOW_CIRCLE = 13;

/**
 * The air, in px, between the roadmap's circle and the first of the board's presses at the head's start side: past the circle's arcs,
 * which reach half a band beyond its radius, and under a finger past the presses' catch.
 */
const PRESSES_PAST_CIRCLE = 20;

type WorkspaceHomeProps = {
  /** Whether the home has been the page on screen at least once: its board reads the chats' feed from then on. */
  visited: boolean;
};

/**
 * THE SESSIONS HOME, the page `/home` shows: his chats laid out by folder across the page (`SessionsBoard`, the sidebar's simple list in another form), with
 * three marks at its corners. It is drawn over the held workspace and holds no state of its own: every press is one the workspace already has.
 *
 * ONE FRAME AT A DESK. The board stands in the middle of the window (1,180 px at most), and the head and the foot keep to the page's frame round it
 * (`SCREEN_FRAME`, 80rem), with the roadmap's circle at the frame's start: the four stand as one block, as they do in a window 1,280 px wide, never the
 * circle and the core at the window's left corners and the menu at its right with the board between them.
 *
 * - A CHAT, pressed, is brought forward in the workspace (`openChatInWorkspace`, the door Kaylee's own order to open a chat goes through). New chat is the
 *   workspace's new-chat screen; a chat closed or deleted here is let go of by the workspace as if its own list had removed it.
 * - KAYLEE'S CORE, docked at the foot on the start side, live as it is everywhere and drawn as a chat's core is (`CompanionCore`): the
 *   body with her conversation's context and the account's week as two rings on it. A press on the core opens the station; a press
 *   on the outer ring's band opens the account switcher; a long press brings up the wheel of places, held (`HOLDS_PLACES`).
 * - THE MENU, at the head's end, is the one way to every other place (`PlacesMenu`): it brings up the wheel of places (the screens, the
 *   station, the last chat, Settings, and the applications' acts under it). It is the same press, in the same row (`HEAD_ROW`) kept to
 *   the same frame (`SCREEN_FRAME`) as a page that is read, so it stands on the spot it has on R&D, Analytics and the rest.
 * - THE ROADMAP'S CIRCLE, at the head on the start side, over Kaylee's core: small until pressed, then the whole stack over the home (`RoadmapCircle`,
 *   which lies over the home's box and takes no press but the circle's while it is small).
 * - THE LIST'S SWITCH, at the head's end (`HoopViewSwitch`, as Bugs and Cerberus have theirs): the board's folders side by side, or the same
 *   folders one under another with a row per chat that also says its state, its project and when it last moved. Kept on this device
 *   (`useHoopView`, `home`), so a phone can keep the list while a desk keeps the board.
 * - THE BOARD'S OWN PRESSES, New chat, New folder and Closed, at the head's start side, the switch alone at its end: the board draws them
 *   into the head's place for a page's own presses (`HeadToolsPlace`, as a screen's stand in `ScreenHead`), so they are in reach however
 *   long the board or the list grows. They stand past the roadmap's circle, whose room the page keeps clear, and on a phone past the
 *   menu's press too. The home keeps a place of its own (`HeadToolsProvider` round it): the workspace held under it has a head and a
 *   place too, and the board's presses must never land there, nor a screen's here.
 *
 * The root is the workspace frame's own box (`pwa-status-clear fixed inset-0`, its bottom riding `--keyboard-height`), so in the home-screen app it clears
 * the status bar and lifts over the keyboard as the frame does.
 *
 * Rendered by `WorkspaceHomeLayer`, inside the shell's providers (Kaylee's among them).
 */
export function WorkspaceHome({ visited }: WorkspaceHomeProps) {
  const { t } = useTranslation();
  const { sidebarSharedProps } = useProjectSidebarState();
  const { projects, onNewSession, onSessionDelete, isMobile } = sidebarSharedProps;
  // The home's width, for where its frame starts at a desk: the roadmap's circle is placed in px and keeps its place in the frame.
  const homeRef = useRef<HTMLDivElement>(null);
  const [homeWidth, setHomeWidth] = useState(0);
  // Where the head's row lays its first press, in the home's own pixels (the head's box in the frame, then its padding): the board's
  // presses are moved on from there to stand past the roadmap's circle, which is placed in those pixels. Read with the width, since
  // the head's padding changes only where the width crosses a breakpoint.
  const headRef = useRef<HTMLElement>(null);
  const [headRowStart, setHeadRowStart] = useState(0);
  useLayoutEffect(() => {
    const box = homeRef.current;
    if (box === null) return undefined;
    const measure = () => {
      const home = box.getBoundingClientRect();
      setHomeWidth(Math.round(home.width));
      const head = headRef.current;
      if (head !== null) setHeadRowStart(Math.round(head.getBoundingClientRect().left - home.left + parseFloat(getComputedStyle(head).paddingLeft)));
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(box);
    return () => observer?.disconnect();
  }, []);
  // On a phone the head draws the menu's press at its start, and the circle stands that much further in.
  const circle = isMobile
    ? { ...CIRCLE_ON_PHONE, cx: CIRCLE_ON_PHONE.cx + HEAD_MENU_ROOM }
    : { ...CIRCLE_AT_DESK, cx: CIRCLE_AT_DESK.cx + frameStartIn(homeWidth) };
  const coreSize = isMobile ? CORE_SIZE : CORE_SIZE_AT_DESK;
  // How far the board's presses stand in from the head row's start: to just past the roadmap's circle, less the menu's press that
  // comes first on a phone (the same room the circle moves over by).
  const pressesInset = Math.max(0, circle.cx + circle.radius + PRESSES_PAST_CIRCLE - headRowStart - (isMobile ? HEAD_MENU_ROOM : 0));
  const doors = useStationDoors();
  // How many times the reader has come back from the station with its roadmap standing: the circle lies down from standing each time (`RoadmapCircle`).
  const [returns, setReturns] = useState(0);
  useEffect(() => doors.onShowingChange(() => {
    if (doors.homeShowing() && doors.takeRoadmapTravel('home')) setReturns((count) => count + 1);
  }), [doors]);
  const { picture } = useCompanion();
  const companionName = picture?.settings.name ?? t('companion.defaultName');
  // The board or the list, as this device last chose (the hoop's word is the board's here).
  const [view, setView] = useHoopView('home');

  const openChat = useCallback((chat: RecentConversationListItem) => doors.openChatInWorkspace(chat.sessionId), [doors]);
  // The workspace's own New chat: it stands the workspace on its new-chat screen while the home still covers it (its move is held), then the page follows.
  const newChat = useCallback((project: Project) => {
    onNewSession(project);
    doors.navigate('/');
  }, [onNewSession, doors]);
  const sessionRemoved = useCallback((sessionId: string) => onSessionDelete(sessionId), [onSessionDelete]);

  // An application put up from here (a row of the list, pressed) stands over the workspace, which this page covers: the workspace
  // comes forward so it is seen. Only a change of the application in front while the home is on screen; one already up stays under.
  const applicationId = useCurrentApplication()?.app.id ?? null;
  const shownApplicationRef = useRef(applicationId);
  useEffect(() => {
    const before = shownApplicationRef.current;
    shownApplicationRef.current = applicationId;
    if (applicationId !== null && applicationId !== before && doors.homeShowing()) doors.navigate(doors.workspacePath());
  }, [applicationId, doors]);

  return (
    <div
      ref={homeRef}
      data-workspace-home=""
      className="pwa-status-clear fixed inset-0 flex flex-col bg-background text-foreground"
      style={{ bottom: 'var(--keyboard-height, 0px)' }}
    >
      <HeadToolsProvider>
        {/* As tall as the roadmap's circle needs (it lies over the frame's start, `RoadmapCircle` below), the menu at its end: the row of every
            head, kept to the page's frame. */}
        <header ref={headRef} className={cn(HEAD_ROW, SCREEN_FRAME, 'justify-start')} style={{ height: circle.cy + circle.radius + HEAD_BELOW_CIRCLE }}>
          <PlacesMenu />
          {/* The board's own presses at the start side, past the roadmap's circle, drawn into the place by `SessionsBoard`: spaced as the
              row's (16 px under a finger, so each keeps its whole catch). */}
          <div className="flex items-start gap-3 finger:gap-4" style={{ marginLeft: pressesInset }}>
            <HeadToolsPlace />
          </div>
          {/* The list's switch, alone at the end side. */}
          <div className="ml-auto flex" data-home-view-switch="">
            <HoopViewSwitch view={view} onChange={setView} />
          </div>
        </header>

        <main className="scrollbar-thin min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-2 md:px-12">
          <h1 className="sr-only">{t('home.title')}</h1>
          <SessionsBoard
            projects={projects}
            enabled={visited}
            onOpenChat={openChat}
            onNewChat={newChat}
            onSessionRemoved={sessionRemoved}
            view={view === 'list' ? 'list' : 'board'}
          />
        </main>

        {/* At a desk the foot is taller for the larger core, which keeps its middle under the roadmap's circle (66 px into the frame): the foot
            keeps to the page's frame as the head does. */}
        <footer className="mx-auto flex h-[84px] w-full max-w-7xl flex-none items-center justify-between px-3 pb-[var(--safe-area-inset-bottom)] md:h-[100px] md:pl-7 md:pr-11">
          {/* The inner ring is a reading here (the conversation is the station's): the core's press takes its band, and only the outer
              ring's band, outside it, opens the account switcher. */}
          <CompanionCore
            size={coreSize}
            label={t('home.station', { name: companionName })}
            onPress={() => {
              // The roadmap goes with the reader: the station's stack arrives from this page's circle.
              doors.markRoadmapTravel('station');
              openStation(doors.navigate);
            }}
            layered={!isMobile}
            // Held, the core brings up the places, a fan from the foot on a phone: slide to one and let go.
            pressMarks={{ 'data-home-core': '', ...HOLDS_PLACES }}
          />
        </footer>

        <RoadmapCircle rest={circle} returns={returns} />
      </HeadToolsProvider>
    </div>
  );
}
