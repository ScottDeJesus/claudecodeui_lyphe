/**
 * The geometry of a whole-name tab strip (`Tabs`' `equal="whole"`): a strip that is its own sideways scroller.
 * Used by `Tabs.tsx` alone; it stands beside it so that file stays the strip's markup, keys and indicator.
 */

/** A tab's place in its strip: where it starts and how wide it is, in the strip's own pixels. */
export type StripBox = { left: number; width: number };

/**
 * A tab's box inside its strip, to the fraction of a pixel. `offsetLeft` and `offsetWidth` are whole pixels, and a
 * bar set by them can end a pixel past the last tab: in a strip that scrolls itself that is a pixel it can then be
 * scrolled by (measured at 1440: four 332.5 px tabs, the bar ending at 1337 of 1336). Read off the two rects and
 * divided by the strip's own scale, so a strip drawn inside a scaled frame still answers in its own pixels.
 */
export function boxInStrip(list: HTMLElement, tab: HTMLElement): StripBox {
  const strip = list.getBoundingClientRect();
  const box = tab.getBoundingClientRect();
  const scale = list.offsetWidth > 0 && strip.width > 0 ? strip.width / list.offsetWidth : 1;
  return { left: (box.left - strip.left) / scale - list.clientLeft + list.scrollLeft, width: box.width / scale };
}

/**
 * Brings the chosen tab whole into its strip. It moves the strip alone, never `scrollIntoView`: that also moves
 * every scroller above the strip, so a strip far down a page would pull the page to itself on mount. The browser's
 * own focus scroll is not enough either: a finger's press focuses nothing on some phones, a stored choice focuses
 * nothing at all, and the chosen tab grows with its weight after focus has placed it. Half a pixel of slack, so a
 * tab already standing at an edge moves nothing.
 */
export function revealChosen(list: HTMLElement, chosen: StripBox) {
  const end = chosen.left + chosen.width;
  if (chosen.left < list.scrollLeft - 0.5) list.scrollLeft = chosen.left;
  else if (end > list.scrollLeft + list.clientWidth + 0.5) list.scrollLeft = end - list.clientWidth;
}

/** The ends of the strip that tabs lie past (`start`, `end`, `start end`, or '' for neither): what the sheet shades. */
export function endsWithMore(list: HTMLElement): string {
  const past = list.scrollWidth - list.clientWidth - list.scrollLeft;
  return [list.scrollLeft > 1 ? 'start' : '', past > 1 ? 'end' : ''].filter(Boolean).join(' ');
}
