import { useCallback, useEffect, useState } from 'react';

import type { GinaRead, GinaTrouble } from '@/modules/daybook-feedback/utils/ginaModel';
import { api } from '@/shared/api';
import { useHostWindow } from '@/shared/context/HostWindowContext';
import type { GinaNotesAnswer, GinaNotesState } from '@/shared/daybook-feedback-types';
import { useCoalescedCall } from '@/shared/hooks/useCoalescedCall';
import { useEventFeed, useFeedEvents } from '@/shared/hooks/useEventFeed';
import { useLaneRead } from '@/shared/hooks/useLaneRead';
import type { AffectedAreasTrouble } from '@/shared/types';

/** The loading line is held back this long, so a read that answers at once never flashes it. */
const LOADING_HELD_MS = 150;
/** Frames within this long of the first are one re-read: a note and its decision can land together. */
const FRAME_COALESCE_MS = 500;

/** The two named events the Daybook's feed tells: she sent a note, and one was decided. Neither carries more than the note's id. */
const FEED_EVENTS = ['note', 'decided'] as const;
type GinaFrame = { event: 'note' | 'decided' };

function parseGinaFrame(_data: string, eventName: string): GinaFrame | null {
  return eventName === 'note' || eventName === 'decided' ? { event: eventName } : null;
}

/** The lane's key is the state it reads; a read is made for the key it was started for. Module-level, as `useLaneRead` needs it. */
const fetchNotes = (state: string) => api.daybookFeedback.notes(state === 'all' ? 'all' : 'waiting');

type NotesReader = {
  read: GinaRead;
  /** The press of Refresh and of Try again: reads again, and dials a feed that was refused at once. */
  refresh: () => void;
  /** Reads again soon, folding a burst into one read: what an act's answer asks. */
  readAgain: () => void;
  /** When the newest read settled, epoch ms: every age on the face is counted from it (nothing ticks). */
  readAt: number;
};

/**
 * THE GINA FACE'S READ OF HER NOTES. Told, not asking: reads when the face is shown (the first time and every return),
 * when Waiting · All changes and on a press; while shown it holds ONE `EventSource` on the lane's feed and reads again when
 * it tells `note` or `decided`. A feed that drops is opened again by the browser, and every (re)open reads the list again
 * (frames sent while it was down are lost); one the lane refuses is dialled again by `useEventFeed`. Hidden, the feed is
 * closed and nothing is read, and no timer polls. The lane's 503 is the unreachable state: the key's own words, or the Daybook's.
 *
 * Used by this module's root, `GinaView`.
 */
export function useNotesRead(shown: boolean, state: GinaNotesState): NotesReader {
  // When the newest read settled, answered or failed. Essential and not derivable: nothing else the face holds moves with a read.
  const [readAt, setReadAt] = useState(() => Date.now());
  const fetchFor = useCallback(async (key: string) => {
    try {
      return await fetchNotes(key);
    } finally {
      setReadAt(Date.now());
    }
  }, []);
  const lane = useLaneRead<GinaNotesAnswer>(shown ? state : null, fetchFor);

  const feed = useEventFeed({ url: api.daybookFeedback.feedUrl, parse: parseGinaFrame, eventNames: FEED_EVENTS, active: shown, name: 'daybook feedback' });
  const readAgain = useCoalescedCall(lane.reload, FRAME_COALESCE_MS, shown);
  useFeedEvents(feed, (event) => {
    if (event.kind === 'open') lane.reload();
    else readAgain();
  });

  const loading = lane.value === null && lane.trouble === null;
  const held = useHeldAfter(loading, LOADING_HELD_MS);
  const read: GinaRead = lane.trouble !== null
    ? { phase: 'trouble', trouble: troubleOf(lane.trouble), detail: null }
    : lane.value !== null
      ? { phase: 'ready', notes: lane.value.notes, waiting: lane.value.waiting }
      : { phase: 'loading', held };

  return {
    read,
    readAt,
    readAgain,
    refresh: () => {
      feed.redial();
      if (lane.trouble !== null) lane.retry();
      else lane.reload();
    },
  };
}

/** The lane's 503 names the secret when the secret is what cannot be read; every other fault is the Daybook not answering. */
function troubleOf(trouble: AffectedAreasTrouble): GinaTrouble {
  return trouble === 'no_secret' ? 'secret' : 'daybook';
}

/** True once `pending` has stood for `delayMs`; false the moment it ends. One timeout armed by the start of a read, never a poll. */
function useHeldAfter(pending: boolean, delayMs: number): boolean {
  const hostWindow = useHostWindow();
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!pending) return undefined;
    const timer = hostWindow.setTimeout(() => setHeld(true), delayMs);
    return () => {
      hostWindow.clearTimeout(timer);
      setHeld(false);
    };
  }, [pending, delayMs, hostWindow]);
  return pending && held;
}
