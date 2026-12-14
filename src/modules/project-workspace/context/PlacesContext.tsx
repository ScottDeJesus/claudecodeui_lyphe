import { Bot, House, MessageSquare, Settings, UserRound } from 'lucide-react';
import { Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { matchPath, useLocation } from 'react-router-dom';

import { useAccountsContext } from '@/modules/accounts';
import { useBackToWorkspace, useCurrentApplication, useSwitcherActions } from '@/modules/app-switcher';
import { useCerberusNeeds } from '@/modules/cerberus';
import { useChatHost } from '@/modules/chat-host';
import { useClaudeUpdateLine } from '@/modules/claude-updates';
import { usePaletteOps } from '@/modules/command-palette';
import { useCompanion } from '@/modules/companion';
import { useDispatcherPlans } from '@/modules/dispatcher';
import { useInboxWaiting } from '@/modules/inbox';
import { ProjectCreationWizard } from '@/modules/project-creation-wizard';
import { useProjectEffectsState, useProjectMainState } from '@/modules/project-workspace/context/ProjectsStateContext';
import { useAutopilotPulse } from '@/modules/project-workspace/hooks/useAutopilotPulse';
import { useWorkspaceViews } from '@/modules/project-workspace/hooks/useWorkspaceViews';
import { PlaceTrail } from '@/modules/project-workspace/places/PlaceTrail';
import type { DialSeat } from '@/modules/project-workspace/places/PlacesDial';
import { PlacesRail } from '@/modules/project-workspace/places/PlacesRail';
import { StationGlyph } from '@/modules/project-workspace/places/StationGlyph';
import { useRndMark } from '@/modules/rnd';
import { openHome, openStation } from '@/shared/cloudcliDoors';
import { NEW_PROJECT_EVENT, PLACE_GROUPS, PLACE_GROUP_KEY } from '@/shared/constants';
import { WayBackProvider } from '@/shared/context/HeadBackContext';
import { PlaceStripProvider } from '@/shared/context/PlaceStripContext';
import { useAwaitingInputSessionIdSet } from '@/shared/context/SessionProtectionContext';
import { createStableContext } from '@/shared/context/stableContext';
import { useHomeShowing, useStationDoors, useStationShowing } from '@/shared/context/StationLayerContext';
import { useSetUiPreference, useUiPreferences } from '@/shared/context/UiPreferencesContext';
import { useDeviceSettings } from '@/shared/hooks/useDeviceSettings';
import { useVersionCheck } from '@/shared/hooks/useVersionCheck';
import type { AppTab, AutopilotPulse, ChatDoor, Place, PlaceGroupId, PlaceId, PlaceMark, PlaceTrailStep, SettingsMainTab, WayBack } from '@/shared/types';
import { getSessionTitle, rememberedGroupFace } from '@/shared/utils';

/** The grouped places, in the navigation's order. */
const GROUP_IDS: readonly PlaceGroupId[] = ['roadmap', 'autopilot', 'cerberus', 'insights'];
/** The screen whose glyph a group's mark wears (Autopilot wears its own). */
const GROUP_LEAD: Record<PlaceGroupId, PlaceId> = { roadmap: 'roadmap', autopilot: 'bugs', cerberus: 'cerberus', insights: 'analytics' };

const SCREEN_PLACES: ReadonlyArray<{ id: PlaceId; tab: AppTab; ring: Place['ring'] }> = [
  { id: 'roadmap', tab: 'runner', ring: 'inner' },
  { id: 'bugs', tab: 'kanban', ring: 'inner' },
  { id: 'suite', tab: 'suite', ring: 'outer' },
  { id: 'rnd', tab: 'rnd', ring: 'outer' },
  { id: 'cerberus', tab: 'cerberus', ring: 'outer' },
  { id: 'analytics', tab: 'analytics', ring: 'outer' },
  { id: 'inbox', tab: 'inbox', ring: 'outer' },
  { id: 'api', tab: 'api', ring: 'outer' },
  { id: 'universe', tab: 'universe', ring: 'outer' },
  { id: 'schedules', tab: 'schedules', ring: 'outer' },
  { id: 'rules', tab: 'rules', ring: 'outer' },
];

/** The seats kept empty on the dials while their place is not there (Kaylee Station put away, no last chat yet): a ring's count never changes, so no other place's angle moves. */
const STATION_SEAT: DialSeat = { id: 'station', ring: 'inner' };
const CHAT_SEAT: DialSeat = { id: 'chat', ring: 'inner' };
/** Whether a seat is taken: a place stands on it. */
const isPlace = (seat: DialSeat): seat is Place => 'go' in seat;

/** How many places the trail keeps, the newest last: as many as a course can name side by side. */
const TRAIL_LENGTH = 6;

/** How many places the way back keeps behind the reader, the newest last: far more than anyone steps back through in one sitting. */
const WAY_BACK_LENGTH = 50;
/** How long a step back waits to be stood on, in ms: arriving there later is a step of its own, as if the door had never been asked. */
const BACK_GOOD_MS = 4000;

/** How long a press must rest on a back arrow, or on Kaylee's core, before it is a hold, in ms; and how far it may drift and still be one. */
const HOLD_MS = 450;
const HOLD_SLOP_PX = 8;

/** The fields a key is typed into: there the backtick is a character, never the navigation's key. */
const TYPING_SELECTOR = [
  'textarea',
  'select',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="textbox"]',
  'input:not([type="button"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="submit"]):not([type="reset"])',
].join(', ');

/** A chat door that opens nothing, for the switcher's list of acts, whose Chat act the places leave out (it floats the chat, the chat's own to do). */
const NO_CHAT_DOOR: ChatDoor = { floating: false, unread: false, toggle: () => {}, collapse: () => {} };

/** The trail with `step` stood on: the newest last, each place once (a place come back to moves to the end), as long as it may be. */
function walkedTo(trail: PlaceTrailStep[], step: PlaceTrailStep): PlaceTrailStep[] {
  const last = trail.at(-1);
  // The same place renamed (a chat's title read in after it opened): the step keeps its place and takes the new name.
  if (last?.key === step.key) return [...trail.slice(0, -1), step];
  return [...trail.filter((each) => each.key !== step.key), step].slice(-TRAIL_LENGTH);
}

/**
 * The way back with `step` stood on. The same place renamed keeps its spot and takes the new name. Stood on by a step back (`back`),
 * everything walked after the place gone back to comes off, as a browser's back takes it off, so the next press goes one further
 * back and never forward to where the reader just was. Any other step goes on the end, a place come to again added again.
 */
function steppedTo(course: PlaceTrailStep[], step: PlaceTrailStep, back: boolean): PlaceTrailStep[] {
  if (course.at(-1)?.key === step.key) return [...course.slice(0, -1), step];
  const at = back ? course.map((each) => each.key).lastIndexOf(step.key) : -1;
  if (at >= 0) return [...course.slice(0, at), step];
  return [...course, step].slice(-WAY_BACK_LENGTH);
}

type PlacesValue = {
  /** Every place the navigation leads to, in the navigation's order: the dial's inner ring's, then its outer's. */
  places: Place[];
  /** Every seat round the dials, in the navigation's order: `places`, and the seats left empty for a place that is not there now (`PlacesDial`'s `seats`). */
  seats: DialSeat[];
  /**
   * The places away from here with something waiting that the menu shows: each is a bead on the menu's dial at its bearing
   * (`PlacesDial`). The app's own newer release stays on Settings in the rail: it is news to read there, not a word owed on every page.
   */
  waiting: Place[];
  /**
   * What waits elsewhere, gathered for the menu's press that brings the rail out: `owed` while any place in `waiting` owes a word, else `done`
   * while one has finished work unseen, its words naming each such place; null while nothing waits.
   */
  menuMark: PlaceMark | null;
  /** Autopilot as the dial says it: working now, and what last landed. */
  pulse: AutopilotPulse;
  /** Opens the new-project wizard, which makes a folder a project: the door the old sidebar's plus was. */
  newProject: () => void;
  /**
   * Whether the navigation stands as the rail down the left edge of every page (`PlacesRail`): the reader's choice (`placesRail`), at a
   * desk only. While it does, the menu in each head's corner (`PlacesMenu`) draws nothing: the rail is the way to every place.
   */
  rail: boolean;
  /**
   * Whether this is a phone, where the rail is a drawer over the page that the menu's press brings out (`showRail`) and the same press at
   * the drawer's head, a place chosen, Escape or a press off it puts away.
   */
  drawer: boolean;
  /** The menu's press where the rail is not showing: stands it again at a desk (the reader's `placesRail`), brings the drawer out on a phone. */
  showRail: () => void;
};

const PlacesContext = createStableContext<PlacesValue | null>(import.meta.hot, 'PlacesContext', null);

/**
 * The places the navigation leads to, and their doors. Read by this module's `PlacesMenu` (the press that brings the rail out)
 * and its `ProjectCommandPalette` (whose Places group lists them first). Throws outside `PlacesProvider`, so a reader placed wrong
 * fails at once.
 */
export function usePlaces(): PlacesValue {
  const value = useContext(PlacesContext);
  if (!value) throw new Error('usePlaces must be used within a PlacesProvider');
  return value;
}

/**
 * THE APP'S NAVIGATION, held once for every page: what the places are, where the reader is among them, where they have been, and
 * the two things that take them elsewhere. Rendered by this module's `ProjectWorkspaceShell` round the workspace's frame, the station
 * and the sessions home, inside the providers it reads (the pages' doors, the projects' state, the applications, Kaylee's picture).
 *
 * THE PLACES are listed by the rail (`PlacesRail`); on a phone the menu's press (`PlacesMenu`) brings the rail out. Both presses wear
 * the places dial (`PlacesDial`): the five places visited most on its inner ring at fixed bearings (Home at the top, then the station,
 * the Roadmap, Bugs and the last chat round clockwise) and the rest on its outer.
 *
 * THE TRAIL is the places the reader has stood on in this page's life, newest last, each once: a page, a screen of the workspace, a
 * chat. Recorded as the page, the screen or the chat changes; drawn as a course (`PlaceTrail`) when a back arrow that says it holds
 * it (`HOLDS_TRAIL`: every head's) is held, so a reader steps back several places in one press.
 *
 * THE WAY BACK is a plain press of that arrow, and Escape with it (`WayBackProvider`, read by every head): to the place stood on
 * before this one, as a browser's back goes. It keeps every place in the order stood on (a place come to again is on it again), and
 * a step back takes off what was walked after the place gone back to, so each press goes one further back and never forward to where
 * the reader just was; a place picked on the held trail is a step back the same way. With nothing behind (the app opened here) it
 * goes to Kaylee Station when that was the last page over the workspace, else the sessions home, as every back arrow did before; at
 * the station itself, to the sessions home. The station's own back arrow takes it too, once its panel is put away (`StationShell`).
 *
 * EVERY GO IS A DOOR THE APP ALREADY HAS: a page is `openHome` or `openStation`; a screen is the workspace's view brought forward at
 * the address it held (an application over the workspace stepped back first, as Kaylee's own opens do); a chat is the station's
 * "Open the chat" door (`openChatInWorkspace`), the one her orders use; the last chat is the chat's own host floating it in its panel
 * (`useChatHost().open`), over whatever page is on screen; Settings is the workspace's dialog.
 *
 * WHAT WAITS AT A PLACE IS MARKED ON IT (`Place.mark`), each figure the one its own screen already reads, so a mark and the screen it
 * leads to never tell two stories: other chats waiting on an answer (the home), Kaylee's draft (the station), the roadmap's asks or its
 * whole lane finished, the last chat's question or its reply landed unseen, the checks that need a person (Cerberus), the Inbox's count, R&D's yeses and what it filed since he last stood there,
 * and Settings while the server must be restarted or an update is on offer (pressed then, it opens on the tab that says so). The marks
 * of the places away from here stand on the menu's dial, each a bead at its place's bearing (`waiting`), and gathered they are the
 * menu's description (`menuMark`).
 *
 * IT ALSO HOLDS THE NEW-PROJECT WIZARD (`newProject`): the old sidebar's plus was its only door, and no screen draws that sidebar
 * now. The rail offers it under its places and the palette among its acts.
 */
export function PlacesProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const doors = useStationDoors();
  const stationShowing = useStationShowing();
  const homeShowing = useHomeShowing();
  const { selectedSession, activeTab } = useProjectMainState();
  const { setActiveTab, openSettings } = useProjectEffectsState();
  const { views } = useWorkspaceViews();
  const covered = useCurrentApplication() !== null;
  const backToWorkspace = useBackToWorkspace();
  const switcherActs = useSwitcherActions(NO_CHAT_DOOR);
  // The rail shown or hidden: the reader's choice, and a desk's only (a phone has no width to give a rail).
  const { placesRail, placesRailNames, hideKayleeStation } = useUiPreferences();
  const setPreference = useSetUiPreference();
  const { isMobile } = useDeviceSettings({ trackPWA: false });
  // At a desk the rail's column always stands: whole, or folded to its head's press alone (the reader's `placesRail`), so the press that
  // hides it and the press that shows it are one press on one spot.
  const rail = !isMobile;
  const railFolded = !placesRail;
  const railNames = placesRailNames;
  const toggleRailNames = useCallback(() => setPreference('placesRailNames', !railNames), [setPreference, railNames]);
  // On a phone the same choice is a drawer the menu brings out and puts away, never a column the page gives width to.
  const drawer = isMobile;
  // Whether the drawer is out.
  const [drawerOut, setDrawerOut] = useState(false);
  const hideDrawer = useCallback(() => setDrawerOut(false), []);
  const showRail = useCallback(() => {
    if (isMobile) setDrawerOut(true);
    else setPreference('placesRail', true);
  }, [isMobile, setPreference]);
  const foldRail = useCallback(() => setPreference('placesRail', !placesRail), [setPreference, placesRail]);

  const homeName = t('home.title', { defaultValue: 'Home' });
  const stationName = t('station.title', { defaultValue: 'Kaylee Station' });
  const sessionId = selectedSession?.id ?? null;
  const sessionTitle = selectedSession ? getSessionTitle(selectedSession) : null;
  const screenName = views.find((view) => view.id === activeTab)?.label ?? null;

  // The chat the address names (`/session/<id>`). A chat opened from elsewhere moves the address first, and the workspace reads the
  // chat itself a moment later (at once from the projects it holds, after a lookup for one they do not): until then the chat it has
  // chosen is the one being left, and the one on screen is known only by the address.
  const { pathname } = useLocation();
  const addressedSessionId = matchPath('/session/:sessionId', pathname)?.params.sessionId ?? null;
  const chatWord = t('chatHead.chat', { defaultValue: 'Chat' });

  // WHERE THE READER STANDS: a page over the workspace, else the workspace's screen, a chat by its session; `named` while its name is
  // its own (a chat the workspace has not read yet is called Chat).
  const { standing, named } = useMemo<{ standing: PlaceTrailStep | null; named: boolean }>(() => {
    if (stationShowing) return { standing: { key: 'station', label: stationName, kind: 'page' }, named: true };
    if (homeShowing) return { standing: { key: 'home', label: homeName, kind: 'page' }, named: true };
    if (activeTab === 'chat') {
      const id = addressedSessionId ?? sessionId;
      if (id === null) return { standing: null, named: false };
      const read = id === sessionId && sessionTitle !== null;
      return { standing: { key: `chat:${id}`, label: read ? sessionTitle : chatWord, kind: 'chat' }, named: read };
    }
    return { standing: screenName !== null ? { key: `view:${activeTab}`, label: screenName, kind: 'screen' } : null, named: true };
  }, [stationShowing, homeShowing, activeTab, sessionId, sessionTitle, addressedSessionId, chatWord, screenName, stationName, homeName]);

  // THE TRAIL, walked as the reader moves: a step stood on is recorded in the render that first stands on it, the newest last, once
  // it has its own name (the trail and the last chat are read by name).
  const [trail, setTrail] = useState<PlaceTrailStep[]>(() => (standing === null || !named ? [] : [standing]));
  // THE WAY BACK, walked in the same render: every place in the order stood on, cut back by each step back (`steppedTo`). A chat is
  // on it from the moment the address names it, called Chat until the workspace has read it, so a chat left at once is still behind.
  const [course, setCourse] = useState<PlaceTrailStep[]>(() => (standing === null ? [] : [standing]));
  // The step back on its way (the back arrow, Escape, a place picked on the held trail), by the place it goes to: standing there
  // cuts the way back to it. Kept until that place is stood on, or for a few seconds (`BACK_GOOD_MS`), so a chat the address reaches
  // a render before the workspace does is still that step back when it arrives.
  const [goingBack, setGoingBack] = useState<{ key: string } | null>(null);
  const standingSignature = standing === null ? null : `${standing.key}\u0000${standing.label}`;
  const [recorded, setRecorded] = useState(standingSignature);
  if (standingSignature !== recorded) {
    setRecorded(standingSignature);
    if (standing !== null) {
      if (named) setTrail((before) => walkedTo(before, standing));
      const back = goingBack !== null && goingBack.key === standing.key;
      setCourse((before) => steppedTo(before, standing, back));
      if (back) setGoingBack(null);
    }
  }
  // A chat on the way back takes the workspace's name for it whenever that is newer, a chat left before it was read included: the
  // workspace goes on reading the chat it holds.
  const heldChatKey = sessionId === null ? null : `chat:${sessionId}`;
  if (heldChatKey !== null && sessionTitle !== null && course.some((step) => step.key === heldChatKey && step.label !== sessionTitle)) {
    setCourse((before) => before.map((step) => (step.key === heldChatKey ? { ...step, label: sessionTitle } : step)));
  }
  // Where the way back goes: the place before the one stood on, or, where the reader stands on no place yet (a chat not yet begun),
  // the newest; null with nothing behind.
  const hereKey = standing?.key ?? null;
  const behind = course.at(-1)?.key === hereKey ? course.at(-2) ?? null : course.at(-1) ?? null;

  // THE LAST CHAT: the newest the trail holds, else the one the workspace has open under whatever page covers it.
  let lastChat: { id: string; title: string } | null = null;
  for (let index = trail.length - 1; index >= 0 && lastChat === null; index -= 1) {
    const step = trail[index];
    if (step.kind === 'chat') lastChat = { id: step.key.slice('chat:'.length), title: step.label };
  }
  if (lastChat === null && sessionId !== null && sessionTitle !== null) lastChat = { id: sessionId, title: sessionTitle };
  const lastChatId = lastChat?.id ?? null;
  const lastChatTitle = lastChat?.title ?? null;

  // WHAT WAITS AT THE PLACES, read where each place's own screen reads it. Each comes down to words, or a count, before the places are
  // built, so a frame that moves nothing a mark says builds nothing new.
  const cerberusNeeds = useCerberusNeeds();
  const { total: inboxWaiting } = useInboxWaiting();
  const { waiting: roadmapWaiting, tone: roadmapTone } = useDispatcherPlans();
  const { unread: chatUnread, open: floatChat } = useChatHost();
  const awaitingInput = useAwaitingInputSessionIdSet();
  const { picture } = useCompanion();
  const claudeUpdate = useClaudeUpdateLine();
  const appVersion = useVersionCheck();
  const rndMark = useRndMark();
  const pulse = useAutopilotPulse();

  const chatAsking = lastChatId !== null && awaitingInput.has(lastChatId);
  // The chat's unread reply is the open conversation's; the last chat is that one when it is the one the workspace has open.
  const chatReplied = chatUnread && lastChatId !== null && lastChatId === sessionId;
  // Every other chat with a question waiting: the sessions home is where they are listed.
  let othersAsking = 0;
  for (const id of awaitingInput) if (id !== lastChatId) othersAsking += 1;
  const draft = picture?.draft ?? null;
  const draftWords = draft === null ? null : t('station.draft.bead', {
    name: picture?.settings.name ?? t('companion.defaultName', { defaultValue: 'Kaylee' }),
    target: draft.target.kind === 'session' ? draft.target.session.name : draft.target.projectName,
    defaultValue: '{{name}}’s draft for {{target}}',
  });
  // Settings, the first that stands: the server running another version than this page (restart it), Claude's update on offer (not
  // while it is being installed), the app's newer release. Each opens the tab that says it.
  let settingsNotice: { words: string; tab: SettingsMainTab; quiet: boolean } | null = null;
  if (appVersion.restartRequired) {
    settingsNotice = { words: t('version.restartRequired', { ns: 'sidebar' }), tab: 'about', quiet: false };
  } else if (claudeUpdate !== null && !claudeUpdate.working) {
    settingsNotice = { words: `${claudeUpdate.title} · ${claudeUpdate.detail}`, tab: 'updates', quiet: false };
  } else if (appVersion.updateAvailable) {
    const release = appVersion.releaseInfo?.title || `v${appVersion.latestVersion}`;
    settingsNotice = { words: `${release} · ${t('version.updateAvailable', { ns: 'sidebar' })}`, tab: 'about', quiet: true };
  }
  const settingsWords = settingsNotice?.words ?? null;
  const settingsTab = settingsNotice?.tab ?? null;
  const settingsQuiet = settingsNotice?.quiet ?? false;

  const marks = useMemo(() => {
    const at: Partial<Record<PlaceId, PlaceMark>> = {};
    if (othersAsking > 0) at.home = { kind: 'owed', words: t('rail.badge.inbox', { count: othersAsking }) };
    if (draftWords !== null) at.station = { kind: 'owed', words: draftWords };
    // The lane's own reading: an ask owed outranks the green, and the green is every drawn plan complete (`tone`), never a lane at work.
    if (roadmapWaiting > 0) at.roadmap = { kind: 'owed', words: t('rail.badge.inbox', { count: roadmapWaiting }) };
    else if (roadmapTone === 'positive') at.roadmap = { kind: 'done', words: t('places.mark.finished', { defaultValue: 'All finished' }) };
    if (chatAsking) at.chat = { kind: 'owed', words: t('places.mark.asking', { defaultValue: 'Waiting on your answer' }) };
    else if (chatReplied) at.chat = { kind: 'done', words: t('rail.badge.chat') };
    if (cerberusNeeds > 0) at.cerberus = { kind: 'owed', words: t('rail.badge.cerberus', { count: cerberusNeeds }) };
    if (inboxWaiting > 0) at.inbox = { kind: 'owed', words: t('rail.badge.inbox', { count: inboxWaiting }) };
    if (rndMark !== null) at.rnd = rndMark;
    if (settingsWords !== null) at.settings = { kind: 'owed', words: settingsWords };
    return at;
  }, [othersAsking, draftWords, roadmapWaiting, roadmapTone, chatAsking, chatReplied, cerberusNeeds, inboxWaiting, rndMark, settingsWords, t]);

  const goHome = useCallback(() => openHome(doors.navigate), [doors]);
  const goStation = useCallback(() => {
    // From the home the roadmap goes with the reader: the station's stack arrives from the home's circle.
    if (doors.homeShowing()) doors.markRoadmapTravel('station');
    openStation(doors.navigate);
  }, [doors]);
  const goScreen = useCallback((tab: AppTab) => {
    // The view first, then the page: the workspace comes forward at the address it held, already showing it.
    if (covered) backToWorkspace();
    setActiveTab(tab);
    doors.navigate(doors.workspacePath());
  }, [covered, backToWorkspace, setActiveTab, doors]);
  const goChat = useCallback((id: string) => doors.openChatInWorkspace(id), [doors]);
  // THE LAST CHAT POPS OUT: the chat's own host floats it in its panel over whatever the reader is on, and he stays there. The chat the
  // workspace holds floats as it is. Another one is the route's to bring first (the view stays the one on screen), which a page over
  // the workspace would be left by: there, and where the workspace holds no chat to float, the chat is gone to instead.
  const popChat = useCallback((id: string) => {
    if (sessionId === null || (id !== sessionId && (stationShowing || homeShowing))) {
      doors.openChatInWorkspace(id);
      return;
    }
    if (id !== sessionId) doors.navigate(`/session/${id}`);
    floatChat('panel');
  }, [sessionId, stationShowing, homeShowing, doors, floatChat]);
  const { toggleSwitcher } = useAccountsContext();
  // The Accounts place has no button of its own to stand beside: the switcher opens from the middle of the window.
  const openAccounts = useCallback(() => {
    toggleSwitcher({ x: window.innerWidth / 2, y: window.innerHeight / 2, clear: 0 });
  }, [toggleSwitcher]);

  // WHICH FACE each view of several faces is turned to, kept here because a face is a view and, for these three, one of its own faces.
  const [rndFace, setRndFace] = useState<'atwork' | 'rnd' | 'arete' | 'housekeeping' | 'heal'>(() => {
    const kept = rememberedGroupFace('autopilot');
    return kept === 'atwork' || kept === 'arete' || kept === 'housekeeping' || kept === 'heal' ? kept : 'rnd';
  });
  // The Roadmap view opens on In flight unless he last stood on its tree or its Stack.
  const [roadmapFace, setRoadmapFace] = useState<'path' | 'stack' | 'inFlight'>(() => {
    const kept = rememberedGroupFace('roadmap');
    return kept === 'stack' ? 'stack' : kept === 'roadmap' ? 'path' : 'inFlight';
  });
  const [inboxSection, setInboxSection] = useState<'memory' | 'roadmap'>('memory');
  const [insightsFace, setInsightsFace] = useState<'today' | 'analytics'>(() => (rememberedGroupFace('insights') === 'analytics' ? 'analytics' : 'today'));

  // EVERY SEAT ROUND THE DIALS, in the navigation's order, taken by its place or left empty (a place that is not there now: Kaylee
  // Station put away, no last chat yet, a view gone). `places` are the seats taken.
  const seated = useMemo<Array<Place | DialSeat>>(() => {
    const where: PlaceId | null = stationShowing ? 'station'
      : homeShowing ? 'home'
        : activeTab === 'chat' ? (lastChatId !== null && lastChatId === sessionId ? 'chat' : null)
          : SCREEN_PLACES.find((screen) => screen.tab === activeTab)?.id ?? null;
    const screens = new Map(SCREEN_PLACES.flatMap(({ id, tab, ring }) => {
      const view = views.find((each) => each.id === tab && !each.hiddenFromNav);
      if (view === undefined || view.icon === null) return [];
      const place: Place = {
        id, label: view.label, icon: view.icon, ring, here: where === id, keywords: view.keywords, mark: marks[id] ?? null, go: () => {
          // Analytics asked for by name (the palette) is the analytics' own face, never the day's summary that shares its view.
          if (tab === 'analytics') setInsightsFace('analytics');
          goScreen(tab);
        },
      };
      return [[id, place] as const];
    }));
    const pick = (id: PlaceId): Array<Place | DialSeat> => (screens.has(id)
      ? [screens.get(id) as Place]
      : SCREEN_PLACES.filter((screen) => screen.id === id).map((screen) => ({ id: screen.id, ring: screen.ring })));
    return [
      { id: 'home', label: homeName, icon: House, ring: 'inner', here: where === 'home', keywords: t('home.keywords'), mark: marks.home ?? null, go: goHome },
      // Kaylee Station put away (the reader's `hideKayleeStation`): not among the places, unless it is the page on screen; its seat on the dials stays.
      ...(hideKayleeStation && where !== 'station' ? [STATION_SEAT] : [{
        id: 'station' as const, label: stationName, icon: StationGlyph, ring: 'inner' as const, here: where === 'station', keywords: 'kaylee station companion watch floor',
        mark: marks.station ?? null, go: goStation,
      }]),
      ...pick('roadmap'),
      ...pick('bugs'),
      ...(lastChatId === null || lastChatTitle === null ? [CHAT_SEAT] : [{
        id: 'chat' as const,
        label: lastChatTitle,
        icon: MessageSquare,
        ring: 'inner' as const,
        here: where === 'chat',
        keywords: 'last chat conversation session',
        mark: marks.chat ?? null,
        go: () => popChat(lastChatId),
      }]),
      ...pick('suite'),
      ...pick('rnd'),
      ...pick('cerberus'),
      ...pick('analytics'),
      ...pick('inbox'),
      ...pick('api'),
      ...pick('universe'),
      ...pick('schedules'),
      ...pick('rules'),
      {
        id: 'accounts', label: 'Accounts', icon: UserRound, ring: 'outer', here: false, keywords: 'accounts claude login usage fable week switch account',
        mark: null, go: openAccounts,
      },
      {
        id: 'settings', label: t('rail.settings'), icon: Settings, ring: 'outer', here: false, keywords: 'open settings preferences',
        mark: marks.settings ?? null, go: () => openSettings(settingsTab ?? undefined),
      },
    ];
  }, [stationShowing, homeShowing, activeTab, lastChatId, lastChatTitle, sessionId, views, homeName, stationName, marks, settingsTab, t, goHome, goStation, goScreen, popChat, openSettings, openAccounts, hideKayleeStation]);

  const places = useMemo<Place[]>(() => seated.filter(isPlace), [seated]);

  const waiting = useMemo(
    () => places.filter((place) => place.mark !== null && !place.here && !(place.id === 'settings' && settingsQuiet)),
    [places, settingsQuiet],
  );
  const menuMark = useMemo<PlaceMark | null>(() => {
    if (waiting.length === 0) return null;
    return {
      kind: waiting.some((place) => place.mark?.kind === 'owed') ? 'owed' : 'done',
      words: waiting.map((place) => `${place.label}: ${place.mark?.words}`).join('. '),
    };
  }, [waiting]);

  // THE NEW-PROJECT WIZARD, the one door to making a folder a project now that no screen draws the old sidebar whose plus it was.
  // A made project is read into the lists as the sidebar's own did.
  const paletteOps = usePaletteOps();
  const [creatingProject, setCreatingProject] = useState(false);
  const newProject = useCallback(() => setCreatingProject(true), []);
  // New project is asked for from the Apps panel, which cannot reach this provider: it says so on the window.
  useEffect(() => {
    window.addEventListener(NEW_PROJECT_EVENT, newProject);
    return () => window.removeEventListener(NEW_PROJECT_EVENT, newProject);
  }, [newProject]);

  // The acts under the places: the applications' (the list of applications always, and what can be done to the one in front while one
  // is up), then New project. None at the station, which covers the workspace an application stands over.
  // Last, at a desk and on every page, the station included: the switch that shows the rail or hides it (`placesRail`).
  const acts = useMemo(() => [
    ...(stationShowing ? [] : [
      ...switcherActs.filter((act) => act.key !== 'chat' && !act.disabled),
    ]),
  ], [stationShowing, switcherActs]);

  // THE GROUPED PLACES (`PLACE_GROUPS`): several screens behind one mark and one strip. Which face of the R&D view and which section of
  // the Inbox view is turned to is kept here, because a face is a view and, for those two, one of its own faces.
  // The group and the face on screen: the face whose view is showing and, where it names one, whose own face is turned to.
  const standingFace = useMemo(() => {
    if (stationShowing || homeShowing) return null;
    for (const group of GROUP_IDS) {
      const face = PLACE_GROUPS[group].faces.find((each) => each.tab === activeTab
        && (each.sub === null || each.sub === (each.tab === 'rnd' ? rndFace : each.tab === 'runner' ? roadmapFace : each.tab === 'inbox' ? inboxSection : insightsFace)));
      if (face !== undefined) return { group, face: face.id };
    }
    return null;
  }, [stationShowing, homeShowing, activeTab, rndFace, roadmapFace, inboxSection, insightsFace]);
  const standingGroup = standingFace?.group ?? null;
  const standingFaceId = standingFace?.face ?? null;
  // Turns to a face of a group: its own face first (the R&D view's, the Inbox view's), then its view, and the face is kept for the mark.
  const turnTo = useCallback((group: PlaceGroupId, faceId: string) => {
    const face = PLACE_GROUPS[group].faces.find((each) => each.id === faceId) ?? PLACE_GROUPS[group].faces[0];
    if (face.tab === 'rnd') setRndFace(face.sub);
    if (face.tab === 'runner') setRoadmapFace(face.sub);
    if (face.tab === 'inbox') setInboxSection(face.sub);
    if (face.tab === 'analytics') setInsightsFace(face.sub);
    try {
      window.localStorage.setItem(PLACE_GROUP_KEY + group, face.id);
    } catch {
      // Not kept: the mark opens on the group's first face next time.
    }
    goScreen(face.tab);
  }, [goScreen]);
  // The Roadmap view turning itself (a landing, a card press inside it): the face and its memory, and no going anywhere.
  const turnRoadmap = useCallback((face: 'path' | 'stack' | 'inFlight') => {
    setRoadmapFace(face);
    try {
      window.localStorage.setItem(PLACE_GROUP_KEY + 'roadmap', face === 'path' ? 'roadmap' : face);
    } catch {
      // Not kept: the mark opens on the group's first face next time.
    }
  }, []);
  const strip = useMemo(() => ({
    group: standingGroup,
    face: standingFaceId,
    pick: (faceId: string) => {
      if (standingGroup !== null) turnTo(standingGroup, faceId);
    },
    rndFace,
    roadmapFace,
    turnRoadmap,
    inboxSection,
    insightsFace,
  }), [standingGroup, standingFaceId, turnTo, rndFace, roadmapFace, turnRoadmap, inboxSection, insightsFace]);

  // ON THE RAIL each group is one mark, where the first of its screens stood: lit on any of its faces, wearing the first mark any of
  // them wears, and opening the face he last stood on. The palette still lists every screen by its own name.
  // What waits is told the same way: on the rail's dial a waiting screen's bead stands on the mark it is drawn under (`railWaiting`),
  // and a seat left empty keeps its turn in the order (`railSeats`).
  const { railPlaces, railSeats, railWaiting } = useMemo<{ railPlaces: Place[]; railSeats: DialSeat[]; railWaiting: Place[] }>(() => {
    const groupOf = (place: DialSeat): PlaceGroupId | null => {
      const tab = SCREEN_PLACES.find((screen) => screen.id === place.id)?.tab;
      return tab === undefined ? null : GROUP_IDS.find((group) => PLACE_GROUPS[group].faces.some((face) => face.tab === tab && (face.tab !== 'inbox' || group === 'autopilot'))) ?? null;
    };
    const groupMarks = new Map<PlaceGroupId, Place>();
    const list = seated.flatMap<DialSeat>((place) => {
      const group = groupOf(place);
      if (group === null) return [place];
      // A grouped screen that is not there keeps no seat of its own: its group's mark is its seat.
      if (!isPlace(place) || groupMarks.has(group)) return [];
      const members = places.filter((each) => groupOf(each) === group);
      const lead = members.find((each) => each.id === GROUP_LEAD[group]) ?? place;
      const merged: Place = {
        id: group === 'autopilot' || group === 'insights' ? group : lead.id,
        label: t('places.groups.' + group, { defaultValue: PLACE_GROUPS[group].label }),
        icon: group === 'autopilot' ? Bot : lead.icon,
        ring: 'inner',
        here: standingGroup === group,
        keywords: members.map((each) => `${each.label} ${each.keywords}`).join(' '),
        mark: members.find((each) => each.mark !== null)?.mark ?? null,
        go: () => turnTo(group, rememberedGroupFace(group)),
      };
      groupMarks.set(group, merged);
      return [merged];
    });
    // A waiting screen's bead rides the mark its group is drawn under, once a group, wearing what its waiting screens say (a word owed first).
    const beads: Place[] = [];
    for (const place of waiting) {
      const group = groupOf(place);
      const drawnAs = group === null ? place : groupMarks.get(group);
      if (drawnAs === undefined || beads.some((each) => each.id === drawnAs.id)) continue;
      const owing = group === null ? undefined : waiting.find((each) => groupOf(each) === group && each.mark?.kind === 'owed');
      beads.push(group === null ? place : { ...drawnAs, mark: (owing ?? place).mark });
    }
    return { railPlaces: list.filter(isPlace), railSeats: list, railWaiting: beads };
  }, [seated, places, waiting, t, standingGroup, turnTo]);

  // The navigation, shown or hidden by one act, for the key and the held core: the rail at a desk, the drawer on a phone.
  const toggleRail = useCallback(() => {
    if (isMobile) setDrawerOut((out) => !out);
    else setPreference('placesRail', !placesRail);
  }, [isMobile, setPreference, placesRail]);
  // The newest of it, for the listeners that are bound once.
  const toggleRailRef = useRef(toggleRail);
  const showRailRef = useRef(showRail);
  const stripRef = useRef(strip);
  useEffect(() => {
    toggleRailRef.current = toggleRail;
    showRailRef.current = showRail;
    stripRef.current = strip;
  }, [toggleRail, showRail, strip]);

  // THE BACKTICK shows and hides the navigation on any page, and on a grouped place the numbers and the brackets turn its faces,
  // unless a key is being typed into a field or a dialog is up.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const backtick = event.code === 'Backquote' || event.key === '`';
      // On a grouped place a number is its face by that place on the strip, and the brackets step to the face before and after.
      const standing = stripRef.current;
      const faces = standing.group === null ? null : PLACE_GROUPS[standing.group].faces;
      let face: string | null = null;
      if (!backtick && faces !== null && !event.shiftKey) {
        const at = faces.findIndex((each) => each.id === standing.face);
        if (/^[1-9]$/.test(event.key)) face = faces[Number(event.key) - 1]?.id ?? null;
        else if (event.key === '[' && at >= 0) face = faces[(at + faces.length - 1) % faces.length].id;
        else if (event.key === ']' && at >= 0) face = faces[(at + 1) % faces.length].id;
      }
      if (!backtick && face === null) return;
      if ((event.target as Element | null)?.closest?.(TYPING_SELECTOR)) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"], .modal-backdrop') !== null) return;
      event.preventDefault();
      if (backtick) toggleRailRef.current();
      else if (face !== null && face !== standing.face) standing.pick(face);
    };
    // The window's capture, ahead of the station's own listener there, which sends a printable key to Kaylee's line.
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  // THE TRAIL'S PLATE, hung from the back arrow that was held; null while it is folded.
  const [trailFrom, setTrailFrom] = useState<{ x: number; y: number; arrow: HTMLElement } | null>(null);
  // The newest trail, for a hold that starts later: a back arrow with nowhere further back to show is pressed, not held.
  const trailRef = useRef(trail);
  useEffect(() => {
    trailRef.current = trail;
  }, [trail]);

  // THE HOLDS: a press resting on a back arrow that holds the trail opens the trail; one resting on a core that holds the places
  // shows the navigation. The click that would follow the release is the hold's, not the press's.
  useEffect(() => {
    let hold: { pointerId: number; x: number; y: number; target: HTMLElement; timer: number } | null = null;
    let swallow: { target: HTMLElement; timer: number } | null = null;
    const letGo = () => {
      if (hold === null) return;
      window.clearTimeout(hold.timer);
      hold.target.removeAttribute('data-holding');
      hold = null;
    };
    const onClick = (event: MouseEvent) => {
      if (swallow === null || !(event.target instanceof Node) || !swallow.target.contains(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      window.clearTimeout(swallow.timer);
      swallow = null;
    };
    const fire = () => {
      if (hold === null) return;
      const { target } = hold;
      letGo();
      if (swallow !== null) window.clearTimeout(swallow.timer);
      swallow = { target, timer: window.setTimeout(() => { swallow = null; }, 1200) };
      if (target.matches('[data-holds-trail]')) {
        const box = target.getBoundingClientRect();
        setTrailFrom({ x: box.left + box.width / 2, y: box.top + box.height / 2, arrow: target });
      } else {
        showRailRef.current();
      }
    };
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || !event.isPrimary) return;
      const target = (event.target as Element | null)?.closest?.<HTMLElement>('[data-holds-trail], [data-holds-places]') ?? null;
      if (target === null) return;
      // Nowhere further back than here: the arrow is only pressed.
      if (target.matches('[data-holds-trail]') && trailRef.current.length < 2) return;
      letGo();
      target.setAttribute('data-holding', '');
      hold = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, target, timer: window.setTimeout(fire, HOLD_MS) };
    };
    const onMove = (event: PointerEvent) => {
      if (hold === null || event.pointerId !== hold.pointerId) return;
      if (Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > HOLD_SLOP_PX) letGo();
    };
    const onUp = (event: PointerEvent) => {
      if (hold !== null && event.pointerId === hold.pointerId) letGo();
    };
    // A finger's long press would raise the platform's own menu on what is held.
    const onContextMenu = (event: MouseEvent) => {
      if ((event.target as Element | null)?.closest?.('[data-holds-trail], [data-holds-places]')) event.preventDefault();
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('pointermove', onMove, true);
    document.addEventListener('pointerup', onUp, true);
    document.addEventListener('pointercancel', onUp, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('contextmenu', onContextMenu, true);
    return () => {
      letGo();
      if (swallow !== null) window.clearTimeout(swallow.timer);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('pointermove', onMove, true);
      document.removeEventListener('pointerup', onUp, true);
      document.removeEventListener('pointercancel', onUp, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('contextmenu', onContextMenu, true);
    };
  }, []);

  // A step back to a place by its key, through the door the place already has; the way back is cut to it as it is stood on.
  const stepBackTo = useCallback((key: string) => {
    // Its own object, so the time running out on an earlier step back never ends this one.
    const step = { key };
    setGoingBack(step);
    window.setTimeout(() => setGoingBack((now) => (now === step ? null : now)), BACK_GOOD_MS);
    if (key === 'home') goHome();
    else if (key === 'station') goStation();
    else if (key.startsWith('view:')) goScreen(key.slice('view:'.length) as AppTab);
    else if (key.startsWith('chat:')) goChat(key.slice('chat:'.length));
  }, [goHome, goStation, goScreen, goChat]);
  const goBackTo = useCallback((key: string) => {
    setTrailFrom(null);
    stepBackTo(key);
  }, [stepBackTo]);

  // THE WAY BACK every head's arrow takes: the place behind the reader, else the page over the workspace that showed last, which at
  // the station itself is the sessions home (a way back never stays where it is).
  const behindKey = behind?.key ?? null;
  const behindLabel = behind?.label ?? null;
  const toStation = doors.cameFrom() === 'station' && !stationShowing;
  const wayBack = useMemo<WayBack>(() => {
    if (behindKey !== null && behindLabel !== null) return { label: behindLabel, place: behindKey, go: () => stepBackTo(behindKey) };
    if (toStation) return { label: stationName, place: 'station', go: goStation };
    return { label: homeName, place: 'home', go: goHome };
  }, [behindKey, behindLabel, stepBackTo, toStation, stationName, homeName, goStation, goHome]);
  const closeTrail = useCallback(() => {
    // The focus goes back to the arrow it hung from.
    trailFrom?.arrow.focus({ preventScroll: true });
    setTrailFrom(null);
  }, [trailFrom]);

  const value = useMemo<PlacesValue>(
    () => ({ places, seats: seated, waiting, menuMark, pulse, newProject, rail, drawer, showRail }),
    [places, seated, waiting, menuMark, pulse, newProject, rail, drawer, showRail],
  );

  // Kaylee's core stands at the rail's foot on every page but the three that draw it themselves: the sessions home, Kaylee's station,
  // and Autopilot's At work, where Kaylee stands on the floor among the agents.
  const corePlaced = !stationShowing && !homeShowing && standingFaceId !== 'atwork';

  return (
    <PlacesContext.Provider value={value}>
      <WayBackProvider value={wayBack}>
        <PlaceStripProvider value={strip}>{children}</PlaceStripProvider>
      </WayBackProvider>
      {rail && <PlacesRail pulse={pulse} folded={railFolded} names={railNames} onNames={toggleRailNames} places={railPlaces} seats={railSeats} waiting={railWaiting} corePlaced={corePlaced} acts={acts} onFold={foldRail} />}
      {drawer && drawerOut && (
        <PlacesRail drawer pulse={pulse} places={railPlaces} seats={railSeats} waiting={railWaiting} corePlaced={corePlaced} acts={acts} onFold={foldRail} onHide={hideDrawer} />
      )}

      {trailFrom !== null && (
        <PlaceTrail steps={trail} hereKey={standing?.key ?? null} anchor={trailFrom} onGo={goBackTo} onClose={closeTrail} />
      )}
      {creatingProject && createPortal(
        <Suspense fallback={null}>
          <ProjectCreationWizard onClose={() => setCreatingProject(false)} onProjectCreated={() => void paletteOps.refreshProjects()} />
        </Suspense>,
        document.body,
      )}
    </PlacesContext.Provider>
  );
}
