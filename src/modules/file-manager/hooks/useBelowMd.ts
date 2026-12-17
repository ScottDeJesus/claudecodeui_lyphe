import { useSyncExternalStore } from 'react';

/** Tailwind's `max-md`, as the browser reads it. */
const BELOW_MD_QUERY = '(max-width: 767.98px)';

/** The browser's one answer, made once: `matchMedia` hands back a live object every read and subscriber shares. */
const belowMd = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(BELOW_MD_QUERY) : null;

function subscribe(listener: () => void): () => void {
  belowMd?.addEventListener('change', listener);
  return () => belowMd?.removeEventListener('change', listener);
}

const getSnapshot = () => belowMd?.matches ?? false;

/**
 * Whether the window is narrower than `md`, kept current as it is resized or turned.
 *
 * Used by the file-manager module's PreviewHeader alone, for the one fold a class cannot spell:
 * WHICH tabs it hands the kit. Everything else below `md` in this module is a `max-md:` class,
 * and should stay one.
 */
export function useBelowMd(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot);
}
