import '@/modules/project-workspace/places/places.css';

import { AudioLines, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';

import { CompanionCore, useCompanion } from '@/modules/companion';
import { useUiPreferences } from '@/shared/context/UiPreferencesContext';
import { PlacesDial } from '@/modules/project-workspace/places/PlacesDial';
import type { DialSeat } from '@/modules/project-workspace/places/PlacesDial';
import { useAutopilot } from '@/shared/hooks/useAutopilot';
import type { AutopilotPulse, Place } from '@/shared/types';
import { Tooltip } from '@/shared/ui';

/** The side of the square Kaylee's core is drawn in at the rail's foot, in px: the rail's width less the air it keeps at each side. */
const RAIL_CORE_SIZE = 56;

/** How long the rail takes to leave, in ms: the drawer sliding away, the marks fading as the column folds. Matches `places.css`. */
const RAIL_LEAVE_MS = 200;

/** What the dial's light says, where the locale has no words under `places.autopilot.<light>`. */
const LIGHT_WORDS = { off: 'Autopilot is off', working: 'Autopilot is working', bug: 'Autopilot fixed a bug', heal: 'A heal landed', scout: 'The scout is back' } as const;

type PlacesRailProps = {
  /** Every place the navigation leads to, in the navigation's order. */
  places: Place[];
  /** Every seat on the dial at the rail's head, in that order: `places`, and the seats left empty for a place that is not there now. */
  seats: DialSeat[];
  /** What waits away from here, each as the mark this rail draws it under (a group's screens as their one mark): the beads on the dial at the rail's head. */
  waiting: Place[];
  /**
   * Whether Kaylee's core stands at the rail's foot. Not on the pages that draw that core themselves (the sessions home, Kaylee's station,
   * and Autopilot's At work): one companion is never drawn twice on a page. Its place is kept either way, so no mark moves between pages.
   */
  corePlaced: boolean;
  /**
   * The acts that are not places, over the rail's foot: the applications' (the list of them always; reload, close and open in a tab
   * while one is up) and New project. None at the station. Each is its glyph, named by its tooltip (written out in a phone's drawer).
   */
  acts: { key: string; label: string; icon: ComponentType<{ className?: string }>; run: () => void }[];
  /** What Autopilot is doing, shown on the dial at the rail's head: its rings breathe while it works, go green as a thing lands, and its ticks turn once as a scout comes back. */
  pulse?: AutopilotPulse;
  /** The menu's press at the rail's head, at a desk: the rail is hidden, and the same press at the start of each page's head brings it back. */
  onFold: () => void;
  /**
   * On a phone: the rail is a drawer brought out over the page by the menu's press, and takes no width from it. It is a menu of the
   * places, named Places. A place chosen, its head's press, Escape or a press on the dimmed page hides it (`onHide`).
   */
  drawer?: boolean;
  /** The drawer is put away. */
  onHide?: () => void;
  /**
   * At a desk: the rail is hidden but for the menu's press at its head, in a narrow strip of its own, so the press that brings it back
   * stands where the press that hid it stood.
   */
  folded?: boolean;
  /** At a desk: each place's name is written beside its mark, in a wider column (the reader's `placesRailNames`). */
  names?: boolean;
  /** The press at the rail's foot that turns the names on and off; left off, there is no such press (a phone's drawer). */
  onNames?: () => void;
};

/**
 * THE PLACES DOWN THE LEFT EDGE OF EVERY PAGE: every place, in the navigation's order, as marks on one spine. Each
 * mark is its place's glyph alone (its name, and what waits there, are its tooltip and its name to a reader of the screen); the place
 * on screen is lit and the spine thickens at it; what waits elsewhere is a bead on the spine over its place (the accent's, breathing,
 * for a word owed; the green for finished work unseen), as the dial shows it at that place's bearing. A press goes there by the
 * place's own `go`, so the last chat floats as it does from the palette.
 *
 * TOP TO FOOT: the menu's press (the dial, `PlacesDial`), which hides the rail, where the same press at the start of each page's head shows it again; the places visited most (the dial's inner
 * ring) but the station; the rest (its outer ring) but the two that open over the page; then, at the foot, those two (Accounts and
 * Settings), over them the acts that are not places (Apps and what can be done to an application that is up, New project), and Kaylee's core, which is the way to her station and wears her two rings (her conversation's fullness, the account's
 * week) as it does on every page.
 *
 * IT MAKES ITS OWN ROOM. While it is mounted the document carries `data-places-rail`, by which every page's box (the workspace frame,
 * the sessions home, the station: each `pwa-status-clear`) starts at the rail's far edge (`places.css`). Nothing of a page is covered.
 *
 * ON A PHONE IT IS A DRAWER (`drawer`): the menu in a head's corner brings it out over the dimmed page, and a place chosen, the dial
 * at its head, Escape or a press on the dimmed page puts it away. It takes no width from the page there.
 *
 * Drawn by this module's `PlacesProvider`, once for every page, while the reader's `placesRail` is on: standing at a desk, and on a
 * phone while its drawer is out.
 */
export function PlacesRail({ places, seats, waiting, corePlaced, acts, pulse, onFold, drawer = false, onHide, folded = false, names = false, onNames }: PlacesRailProps) {
  // Whether each mark's name is written beside it: always in a phone's drawer, by choice at a desk.
  const worded = drawer || names;

  // THE DRAWER LEAVES AS IT CAME: asked to hide, it slides away and the dimmed page clears, and only then is it gone (`places.css`).
  const [leaving, setLeaving] = useState(false);
  const hide = useCallback(() => {
    if (!drawer) return;
    setLeaving(true);
    window.setTimeout(() => onHide?.(), RAIL_LEAVE_MS);
  }, [drawer, onHide]);
  // AT A DESK the marks stay drawn while the rail folds, fading as its column narrows, and are let go once it has.
  const [held, setHeld] = useState(folded);
  if (!folded && held) setHeld(false);
  useEffect(() => {
    if (!folded) return undefined;
    const timer = window.setTimeout(() => setHeld(true), RAIL_LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [folded]);
  const bare = folded && held;
  const { t } = useTranslation();
  const { picture, open: companionOpen, setOpen: setCompanionOpen } = useCompanion();
  // Kaylee Station put away (Settings, Appearance): no button for the panel and no core at the rail's foot, nor a place kept for one.
  const { hideKayleeStation } = useUiPreferences();
  const companionName = picture?.settings.name ?? t('companion.defaultName');
  const autopilotOff = useAutopilot().picture?.master === false;

  // A layout effect, so the pages have moved over in the commit that draws the rail and it is never painted over one.
  // A drawer lies over the page and moves nothing.
  useLayoutEffect(() => {
    if (drawer) return undefined;
    const root = document.documentElement;
    root.setAttribute('data-places-rail', folded ? 'folded' : names ? 'names' : '');
    return () => root.removeAttribute('data-places-rail');
  }, [drawer, folded, names]);

  // The drawer takes the focus as it comes out, and Escape puts it away before the page hears the key.
  const headRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!drawer) return undefined;
    headRef.current?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // An Escape inside her panel is the panel's own (it closes her and returns to her door in this drawer).
      if (event.target instanceof Element && event.target.closest('[data-companion-panel]')) return;
      event.preventDefault();
      event.stopPropagation();
      hide();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [drawer, hide]);
  const go = (place: Place) => () => {
    place.go();
    hide();
  };

  const station = places.find((place) => place.id === 'station');
  const atFoot = (place: Place) => place.id === 'accounts' || place.id === 'settings';
  const most = places.filter((place) => place.ring === 'inner' && place.id !== 'station');
  const rest = places.filter((place) => place.ring === 'outer' && !atFoot(place));
  const foot = places.filter(atFoot);

  const mark = (place: Place) => {
    const Glyph = place.icon;
    const words = place.mark === null ? place.label : `${place.label} · ${place.mark.words}`;
    return (
      <Tooltip key={place.id} position="right" showOnFocus content={words}>
        <button
          type="button"
          className="places-rail-place"
          data-place={place.id}
          data-place-name={place.id}
          data-here={place.here ? 'true' : undefined}
          aria-current={place.here ? 'page' : undefined}
          role={drawer ? 'menuitem' : undefined}
          aria-label={drawer ? place.label : words}
          aria-description={drawer && place.mark !== null ? place.mark.words : undefined}
          onClick={go(place)}
        >
          <span className="places-rail-glyph">
            {place.mark !== null && <span className="places-rail-bead" data-mark={place.mark.kind} aria-hidden="true" />}
            <Glyph className="size-5" strokeWidth={1.75} />
          </span>
          {/* On a phone there is no pointer to hover with, so the drawer writes each place's name beside its mark. */}
          {worded && <span className="places-rail-word">{place.label}</span>}
        </button>
      </Tooltip>
    );
  };


  const doorWords = t('companion.door.label', { defaultValue: '{{name}}', name: companionName });
  const hideWords = t('places.rail.hide', { defaultValue: 'Hide the navigation' });
  const namesWords = names ? t('places.rail.hideNames', { defaultValue: 'Hide names' }) : t('places.rail.showNames', { defaultValue: 'Show names' });
  const foldWords = folded ? t('places.rail.show', { defaultValue: 'Show the navigation' }) : hideWords;
  // What Autopilot is doing, said after the press's own words: the dial shows it, and a reader of the screen hears it.
  // The master off is the dial's first word: nothing runs by itself, whatever is still finishing.
  const light = autopilotOff ? 'off' : pulse?.landed ?? (pulse?.working ? 'working' : null);
  const lightWords = light === null ? null : t('places.autopilot.' + light, { defaultValue: LIGHT_WORDS[light] });
  const headWords = lightWords === null ? foldWords : `${foldWords} · ${lightWords}`;

  return (
    <>
    {drawer && <div className="places-rail-scrim" data-places-rail-scrim="" data-leaving={leaving ? 'true' : undefined} aria-hidden="true" onClick={hide} />}
    <nav
      className="places-rail"
      data-places-rail-nav=""
      data-drawer={drawer ? 'true' : undefined}
      data-folded={folded ? 'true' : undefined}
      data-leaving={leaving || (folded && !held) ? 'true' : undefined}
      data-worded={worded ? 'true' : undefined}
      data-core={corePlaced ? 'true' : undefined}
      role={drawer ? 'menu' : undefined}
      aria-label={t('places.wheel', { defaultValue: 'Places' })}
    >
      <Tooltip position="right" showOnFocus content={headWords}>
        <button ref={headRef} type="button" className="places-menu places-rail-fold" data-places-rail-head="" data-autopilot={light ?? undefined} aria-expanded={!folded} aria-label={headWords} onClick={drawer ? hide : onFold}>
          <PlacesDial places={places} seats={seats} waiting={waiting} />
        </button>
      </Tooltip>
      {!bare && (
      <>
      <div className="places-rail-run">
        {most.map(mark)}
        <span className="places-rail-gap" aria-hidden="true" />
        {rest.map(mark)}
      </div>
      <div className="places-rail-foot">
        {acts.map((act) => {
          const Glyph = act.icon;
          return (
            <Tooltip key={act.key} position="right" showOnFocus content={act.label}>
              <button
                type="button"
                className="places-rail-place"
                data-place-act={act.key}
                role={drawer ? 'menuitem' : undefined}
                aria-label={act.label}
                onClick={() => {
                  act.run();
                  hide();
                }}
              >
                <span className="places-rail-glyph">
                  <Glyph className="size-5" />
                </span>
                {worded && <span className="places-rail-word">{act.label}</span>}
              </button>
            </Tooltip>
          );
        })}
        {acts.length > 0 && <span className="places-rail-gap" aria-hidden="true" />}
        {/* HER DOOR, the way to her panel on every page, and her core opens the station. Named for her, lit by
            aria-expanded; `data-companion-door` is what her panel hands focus back to as it closes. */}
        {!hideKayleeStation && (
        <Tooltip position="right" showOnFocus content={doorWords}>
          <button
            type="button"
            className="places-rail-place"
            data-companion-door=""
            data-here={companionOpen ? 'true' : undefined}
            role={drawer ? 'menuitem' : undefined}
            aria-label={doorWords}
            aria-expanded={companionOpen}
            onClick={() => {
              setCompanionOpen(!companionOpen);
              // No hide(): on a phone her sheet stands over the drawer (z-61 over 50) and the drawer stays out under it, so closing
              // her hands focus back to this door, which a drawer put away would have taken off the screen.
            }}
          >
            <span className="places-rail-glyph">
              <AudioLines aria-hidden="true" className="size-5" strokeWidth={1.75} />
            </span>
            {worded && <span className="places-rail-word">{doorWords}</span>}
          </button>
        </Tooltip>
        )}
        {foot.map(mark)}
        {onNames !== undefined && (
          <Tooltip position="right" showOnFocus content={namesWords}>
            <button type="button" className="places-rail-place" data-places-rail-names="" aria-pressed={names} aria-label={namesWords} onClick={onNames}>
              <span className="places-rail-glyph">
                {names ? <ChevronsLeft className="size-5" strokeWidth={1.75} /> : <ChevronsRight className="size-5" strokeWidth={1.75} />}
              </span>
              {worded && <span className="places-rail-word">{namesWords}</span>}
            </button>
          </Tooltip>
        )}
        {/* The drawer keeps no empty place for a core that is not drawn: a phone's height is for the places. */}
        {!hideKayleeStation && (!drawer || (corePlaced && station !== undefined)) && (
        <div className="places-rail-core" style={{ width: RAIL_CORE_SIZE, height: RAIL_CORE_SIZE }}>
          {corePlaced && station !== undefined && (
            <CompanionCore
              size={RAIL_CORE_SIZE}
              label={t('home.station', { name: companionName })}
              onPress={go(station)}
              layered={false}
              pressMarks={{ 'data-rail-core': '' }}
            />
          )}
        </div>
        )}
      </div>
      </>
      )}
    </nav>
    </>
  );
}
