import { type FocusEvent, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { useHostWindow } from '@/shared/context/HostWindowContext';
import { placeBubble, type PlacedStyles, type TooltipSide } from '@/shared/ui/tooltipPlacement';
import { cn, isNodeLike, resizeObserverIn } from '@/shared/utils';

type TooltipPosition = TooltipSide;

type TooltipProps = {
  children: ReactNode;
  content?: ReactNode;
  position?: TooltipPosition;
  className?: string;
  delay?: number;
  /**
   * Also show for the keyboard: a focus inside the wrapper that matches `:focus-visible` shows the tooltip at once,
   * blur hides it, and Escape dismisses it. Off by default, because most callers wrap inputs and controls whose focus
   * is a reader getting to work, not asking a name.
   */
  showOnFocus?: boolean;
};

/**
 * Where the arrow sits, and which of its four borders is inked.
 *
 * The side classes place it; the `vv-tooltip__arrow--*` marker is what colours it, out of the
 * same `--ink` the bubble is filled with — so the arrow can no longer drift to a different
 * dark than the chip it points out of, which is what two independent grey literals allowed.
 */
function getArrowClasses(position: TooltipPosition): string {
  switch (position) {
    case 'bottom':
      return 'bottom-full left-1/2 transform -translate-x-1/2 vv-tooltip__arrow--bottom';
    case 'left':
      return 'left-full top-1/2 transform -translate-y-1/2 vv-tooltip__arrow--left';
    case 'right':
      return 'right-full top-1/2 transform -translate-y-1/2 vv-tooltip__arrow--right';
    case 'top':
    default:
      return 'top-full left-1/2 transform -translate-x-1/2 vv-tooltip__arrow--top';
  }
}

/**
 * The name or the note of a control, for a pointer that hovers. Used by the accounts, app-switcher, chat-host, companion,
 * deepseek-spend, dispatcher, heal, jev, kanban, project-workspace, sidebar, station and task-master modules and by the shared
 * PromptInput primitive.
 *
 * A MOUSE OR A PEN opens it after `delay`, read off pointer events. A FINGER opens it by a long press alone: a tap also fires
 * the browser's compatibility `mouseenter` after its `touchend`, which, read as a hover, opens the bubble 350 ms after every tap
 * and leaves it standing until the next one (measured on a touch page whose mouse never moved), over words a touch screen
 * already draws in its place (the station's touch law, INV-10275).
 *
 * WHERE IT STANDS is beside the control it wraps and inside the window it is in (tooltipPlacement.ts): on the side asked for
 * when it fits there, else on the roomier one, wrapped when neither holds it on one line, and slid back inside along its
 * press, its arrow kept on the press.
 *
 * `showOnFocus` is the project-workspace views rail's: its buttons are glyphs, so a reader who tabs along it needs the
 * name a pointer reader hovers for.
 */
export function Tooltip({
  children,
  content,
  position = 'top',
  className = '',
  delay = 350,
  showOnFocus = false,
}: TooltipProps) {
  const hostWindow = useHostWindow();
  const [isVisible, setIsVisible] = useState(false);
  // Store the pending show-delay timer without forcing re-renders while hovering. It keeps the window
  // that armed it beside its id: timer ids are per window, so clearing one on a window the chat has
  // since moved to would cancel a stranger's timer, or nothing.
  const timeoutRef = useRef<{ id: number; armedOn: Window } | null>(null);
  const longPressTriggeredRef = useRef(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const [placed, setPlaced] = useState<PlacedStyles | null>(null);

  // Read off the drawn bubble each time: its size decides the side, the wrap and the slide that keep it in the window.
  const updateTooltipPosition = useCallback(() => {
    const container = containerRef.current;
    const box = tooltipRef.current;
    const bubble = bubbleRef.current;
    if (!container || !box || !bubble) return;

    setPlaced(placeBubble(position, container, box, bubble, hostWindow));
  }, [position, hostWindow]);

  const clearTooltipTimer = () => {
    if (timeoutRef.current !== null) {
      timeoutRef.current.armedOn.clearTimeout(timeoutRef.current.id);
      timeoutRef.current = null;
    }
  };

  // The delay paces when the reader sees the tooltip, so it runs on the window the reader is in:
  // a hidden opener throttles its timers to about one a minute.
  const armShowTimer = (onFire: () => void) => {
    timeoutRef.current = { id: hostWindow.setTimeout(onFire, delay), armedOn: hostWindow };
  };

  // A finger's enter and leave are its press, which the touch handlers below read as a long press or none.
  const handlePointerEnter = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') return;
    clearTooltipTimer();
    armShowTimer(() => {
      setIsVisible(true);
    });
  };

  const handlePointerLeave = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') return;
    clearTooltipTimer();
    setIsVisible(false);
  };

  const handleTouchStart = () => {
    clearTooltipTimer();
    longPressTriggeredRef.current = false;
    armShowTimer(() => {
      longPressTriggeredRef.current = true;
      setIsVisible(true);
    });
  };

  const handleTouchEnd = () => {
    clearTooltipTimer();
    if (longPressTriggeredRef.current) {
      return;
    }
    setIsVisible(false);
  };

  // `:focus-visible` and nothing broader: a pointer press focuses the control too, and its hover has already given
  // the name. At once, with no delay — a keyboard reader asked for this control by arriving on it.
  const handleFocus = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.target.matches(':focus-visible')) return;
    clearTooltipTimer();
    setIsVisible(true);
  };

  const handleBlur = () => {
    clearTooltipTimer();
    setIsVisible(false);
  };

  // Content that a focus brought up can be put away without moving the focus (WCAG 1.4.13). Not stopped: an Escape
  // that also closes a drawer or a dialog still reaches it.
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') setIsVisible(false);
  };

  useEffect(() => {
    // Avoid delayed updates after unmount.
    return () => {
      clearTooltipTimer();
    };
  }, []);

  useEffect(() => {
    if (!isVisible) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      // `nodeType`, not `instanceof Node`: a target in the floating window is that window's node.
      if (isNodeLike(target) && containerRef.current?.contains(target)) {
        return;
      }
      setIsVisible(false);
      longPressTriggeredRef.current = false;
    };

    const hostDocument = hostWindow.document;
    hostDocument.addEventListener('pointerdown', handlePointerDown, true);
    return () => hostDocument.removeEventListener('pointerdown', handlePointerDown, true);
  }, [isVisible, hostWindow]);

  // Placed in the commit that draws it, before the browser paints, so it is never seen anywhere but where it stands;
  // one that shows again is measured afresh here before its last place can be drawn.
  useLayoutEffect(() => {
    if (!isVisible) {
      return;
    }

    updateTooltipPosition();
    const handleViewportChange = () => updateTooltipPosition();
    // Its words can change while it is open (a place's count, the head's state): the chip's size changing is the event
    // that places it again. The placing reads the chip at its own width each time, so a second answer changes nothing.
    const sizeWatch = resizeObserverIn(hostWindow, () => updateTooltipPosition());
    if (bubbleRef.current) sizeWatch?.observe(bubbleRef.current);

    hostWindow.addEventListener('resize', handleViewportChange);
    hostWindow.addEventListener('scroll', handleViewportChange, true);

    return () => {
      sizeWatch?.disconnect();
      hostWindow.removeEventListener('resize', handleViewportChange);
      hostWindow.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [isVisible, updateTooltipPosition, hostWindow]);

  if (!content) {
    return <>{children}</>;
  }

  return (
    <div
      ref={containerRef}
      className="relative inline-block"
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onFocus={showOnFocus ? handleFocus : undefined}
      onBlur={showOnFocus ? handleBlur : undefined}
      onKeyDown={showOnFocus ? handleKeyDown : undefined}
    >
      {children}
      {isVisible && createPortal(
        // Three boxes, because one cannot do the jobs together: the outer one is placed with a `transform`, and
        // `vv-pop` animates `transform` — on a single element the keyframe wins for its quarter second and the
        // tooltip flies in from the viewport's top-left. The outer box positions, the middle one pops and holds the
        // arrow, the chip paints its words (doctrine §4).
        <div
          ref={tooltipRef}
          style={placed?.box ?? { position: 'fixed', top: '-9999px', left: '-9999px', opacity: 0 }}
          className="pointer-events-none"
        >
          <div className="vv-tooltip-pop relative">
            <div ref={bubbleRef} style={placed?.bubble} className={cn('vv-tooltip whitespace-nowrap', className)}>
              {content}
              {/* Held by the popping box, which is the chip's own size, not by the chip: an arrow past the chip's edge
                  is then no overflow of its words. */}
              <div style={placed?.arrow} className={cn('vv-tooltip__arrow absolute h-0 w-0', getArrowClasses(placed?.side ?? position))} />
            </div>
          </div>
        </div>,
        hostWindow.document.body
      )}
    </div>
  );
}
