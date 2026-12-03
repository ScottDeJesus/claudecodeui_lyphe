import type { CSSProperties } from 'react';

/** A side of its press a tooltip stands on. */
export type TooltipSide = 'top' | 'bottom' | 'left' | 'right';

type Size = { width: number; height: number };
type PressBox = { left: number; top: number; right: number; bottom: number };

/** Where a bubble stands once it is held inside its window. */
export type TooltipPlacement = {
  /** The side it stands on: the one asked for, or another when that one had no room. */
  side: TooltipSide;
  /** px it slides along its press, off the press's centre, to lie inside the window. */
  shift: number;
  /** px its arrow slides back along the bubble's edge, so it still points at the press. */
  arrow: number;
  /** The width it wraps at when no side holds it on one line; null when it stands at its own width. */
  cap: number | null;
};

/** A placement as the inline styles of the three elements Tooltip draws, and the side its arrow is drawn for. */
export type PlacedStyles = {
  side: TooltipSide;
  box: CSSProperties;
  bubble: CSSProperties | undefined;
  arrow: CSSProperties | undefined;
};

/** Between the press and its bubble. */
const GAP = 8;
/** Between a bubble and the window's edge. */
const EDGE = 8;
/** The narrowest column a label is wrapped into beside its press; with less room than this it goes below or above. */
const WRAP_FLOOR = 120;
/** How near a bubble's end its arrow may stand: the 8 px corner and half the 8 px arrow. */
const ARROW_INSET = 12;

/** The outer box while the bubble is read: off the screen, as wide as its words, as the placed box is. */
const MEASURING_BOX = 'position:fixed;top:-9999px;left:-9999px;width:max-content';

const OPPOSITE: Record<TooltipSide, TooltipSide> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
const isBeside = (side: TooltipSide) => side === 'left' || side === 'right';
const whole = (px: number) => Math.round(px) || 0;

/** A bubble that wraps at `cap`: read with these styles and drawn with them, so the size placed is the size shown. */
function wrapAt(cap: number): CSSProperties {
  return { maxWidth: cap + 'px', whiteSpace: 'normal', overflowWrap: 'anywhere' };
}

/** px to slide a bubble `length` long, centred on `centre`, so it lies inside `span`; one longer than the span is centred in it. */
function slideInside(centre: number, length: number, span: number): number {
  const low = EDGE + length / 2;
  const high = span - EDGE - length / 2;
  if (low > high) return whole(span / 2 - centre);
  return whole(Math.min(Math.max(centre, low), high) - centre);
}

/**
 * Where a tooltip stands so that all of it lies inside its window. Used by placeBubble below, which reads the real bubble.
 *
 * It stands on the side asked for whenever it fits there, so a label with room never moves. One that does not fit takes the
 * roomier of that side and its opposite. Beside a press (left, right), a label neither side holds on one line stays beside
 * it and wraps at that side's room: beside is where a finger holding the press leaves it readable. With under WRAP_FLOOR
 * of room it goes below the press, or above. Then it slides along the press until it is EDGE inside the window, and the
 * arrow slides back by as much, stopping ARROW_INSET from the bubble's end.
 *
 * `sizeAt` answers the bubble's size at its own width (null) or wrapped at a cap.
 */
export function placeTooltip(asked: TooltipSide, press: PressBox, within: Size, sizeAt: (cap: number | null) => Size): TooltipPlacement {
  const room: Record<TooltipSide, number> = {
    right: within.width - EDGE - GAP - press.right,
    left: press.left - GAP - EDGE,
    bottom: within.height - EDGE - GAP - press.bottom,
    top: press.top - GAP - EDGE,
  };
  const roomier = (side: TooltipSide) => (room[OPPOSITE[side]] > room[side] ? OPPOSITE[side] : side);
  const natural = sizeAt(null);

  let side = asked;
  let cap: number | null = null;
  if (isBeside(side) && natural.width > room[side]) {
    side = roomier(side);
    if (natural.width > room[side]) {
      if (room[side] >= WRAP_FLOOR) cap = Math.floor(room[side]);
      else side = 'bottom';
    }
  }
  if (!isBeside(side)) {
    const across = within.width - 2 * EDGE;
    if (across > 0 && natural.width > across) cap = Math.floor(across);
  }
  const size = cap === null ? natural : sizeAt(cap);
  if (!isBeside(side) && size.height > room[side]) side = roomier(side);

  const shift = isBeside(side)
    ? slideInside((press.top + press.bottom) / 2, size.height, within.height)
    : slideInside((press.left + press.right) / 2, size.width, within.width);
  const reach = Math.max((isBeside(side) ? size.height : size.width) / 2 - ARROW_INSET, 0);
  return { side, shift, arrow: whole(Math.min(Math.max(-shift, -reach), reach)), cap };
}

/** A placement as inline styles: the outer box at its anchor on the press, the bubble's wrap, the arrow's slide. */
function placedStyles(placement: TooltipPlacement, press: PressBox): PlacedStyles {
  const midX = (press.left + press.right) / 2;
  const midY = (press.top + press.bottom) / 2;
  // As wide as its words, whatever is left of the window past its anchor: the width it was read at.
  const box: CSSProperties = { position: 'fixed', zIndex: 9999, width: 'max-content' };
  switch (placement.side) {
    case 'bottom':
      box.left = midX + placement.shift;
      box.top = press.bottom + GAP;
      box.transform = 'translateX(-50%)';
      break;
    case 'left':
      box.left = press.left - GAP;
      box.top = midY + placement.shift;
      box.transform = 'translate(-100%, -50%)';
      break;
    case 'right':
      box.left = press.right + GAP;
      box.top = midY + placement.shift;
      box.transform = 'translateY(-50%)';
      break;
    case 'top':
    default:
      box.left = midX + placement.shift;
      box.top = press.top - GAP;
      box.transform = 'translate(-50%, -100%)';
      break;
  }
  const slid = 'calc(50% + ' + placement.arrow + 'px)';
  return {
    side: placement.side,
    box,
    bubble: placement.cap === null ? undefined : wrapAt(placement.cap),
    arrow: placement.arrow === 0 ? undefined : isBeside(placement.side) ? { top: slid } : { left: slid },
  };
}

/**
 * The box a tooltip is placed against: the one control its wrapper holds, else the wrapper itself.
 *
 * The label names the control, and the layout around a wrapper can stretch it far past the control: the places drawer
 * draws its head as a 28 px press in a wrapper as wide as the drawer, and a label placed against that wrapper stood a
 * drawer's width away from the press it names.
 */
function pressBox(wrapper: HTMLElement): PressBox {
  const only = wrapper.childNodes.length === 1 ? wrapper.firstElementChild : null;
  const box = only?.getBoundingClientRect();
  return box && box.width > 0 && box.height > 0 ? box : wrapper.getBoundingClientRect();
}

/**
 * Reads the bubble Tooltip has drawn and answers the styles that stand it inside `hostWindow`. Used by the shared Tooltip.
 *
 * The bubble is read at its own size, and at a cap's when it has to wrap, off the screen and free of the last placing; the
 * inline styles React wrote are put back before this returns, so what React next writes is compared with what is there.
 * `offsetWidth`, not the drawn box: the bubble pops in under a transform for its first quarter second.
 */
export function placeBubble(asked: TooltipSide, wrapper: HTMLElement, box: HTMLElement, bubble: HTMLElement, hostWindow: Window): PlacedStyles {
  const press = pressBox(wrapper);
  const root = hostWindow.document.documentElement;
  const within = { width: root.clientWidth || hostWindow.innerWidth, height: root.clientHeight || hostWindow.innerHeight };
  const written = [box.style.cssText, bubble.style.cssText];
  box.style.cssText = MEASURING_BOX;
  const sizeAt = (cap: number | null): Size => {
    bubble.style.cssText = '';
    if (cap !== null) Object.assign(bubble.style, wrapAt(cap));
    return { width: bubble.offsetWidth, height: bubble.offsetHeight };
  };
  const placement = placeTooltip(asked, press, within, sizeAt);
  box.style.cssText = written[0];
  bubble.style.cssText = written[1];
  return placedStyles(placement, press);
}
