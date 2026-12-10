import { useCallback, useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';

import { useBackToWorkspace, useCurrentApplication } from '@/modules/app-switcher';
import { usePlaceStrip } from '@/shared/context/PlaceStripContext';
import { useStationDoors } from '@/shared/context/StationLayerContext';
import type { KanbanCardTarget } from '@/modules/kanban';
import {
  ROADMAP_LANDING_PARAM as ROADMAP_PARAM,
  RUNNER_LANDING_PARAM as RUNNER_PARAM,
  TICKET_LANDING_PARAM as TICKET_PARAM,
} from '@/shared/constants';
import type { AppTab } from '@/shared/types';

/**
 * The workspace's half of three landings, two onto the Roadmap tab (the `runner` id) and one onto the Bugs view
 * (the `kanban` id), each bringing its view forward:
 *
 * - `…?runner=<plan>` — a tap on a plan's prompt (`landingPathOf`, `notification-landing.service.ts`), or
 *   the chat widget's Answer press: the strip turns to In flight here (`turnRoadmap`) and the cards' pane
 *   puts that plan's card in view. Held as `revealPlan`.
 * - `…?roadmap=<name>` — the chat widget's "Open the roadmap": the strip turns to the Roadmap face here and
 *   the tab selects that roadmap. Held as `openRoadmap`.
 * - `…?ticket=<boardId>/<cardId>` — any screen or link outside the board: the Bugs view opens that card's
 *   drawer on the card's own board (`KanbanPanel`). Held as `openTicket`. A value that does not name a board
 *   and a card is stripped and opens nothing.
 *
 * THE NAME IS TAKEN THE MOMENT IT IS SEEN, WITH A PROJECT SELECTED OR NOT. Every view's pane draws with
 * no project (the Roadmap view among them), so at `/` the view comes forward as soon as a name is held,
 * and the same holds on a `/session/<id>` landing, whose project is chosen from the session a frame
 * later. The URL is no place to keep a name: a pick REWRITES THE LOCATION to bare `/`
 * (`handleProjectSelect`), so the name is held, and the param stripped, in the commit that first sees it.
 *
 * `revealPlan` AND `openRoadmap` ARE STATE, NOT THE PARAMS. The effect below strips each param from the
 * URL in the same commit that it reads it, and the Roadmap tab mounts a render later (on
 * `activeTab === 'runner'`), so a live read of the URL down there would always find nothing. The names are
 * held here instead and cleared by `clearReveal` and `clearOpenRoadmap` — handed to the tab as
 * `onRevealed` and `onRoadmapOpened` — so one landing is one reveal and one opening.
 *
 * The strip is `replace`: a landing is a redirection, not a place, and Back must not return to a URL
 * that would carry the operator to the same card, or the same roadmap, again.
 *
 * EVERY NAVIGATION TO A LANDING IS A LANDING, WHATEVER THE NAME. The take effect keys on the location's
 * `key` as well as on the two names, because a name alone cannot tell two presses of the same landing
 * from one: a second press that reaches the router before the strip of the first has rendered (a double
 * click on Answer) puts `?runner=<plan>` back at the value the hook last saw, and an effect keyed on the
 * names alone would not run again: the param would stay in the URL and every later press of that plan
 * would land nowhere. A navigation always carries a fresh `key`, so each press takes its name and strips it.
 *
 * A LANDING THE OPERATOR WALKS AWAY FROM IS DROPPED. Each name is retired by the tab's own signal, which
 * needs the tab mounted and its data read; an operator who presses another tab before that has declined
 * the landing, and a name still held would fire on his next plain visit (writing the stored roadmap) and
 * drag the workspace back to the tab on the next project switch, long after the URL was clean. So the
 * Roadmap tab leaving the screen retires whatever it had not yet answered, and the Bugs view leaving it retires
 * an unanswered ticket.
 *
 * Used by `WorkspaceMain`, which owns the active tab and `setActiveTab`.
 */
export function useRunnerLanding({ activeTab, setActiveTab }: {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
}): {
  revealPlan: string | null;
  clearReveal: () => void;
  openRoadmap: string | null;
  clearOpenRoadmap: () => void;
  openTicket: KanbanCardTarget | null;
  clearOpenTicket: () => void;
} {
  const [searchParams, setSearchParams] = useSearchParams();
  const { key: locationKey } = useLocation();
  // A ticket may land on a page drawn over the workspace (the sessions home at `/home`, the station, a shown application):
  // the Bugs view lives in the workspace, so the ticket brings the workspace forward as a press of a place on the rail does.
  const doors = useStationDoors();
  const applicationUp = useCurrentApplication() !== null;
  const backToWorkspace = useBackToWorkspace();
  // The Roadmap place's strip, turned by a landing that lands on it (stable: PlacesContext's `useCallback`).
  const turnRoadmap = usePlaceStrip()?.turnRoadmap ?? null;
  // An empty value is not a name (`landingPathOf` cannot write one, and the widget writes a roadmap's own
  // name), so it moves nothing at all — no tab, no strip, no stored selection — exactly as a missing
  // param does. Read here so the effect below keys on the two names it acts on.
  const runner = nameOf(searchParams.get(RUNNER_PARAM));
  const roadmap = nameOf(searchParams.get(ROADMAP_PARAM));
  // Kept as the raw text so the effect keys on a string, and parsed there: a malformed value is still stripped.
  const ticket = nameOf(searchParams.get(TICKET_PARAM));

  // The plan the pane must bring into view, held until the pane reports it has tried — found or not.
  // It outlives the URL it came from by design (see the header), and it is the pane's OWN signal that
  // retires it, because only the pane can know that the lane has drawn the card to scroll to.
  const [revealPlan, setRevealPlan] = useState<string | null>(null);
  // The roadmap the tab must show, held until the tab reports it has tried — selected or not. Held for the
  // same reason as the plan above, and retired by the tab's own signal, because only the tab can know that
  // the picture has been read and so whether the roadmap exists.
  const [openRoadmap, setOpenRoadmap] = useState<string | null>(null);
  // The ticket the Bugs view must open, held until the panel has read its board list and opened it.
  const [openTicket, setOpenTicket] = useState<KanbanCardTarget | null>(null);

  useEffect(() => {
    if (runner === null && roadmap === null && ticket === null) return;
    // The URL is the external fact being synced here, and the names cannot be derived during render:
    // the very next call strips the params they came from, in this same pass.
    if (runner !== null) {
      // oxlint-disable-next-line react/set-state-in-effect -- the param is stripped in this same pass
      setRevealPlan(runner);
    }
    if (roadmap !== null) {
      // oxlint-disable-next-line react/set-state-in-effect -- the param is stripped in this same pass
      setOpenRoadmap(roadmap);
    }
    // THE STRIP TURNS HERE, where the landing arrives, and once: the strip (PlacesContext) is drawn and pressable before the lazily
    // loaded Roadmap tab mounts, so a turn left to the tab would undo a press made while it loads. A card's landing wins over a
    // roadmap's that came with it (the card is the more specific ask). This effect acts only on a navigation that carries a name
    // and strips it in this same pass, so no later render turns the strip again over his press.
    if (turnRoadmap !== null) {
      if (runner !== null) turnRoadmap('inFlight');
      else if (roadmap !== null) turnRoadmap('path');
    }
    if (ticket !== null) {
      const target = ticketTargetOf(ticket);
      if (target === null) {
        console.warn(`[useRunnerLanding] ?${TICKET_PARAM}=${ticket} names no <boardId>/<cardId>; stripped, nothing opened`);
      } else {
        // oxlint-disable-next-line react/set-state-in-effect -- the param is stripped in this same pass
        setOpenTicket(target);
      }
    }
    // The params go in this same pass: the held names above are what lands from here on.
    // EVERY KEY GOES IN ONE CALL. `setSearchParams`'s updater is handed the params of the render that made
    // it, not the latest location, so two calls in one pass would each rebuild from the same start and
    // the second would put the first's key back. The whole search string is rebuilt rather than the keys
    // deleted in place: `setSearchParams` REPLACES the params it is given, so a rebuild keeps every other
    // key the URL carried — an empty `?runner=` among them, which was never a name and is left alone.
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      if (runner !== null) next.delete(RUNNER_PARAM);
      if (roadmap !== null) next.delete(ROADMAP_PARAM);
      if (ticket !== null) next.delete(TICKET_PARAM);
      return next;
    }, { replace: true });
  }, [runner, roadmap, ticket, locationKey, setSearchParams, turnRoadmap]);

  // The landing itself: the tab comes forward as soon as a name is held. It keys on the HELD names, never
  // on the params — by this commit the effect above has already stripped them, so a param read here would
  // find nothing.
  useEffect(() => {
    if (revealPlan === null && openRoadmap === null) return;
    setActiveTab('runner');
  }, [revealPlan, openRoadmap, setActiveTab]);

  // The ticket landing: the Bugs view comes forward as soon as a ticket is held.
  useEffect(() => {
    if (openTicket === null) return;
    // The view first, then the page (PlacesContext's goScreen): the workspace comes forward at the address it held, already on the Bugs view.
    if (applicationUp) backToWorkspace();
    setActiveTab('kanban');
    if (doors.showing() || doors.homeShowing()) doors.navigate(doors.workspacePath());
  }, [openTicket, applicationUp, backToWorkspace, doors, setActiveTab]);

  // The Roadmap tab leaving the screen retires both held names (see the header): the cleanup runs when
  // `activeTab` moves off `runner`. It is registered only once the tab IS the active one, so a name held
  // in the commit before the tab comes forward is not dropped before it has landed anywhere.
  // StrictMode's dev-only unmount-and-remount runs the cleanup once on a first mount that starts on
  // `runner`; the take effect above runs again right after it, from the same render's params, and
  // holds the names again.
  useEffect(() => {
    if (activeTab !== 'runner') return undefined;
    return () => {
      setRevealPlan(null);
      setOpenRoadmap(null);
    };
  }, [activeTab]);

  // The Bugs view leaving the screen retires an unanswered ticket, registered only once it is the active view (as above).
  useEffect(() => {
    if (activeTab !== 'kanban') return undefined;
    return () => setOpenTicket(null);
  }, [activeTab]);

  // Stable: the pane's reveal effect lists it as a dependency, and a fresh identity per render would
  // re-run a reveal the request had already retired.
  const clearReveal = useCallback(() => setRevealPlan(null), []);
  // Stable for the same reason: the tab's opening effect lists it.
  const clearOpenRoadmap = useCallback(() => setOpenRoadmap(null), []);

  // Stable: the panel's landing effect lists it.
  const clearOpenTicket = useCallback(() => setOpenTicket(null), []);

  return { revealPlan, clearReveal, openRoadmap, clearOpenRoadmap, openTicket, clearOpenTicket };
}

/** A ticket landing's value as the card it names: exactly `<boardId>/<cardId>`, both non-blank, or `null`. */
function ticketTargetOf(value: string): KanbanCardTarget | null {
  const parts = value.split('/').map((part) => part.trim());
  if (parts.length !== 2 || parts[0] === '' || parts[1] === '') return null;
  return { boardId: parts[0], cardId: parts[1] };
}

/** A param's value as a landing's name: the value itself, or `null` when the param is missing or blank. */
function nameOf(value: string | null): string | null {
  return value === null || value.trim() === '' ? null : value;
}
