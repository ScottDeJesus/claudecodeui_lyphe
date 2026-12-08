import { useContext, useMemo } from 'react';

import type { useFollowups } from '@/modules/followups';
import { createStableContext } from '@/shared/context/stableContext';
import type { SessionPanelVersionHead } from '@/shared/types';

/**
 * What the chat's panel is, for the places that draw a part of it: the panel beside the talk (or in its place on a narrow screen), its switch in the chat's head,
 * the marks in the talk where the chat put a thing there, and the chat's follow-ups with their own switch beside the panel's.
 */
export type SessionPanelValue = {
  /** The chat's versions, oldest first; empty while the panel shows nothing or has not been read. */
  versions: readonly SessionPanelVersionHead[];
  /** The version on show: the one the reader walked back to, else the newest. Null while the panel shows nothing. */
  viewing: SessionPanelVersionHead | null;
  /** Whether the reader is on the newest version. */
  onLatest: boolean;
  /** Goes to a version by its id, or to the newest for null; a version asked for by its id brings the panel in front too. */
  lookAt: (id: number | null) => void;
  /** The chat's follow-ups (its next steps and known gaps), the one reading their list and their switch's count share. */
  followups: ReturnType<typeof useFollowups>;
  /** What the panel has to show: `none` (no panel is drawn) or `shown` (a thing the chat put there). Follow-ups never make one. */
  form: 'none' | 'shown';
  /**
   * Whether the page keeps a place for the chat's follow-ups beside the talk: at a desk they stand in the chat's side column, under
   * its core (`SessionFollowups`). Where it keeps none (a narrow screen) they open as a window over the chat.
   */
  followupsApart: boolean;
  /** Whether the follow-ups are on show now: in their column at a desk (remembered), or as the window on a narrow screen. */
  followupsOpen: boolean;
  /** Shows the follow-ups or puts them away: the press of their switch in the chat's head, and the window's own way out. */
  setFollowupsOpen: (open: boolean) => void;
  /** Whether the panel is open: `panel` while it stands (beside the talk, or in its place where there is no room), `talk` while it is put away. */
  view: 'talk' | 'panel';
  setView: (view: 'talk' | 'panel') => void;
  /**
   * How an open panel stands: `beside` the talk as a pane at its end, where the chat's pane has the room for both, or `over` it, in
   * the talk's place. Said by `SessionPanelLayout`, which measures the pane; `over` until it has.
   */
  fit: 'beside' | 'over';
  setFit: (fit: 'beside' | 'over') => void;
};

/** Null outside a provider: the floating chat and an exported transcript have no panel, and each part then draws nothing. */
export const SessionPanelContext = createStableContext<SessionPanelValue | null>(import.meta.hot, 'SessionPanelContext', null);

/**
 * The chat's panel as the chat's head reads it for its back arrow: null while the panel is put away (or there is none), else the
 * press that puts it away. While a panel is open the head's back arrow and Escape put it away first, as the station's do its panel,
 * and only the next press leaves the chat.
 *
 * Used by project-workspace's `ChatHead`.
 */
export function useSessionPanelBack(): (() => void) | null {
  const panel = useContext(SessionPanelContext);
  const open = panel !== null && panel.form !== 'none' && panel.view === 'panel';
  const setView = panel?.setView;
  return useMemo(() => (open && setView ? () => setView('talk') : null), [open, setView]);
}

/** The panel of the chat on screen, or null where there is none to speak of (no provider over this part of the page). Read by the module's own parts. */
export function useSessionPanel(): SessionPanelValue | null {
  return useContext(SessionPanelContext);
}
