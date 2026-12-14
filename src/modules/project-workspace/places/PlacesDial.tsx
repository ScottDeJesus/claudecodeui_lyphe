import '@/modules/project-workspace/places/places.css';

import { useId } from 'react';
import type { CSSProperties } from 'react';

import type { Place, PlaceId } from '@/shared/types';

/** A point at radius `r` and bearing `a` (degrees clockwise from the top) from the middle. */
function polar(cx: number, cy: number, r: number, a: number): [number, number] {
  const t = (a * Math.PI) / 180;
  return [cx + r * Math.sin(t), cy - r * Math.cos(t)];
}

/** The dial's two rings, in its own 100-unit box, the inner's and the outer's places at these radii, with room outside the outer for a bead. */
const DIAL_INNER_R = 27;
const DIAL_OUTER_R = 44;

/**
 * How far round its ring the place on screen is lit on the dial either side of its bearing, in degrees: about a sector's width, and on
 * a crowded ring no more than this share of the way to the next place, so the lit span never reaches a neighbour's tick.
 */
const DIAL_HERE_HALF = { inner: 20, outer: 12 } as const;
const DIAL_HERE_SHARE = 0.4;

/** Where one place stands on the dial: its ring's radius, its bearing in degrees clockwise from the top, and how far either side of it is lit while it is the place on screen. */
type Stand = { r: number; bearing: number; half: number };

/** A seat on the dial: whose it is and which ring it is on. A `Place` is one; a seat alone is a place that is not there now, its bearing kept for it. */
export type DialSeat = Pick<Place, 'id' | 'ring'>;

/**
 * WHERE EACH PLACE STANDS, read from the seats the dial is handed and nothing else: each ring's seats in the list's order, the first
 * at the top and the rest evenly round the whole circle. So no two places of a ring share a bearing however many it holds, and a place
 * added to the list takes its seat with no table to keep beside it. A place that is not there now leaves its seat in the list, empty,
 * so a ring's count does not change and every other place keeps its angle, for the eye to learn.
 */
function standsOf(seats: DialSeat[]): Map<PlaceId, Stand> {
  const stands = new Map<PlaceId, Stand>();
  for (const ring of ['inner', 'outer'] as const) {
    const onRing = seats.filter((seat) => seat.ring === ring);
    const sector = 360 / Math.max(onRing.length, 1);
    const r = ring === 'inner' ? DIAL_INNER_R : DIAL_OUTER_R;
    const half = Math.min(DIAL_HERE_HALF[ring], sector * DIAL_HERE_SHARE);
    onRing.forEach((seat, index) => stands.set(seat.id, { r, bearing: index * sector, half }));
  }
  return stands;
}

/**
 * THE PLACES DIAL: the face of the press that brings the places up (the rail's at a desk, the menu's on a phone), so the press says
 * three things before it is pressed. Its two rings, with a tick for every place of `places` at its seat's bearing (`standsOf` over
 * `seats`: every seat round the rings in the navigation's order, taken by its place or left empty and drawn as nothing);
 * the place on screen lit along its ring; and what waits elsewhere, where it waits: a bead on its place's tick, the accent's breathing
 * for a word owed, the green for finished work not yet seen (`waiting`, the places the press's description names). A bead is drawn
 * only for a place this dial draws, by its id, so a bead never stands where there is no tick. A chrome core in its middle.
 *
 * Decoration to a reader of the screen, who hears the press's name and description. Used by this module's `PlacesMenu` and `PlacesRail`.
 */
export function PlacesDial({ places, seats, waiting }: { places: Place[]; seats: DialSeat[]; waiting: Place[] }) {
  // The core's chrome, by an id of this dial's own: two dials on a page must not share one gradient's fate.
  const chromeId = `places-dial-${useId().replace(/:/g, '')}`;
  const stands = standsOf(seats);
  const at = (r: number, a: number) => polar(50, 50, r, a).map((v) => v.toFixed(2)).join(' ');
  const ticks = places.flatMap((place) => {
    const stand = stands.get(place.id);
    return stand === undefined ? [] : [`M${at(stand.r - 4, stand.bearing)}L${at(stand.r + 4, stand.bearing)}`];
  }).join('');
  const here = places.find((place) => place.here);
  const hereStand = here === undefined ? undefined : stands.get(here.id);
  const hereArc = hereStand === undefined
    ? null
    : `M${at(hereStand.r, hereStand.bearing - hereStand.half)}A${hereStand.r} ${hereStand.r} 0 0 1 ${at(hereStand.r, hereStand.bearing + hereStand.half)}`;
  const beads = waiting.flatMap((place) => {
    const stand = stands.get(place.id);
    return stand === undefined ? [] : [{ place, stand }];
  });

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
      {beads.map(({ place, stand }, index) => {
        const [x, y] = polar(50, 50, stand.r, stand.bearing);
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
