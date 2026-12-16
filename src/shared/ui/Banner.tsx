import type { ReactNode } from 'react';

import type { Tone } from '@/shared/types';

type BannerProps = {
  tone: Tone;
  children: ReactNode;
  /** Buttons or links that answer the banner: beside the message when they fit the row's last quarter, under it when they are wider. */
  action?: ReactNode;
  onClose?: () => void;
};

/** The action's slot: its presses move as one group, and under a finger each is drawn at least 44 px both ways. */
const ACTION_SLOT =
  'flex max-w-full flex-none flex-wrap items-start gap-x-2.5 gap-y-2 self-stretch empty:hidden finger:[&_:is(button,.vv-button)]:min-h-11 finger:[&_:is(button,.vv-button)]:min-w-11';

/**
 * A full-width line the app uses to say something about the surface it sits on.
 *
 * Used by the chat module (Phase 6) for the tool-permission prompt, by the accounts module
 * for a write the door refused, by the cerberus module for "Cerberus can't be reached" with its Try again, for
 * the Enroll dialog's refused ask and expired token, and for a machine's refused project move, and by the companion
 * module for her settings, or her memory, that Settings could not read, and for a look of hers whose making failed —
 * every caller needs a toned strip carrying a sentence and at most one or two buttons, and none
 * should spell a second one.
 *
 * The words and the action share one wrapping row between the mark and the close: the words keep three quarters of it,
 * so an action that fits the last quarter sits beside them and a wider one drops under them, at the sentence's own
 * left edge. The strip's width decides, not the window's, so a side panel wraps as a phone does. Under a finger the
 * action's presses are drawn 44 px tall. A caller hands the action over; one that groups its own presses lets the
 * group wrap, so a pair too wide for the strip stacks instead of running past its edge.
 *
 * The tone arrives as `data-tone`, so the fill, the ink and the mark all come from the one
 * `[data-tone]` block in tokens.css. The mark is not decoration: it is what makes the tone
 * readable when the colour is not (doctrine §6).
 */
export function Banner({ tone, children, action, onClose }: BannerProps) {
  return (
    <div className="vv-banner flex items-start" data-tone={tone}>
      <span className="vv-banner__mark flex-none" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-wrap items-start gap-x-2.5 gap-y-2">
        <div className="min-w-0 grow basis-3/4">{children}</div>
        {action ? <div className={ACTION_SLOT}>{action}</div> : null}
      </div>
      {onClose && (
        <button type="button" className="vv-banner__close flex-none" onClick={onClose} aria-label="Close">
          ✕
        </button>
      )}
    </div>
  );
}
