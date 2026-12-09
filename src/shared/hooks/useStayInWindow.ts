import { useLayoutEffect } from 'react';
import type { RefObject } from 'react';

/** The air a pop-up keeps from the window's edges, in px. */
const WINDOW_MARGIN = 8;

/**
 * NO POP-UP STANDS OUT OF VIEW. While `active`, the element `ref` holds is measured where its own placing put it, and where any of it
 * is past the window's edges it is moved back in by the least that shows it whole (the CSS `translate` property, which leaves its
 * `transform` and so its entrance alone). One taller or wider than the window keeps its top and its start in view. It is measured
 * again when it changes size (its content arrives, a row is added) and when the window does.
 *
 * It is the net under a pop-up's own placing, not that placing: a card or a menu still says where it wants to stand, beside what
 * opened it, and this only refuses a place the reader cannot see.
 *
 * `hostWindow` is the window the pop-up is drawn in (a chat in a window of its own is not the opener's).
 *
 * Used by the chat module's `PinnedSubagents` (a helper's card) and `useComposerMenuAnchor` (every menu over the chat's line).
 */
export function useStayInWindow(ref: RefObject<HTMLElement | null>, active: boolean, hostWindow: Window = window): void {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!active || element === null) return undefined;
    const settle = () => {
      element.style.translate = '';
      // Its layout size about its drawn middle, not its drawn box: one that enters small (a scale) is measured as it will stand.
      const drawn = element.getBoundingClientRect();
      const width = element.offsetWidth || drawn.width;
      const height = element.offsetHeight || drawn.height;
      const box = { left: drawn.left + (drawn.width - width) / 2, top: drawn.top + (drawn.height - height) / 2, right: 0, bottom: 0 };
      box.right = box.left + width;
      box.bottom = box.top + height;
      const { innerWidth, innerHeight } = hostWindow;
      // Past the end is brought back first, then past the start, so one too large for the window shows its start.
      let dx = Math.min(0, innerWidth - WINDOW_MARGIN - box.right);
      dx += Math.max(0, WINDOW_MARGIN - (box.left + dx));
      let dy = Math.min(0, innerHeight - WINDOW_MARGIN - box.bottom);
      dy += Math.max(0, WINDOW_MARGIN - (box.top + dy));
      if (Math.abs(dx) >= 1 || Math.abs(dy) >= 1) element.style.translate = `${Math.round(dx)}px ${Math.round(dy)}px`;
    };
    settle();
    const observer = new ResizeObserver(settle);
    observer.observe(element);
    hostWindow.addEventListener('resize', settle);
    return () => {
      observer.disconnect();
      hostWindow.removeEventListener('resize', settle);
      element.style.translate = '';
    };
  });
}
