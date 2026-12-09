import { useState } from 'react';

import { api } from '@/shared/api';
import type { CodexQueue } from '@/shared/codex-review-types';
import { useLaneRead } from '@/shared/hooks/useLaneRead';
import type { AffectedAreasTrouble } from '@/shared/types';

/** The one key the queue is read under: the queue has no parameter, so the key never changes and only Refresh reads again. */
const QUEUE_KEY = 'codex-review-queue';

/** Module-level so the lane sees the same function on every render and reads once, not once a render. */
const fetchQueue = () => api.provingViews.codexReview.queue();

/** What the queue's read holds. */
type CodexQueueRead = {
  /** The newest good answer; null until the first one lands. A failed Refresh keeps it, with `trouble` beside it. */
  queue: CodexQueue | null;
  /** Why the newest read brought no answer, or null. */
  trouble: AffectedAreasTrouble | null;
  /** A Refresh is out over a standing answer. */
  refreshing: boolean;
  /** Reads the queue again (Refresh and Try again alike): clears the trouble and keeps the standing answer until the new one lands. */
  refresh: () => void;
};

/**
 * The codex review queue, read through `useLaneRead` when the view first mounts (its first show) and on `refresh`, never on a
 * timer and never after a press: the view keeps what a press did beside the answer it was made over.
 *
 * Used by the proving-views module's `CodexReviewView`.
 */
export function useCodexQueue(): CodexQueueRead {
  const lane = useLaneRead<CodexQueue>(QUEUE_KEY, fetchQueue);
  // The answer that stood when Refresh was last pressed: while the lane still holds that very answer and no trouble, the
  // Refresh is out. Not derivable from the lane, which says nothing about a read in flight.
  const [refreshedFrom, setRefreshedFrom] = useState<CodexQueue | null>(null);

  return {
    queue: lane.value,
    trouble: lane.trouble,
    refreshing: refreshedFrom !== null && lane.value === refreshedFrom && lane.trouble === null,
    refresh: () => {
      setRefreshedFrom(lane.value);
      lane.retry();
    },
  };
}
