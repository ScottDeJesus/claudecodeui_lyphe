import { useEffect, useState } from 'react';

/** The window width, in px, from which a page that is read has room for two panes: a list's column and what is chosen beside it. */
const DESK_FROM_PX = 1180;

/**
 * Whether the window has a desk's room for two panes side by side. Read from the window's own width and kept as it changes, so a
 * window dragged narrower goes back to the one column.
 *
 * Used by the rnd module's `RndPanel` (through its `useRndDesk`) and the schedules module's `SchedulesPanel`.
 */
export function useDeskRoom(): boolean {
  const query = '(min-width: ' + DESK_FROM_PX + 'px)';
  // Whether the window is at a desk's width now.
  const [desk, setDesk] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const media = window.matchMedia(query);
    const read = () => setDesk(media.matches);
    read();
    media.addEventListener('change', read);
    return () => media.removeEventListener('change', read);
  }, [query]);
  return desk;
}
