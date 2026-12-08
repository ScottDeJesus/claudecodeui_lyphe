import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import '@/modules/session-panel/sessionPanel.css';
import { useSessionPanel } from '@/modules/session-panel/context/sessionPanelContext';
import { SessionPanel } from '@/modules/session-panel/SessionPanel';

/** The least the talk keeps beside an open panel, and the least the panel is, in px. A pane narrower than both has the panel in the talk's place. */
const TALK_LEAST = 380;
const PANEL_LEAST = 320;
/** Where the reader's chosen width is kept on this device, in px. */
const WIDTH_KEY = 'session-panel.width';
/** How far an arrow key moves the edge, in px. */
const KEY_STEP = 32;

/** The width kept on this device, or null when none is (or the store refuses). */
function keptWidth(): number | null {
  try {
    const kept = Number(window.localStorage.getItem(WIDTH_KEY));
    return Number.isFinite(kept) && kept > 0 ? kept : null;
  } catch {
    // A store that refuses keeps nothing: the panel takes its half.
    return null;
  }
}

/**
 * THE CHAT AND ITS PANEL, SIDE BY SIDE. The chat is `children`, mounted in the same place at every width and in every form of the
 * panel, so nothing of it (a half-typed line, where the talk is scrolled to) is lost when a panel comes or goes.
 *
 * - No panel, or the panel put away: the chat has the whole pane.
 * - The panel open, with room for both (`beside`: the pane holds the talk's least and the panel's): the panel is a pane at the
 *   chat's end, and the chat goes on beside it, its line still under the reader's hands. THE EDGE BETWEEN THEM IS DRAGGED to give
 *   either more room (a separator: the arrows move it, Home and End take it to its ends); the width is kept on this device.
 * - The panel open in a pane too narrow for both (`over`: a phone, a narrow window): the panel stands in the chat's place, the chat
 *   hidden meanwhile, never unmounted.
 *
 * It tells the provider how the panel stands (`setFit`), since a version that lands opens the panel by itself only beside the talk.
 * With no provider over it (the chat floating) it is the chat alone.
 *
 * Used by project-workspace's `WorkspaceMain`, round the chat's pane.
 */
export function SessionPanelLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const panel = useSessionPanel();
  const [layout, setLayout] = useState<HTMLDivElement | null>(null);
  // The pane's own width, measured: it says whether both fit, and bounds the panel's width.
  const [room, setRoom] = useState(0);
  // The width the reader dragged the panel to, in px; null until they do, and the panel takes half the pane.
  const [chosen, setChosen] = useState<number | null>(keptWidth);
  // Whether the edge is in the hand: the page then selects nothing and the panel's own frames take no pointer.
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ startX: number; startWidth: number } | null>(null);

  useEffect(() => {
    if (!layout) return undefined;
    const observer = new ResizeObserver(([entry]) => setRoom(entry.contentRect.width));
    observer.observe(layout);
    return () => observer.disconnect();
  }, [layout]);

  const fit = room >= TALK_LEAST + PANEL_LEAST ? 'beside' : 'over';
  const setFit = panel?.setFit;
  useEffect(() => {
    setFit?.(fit);
  }, [fit, setFit]);

  const most = Math.max(PANEL_LEAST, room - TALK_LEAST);
  const width = Math.round(Math.min(most, Math.max(PANEL_LEAST, chosen ?? room / 2)));
  const choose = useCallback((next: number) => {
    const held = Math.round(Math.min(most, Math.max(PANEL_LEAST, next)));
    setChosen(held);
    try {
      window.localStorage.setItem(WIDTH_KEY, String(held));
    } catch {
      // Not kept: the width holds for this visit.
    }
  }, [most]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startX: event.clientX, startWidth: width };
    setDragging(true);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current === null) return;
    // The panel is at the end: a pull toward the start widens it.
    choose(drag.current.startWidth + (drag.current.startX - event.clientX));
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(false);
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const next = event.key === 'ArrowLeft' ? width + KEY_STEP
      : event.key === 'ArrowRight' ? width - KEY_STEP
        : event.key === 'Home' ? most
          : event.key === 'End' ? PANEL_LEAST
            : null;
    if (next === null) return;
    event.preventDefault();
    choose(next);
  };

  const open = panel !== null && panel.form !== 'none' && panel.view === 'panel';
  return (
    <div
      ref={setLayout}
      className="session-panel-layout"
      data-panel={panel?.form ?? 'none'}
      data-view={panel?.view ?? 'talk'}
      data-panel-fit={fit}
      data-panel-dragging={dragging ? '' : undefined}
      style={{ '--session-panel-width': `${width}px` } as CSSProperties}
    >
      <div className="session-panel-chat">{children}</div>
      {open && fit === 'beside' && (
        <div
          data-session-panel-edge=""
          role="separator"
          aria-orientation="vertical"
          aria-label={t('sessionPanel.edge', { defaultValue: 'Resize the panel' })}
          aria-valuemin={PANEL_LEAST}
          aria-valuemax={most}
          aria-valuenow={width}
          tabIndex={0}
          className="session-panel-edge"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={onKeyDown}
        />
      )}
      <SessionPanel />
    </div>
  );
}
