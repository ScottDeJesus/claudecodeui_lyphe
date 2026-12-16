import { useLayoutEffect } from 'react';
import type { RefObject } from 'react';

/** What the reveal reads; every value is the preview pane's own. */
type PreviewRevealInput = {
  /** The arranger `FileManager` handed the pane: the one node this hook writes to. */
  paneScrollRef: RefObject<HTMLDivElement>;
  /** The pane's outermost element, whose top is brought to the arranger's. */
  sectionRef: RefObject<HTMLElement>;
  /** The selected file, project-relative. Null when nothing is selected. */
  selectedPath: string | null;
  /** Which ask chose that file. It moves on every open, a repeat press of the selected row included. */
  targetNonce: number;
};

/**
 * Puts the preview pane on screen when a file is asked for: a row pressed, a file opened from the
 * tree, chat, git or the palette, with a line or without one.
 *
 * Used by the file-manager module's PreviewPane alone.
 *
 * Wherever the two panes stack inside the arranger (below `md`, and wherever the card is too narrow
 * to seat them side by side) the preview begins a whole listing down. Measured at 390x844: its top
 * at y=829, so a row press changed nothing the reader could see but the row's bar. The pane's line
 * reveal only ever ran for an ask that named a line.
 *
 * One bounded write to `scrollTop` on the arranger the pane was GIVEN, and only when it can scroll;
 * NEVER `scrollIntoView`, for the reason PreviewPane's line reveal spells out. Side by side both
 * panes are capped to the arranger's height, it has nothing to move, and the listing stays put.
 *
 * Keyed on the ASK and on nothing else: a re-read of the file on screen (Refresh, a save) is not an
 * ask, and must not pull a reader who has scrolled back to the listing down again.
 *
 * The write is repeated while the pane GROWS under it. At the press the pane is a spinner tall, so
 * the arranger cannot scroll far enough to seat its top, and the body arrives later still (measured
 * at 768x1024: 260px of a 794px pane on screen once the file had drawn). A ResizeObserver on the
 * pane says when it has grown, and the reveal runs again, but only while the arranger still stands
 * where this hook left it. Once the reader has moved it, by hand or through a crumb, it is theirs.
 */
export function usePreviewReveal({ paneScrollRef, sectionRef, selectedPath, targetNonce }: PreviewRevealInput) {
  // One string per ask, so the effect below runs for an ask and for nothing else.
  const ask = selectedPath === null ? null : `${targetNonce} ${selectedPath}`;

  useLayoutEffect(() => {
    const arranger = paneScrollRef.current;
    const pane = sectionRef.current;
    if (ask === null || !arranger || !pane) {
      return undefined;
    }
    // Answers where the arranger stands afterwards, read back: the browser clamps and rounds what it is given.
    const reveal = () => {
      if (arranger.scrollHeight > arranger.clientHeight) {
        const paneTop = arranger.scrollTop + pane.getBoundingClientRect().top - arranger.getBoundingClientRect().top;
        arranger.scrollTop = Math.max(0, paneTop);
      }
      return arranger.scrollTop;
    };
    let stoodAt = reveal();
    const observer = new ResizeObserver(() => {
      if (arranger.scrollTop !== stoodAt) {
        observer.disconnect();
        return;
      }
      stoodAt = reveal();
    });
    observer.observe(pane);
    return () => observer.disconnect();
  }, [ask, paneScrollRef, sectionRef]);
}
