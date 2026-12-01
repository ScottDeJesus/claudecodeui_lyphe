import '@/modules/project-workspace/places/places.css';

import { useId } from 'react';
import type { CSSProperties } from 'react';

import type { Place, PlaceId } from '@/shared/types';

/**
 * Where each place stands on its ring: its slot, the same every time, so the eye learns the angle. The inner ring's five from the
 * top round clockwise, the outer's nine likewise.
 */
const SLOT: Record<PlaceId, number> = { home: 0, station: 1, roadmap: 2, bugs: 3, autopilot: 3, chat: 4, suite: 0, rnd: 0, cerberus: 1, analytics: 2, insights: 2, inbox: 3, api: 4, universe: 5, schedules: 6, rules: 1, accounts: 7, settings: 8 };

/** The bearings of the slots, in degrees clockwise from the top: the whole circle on either ring. */
const INNER_BEARINGS = [0, 72, 144, 216, 288];
const OUTER_BEARINGS = [0, 40, 80, 120, 160, 200, 240, 280, 320];

/** A point at radius `r` and bearing `a` (degrees clockwise from the top) from the middle. */
function polar(cx: number, cy: number, r: number, a: number): [number, number] {
  const t = (a * Math.PI) / 180;
  return [cx + r * Math.sin(t), cy - r * Math.cos(t)];
}

/** The dial's two rings, in its own 100-unit box, the inner's and the outer's places at these radii, with room outside the outer for a bead. */
const DIAL_INNER_R = 27;
const DIAL_OUTER_R = 44;

/** How far round its ring the place on screen is lit on the dial either side of its bearing, in degrees: about a sector's width. */
const DIAL_HERE_HALF = { inner: 20, outer: 12 } as const;

/**
 * THE PLACES DIAL: the face of the press that brings the places up (the rail's at a desk, the menu's on a phone), so the press says
 * three things before it is pressed. Its two rings, with a tick for every place at its slot's bearing; the place on screen lit along its
 * ring; and what waits elsewhere, where it waits: a bead on the ring at its place's bearing, the accent's breathing for a word owed, the
 * green for finished work not yet seen (`waiting`, the places the press's description names). A chrome core in its middle.
 *
 * Decoration to a reader of the screen, who hears the press's name and description. Used by this module's `PlacesMenu` and `PlacesRail`.
 */
export function PlacesDial({ places, waiting }: { places: Place[]; waiting: Place[] }) {
  // The core's chrome, by an id of this dial's own: two dials on a page must not share one gradient's fate.
  const chromeId = `places-dial-${useId().replace(/:/g, '')}`;
  const radiusOf = (place: Place) => (place.ring === 'inner' ? DIAL_INNER_R : DIAL_OUTER_R);
  const bearingOf = (place: Place) => (place.ring === 'inner' ? INNER_BEARINGS : OUTER_BEARINGS)[SLOT[place.id]];
  const at = (r: number, a: number) => polar(50, 50, r, a).map((v) => v.toFixed(2)).join(' ');
  const ticks = places.map((place) => `M${at(radiusOf(place) - 4, bearingOf(place))}L${at(radiusOf(place) + 4, bearingOf(place))}`).join('');
  const here = places.find((place) => place.here) ?? null;
  let hereArc: string | null = null;
  if (here !== null) {
    const r = radiusOf(here);
    const half = DIAL_HERE_HALF[here.ring];
    hereArc = `M${at(r, bearingOf(here) - half)}A${r} ${r} 0 0 1 ${at(r, bearingOf(here) + half)}`;
  }

  return (
    <svg className="places-dial" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id={chromeId} cx="38%" cy="32%" r="72%">
          <stop offset="0%" style={{ stopColor: 'var(--chrome-highlight, #ffffff)' }} />
          <stop offset="28%" style={{ stopColor: 'var(--chrome-light, #dce1e6)' }} />
          <stop offset="62%" style={{ stopColor: 'var(--chrome-mid, #8c939b)' }} />
          <stop offset="86%" style={{ stopColor: 'var(--chrome-dark, #3b4046)' }} />
          <stop offset="100%" style={{ stopColor: 'var(--chrome-rim, #b9c1c9)' }} />
        </radialGradient>
      </defs>
      <circle className="places-dial-ring" cx={50} cy={50} r={DIAL_OUTER_R} />
      <circle className="places-dial-ring" cx={50} cy={50} r={DIAL_INNER_R} />
      <path className="places-dial-ticks" d={ticks} />
      {hereArc !== null && <path className="places-dial-here" d={hereArc} />}
      <circle className="places-dial-core" cx={50} cy={50} r={11} fill={`url(#${chromeId})`} />
      {waiting.map((place, index) => {
        const [x, y] = polar(50, 50, radiusOf(place), bearingOf(place));
        return (
          <circle
            key={place.id}
            className="places-dial-bead"
            data-mark={place.mark?.kind}
            cx={x}
            cy={y}
            r={8}
            style={{ '--i': index } as CSSProperties}
          />
        );
      })}
    </svg>
  );
}
