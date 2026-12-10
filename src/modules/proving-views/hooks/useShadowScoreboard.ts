import { useMemo, useState } from 'react';

import { api } from '@/shared/api';
import { useLaneRead } from '@/shared/hooks/useLaneRead';
import type { Scoreboard, ScoreboardJob } from '@/shared/shadow-scoreboard-types';
import type { AffectedAreasTrouble } from '@/shared/types';

/** The one key the scoreboard is read under: it has no parameter, so only Refresh reads it again. */
const SCOREBOARD_KEY = 'shadow-scoreboard';

/** Module-level so the lane sees the same function on every render and reads once, not once a render. */
const fetchScoreboard = () => api.provingViews.shadowScoreboard.scoreboard();
const fetchJob = (jobId: string) => api.provingViews.shadowScoreboard.job(jobId);

/** What the scoreboard's read holds. */
type ScoreboardRead = {
  /** The newest good answer; null until the first lands. A failed Refresh keeps it, with `trouble` beside it. */
  payload: Scoreboard | null;
  trouble: AffectedAreasTrouble | null;
  /** A Refresh is out over a standing answer. */
  refreshing: boolean;
  /** The clock time the standing answer arrived ("14:32"); null with none. */
  readAt: string | null;
  /** Reads again (Refresh and Try again alike); a press while a read is out starts nothing, as a read takes about half a minute. */
  refresh: () => void;
};

/**
 * The shadow scoreboard, read through `useLaneRead` when the view first mounts (its first show) and on `refresh`, never
 * on a timer: the engine answers in 20 to 30 s and its max-age is not honoured, so every Refresh is a real read.
 *
 * Used by the proving-views module's `ShadowScoreboardView`.
 */
export function useShadowScoreboard(): ScoreboardRead {
  const lane = useLaneRead<Scoreboard>(SCOREBOARD_KEY, fetchScoreboard);
  // The answer that stood when Refresh was last pressed: while the lane still holds that very answer and no trouble, the
  // Refresh is out. Not derivable from the lane, which says nothing about a read in flight.
  const [refreshedFrom, setRefreshedFrom] = useState<Scoreboard | null>(null);
  const refreshing = refreshedFrom !== null && lane.value === refreshedFrom && lane.trouble === null;
  const firstReadOut = lane.value === null && lane.trouble === null;
  // A new answer is a new object, so the time is taken once per answer, when it is first drawn.
  const readAt = useMemo(() => (lane.value === null ? null : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })), [lane.value]);

  return {
    payload: lane.value,
    trouble: lane.trouble,
    refreshing,
    readAt,
    refresh: () => {
      if (firstReadOut || refreshing) return;
      setRefreshedFrom(lane.value);
      lane.retry();
    },
  };
}

/**
 * One job's frozen shadow, read when `jobId` is set or changes and on `retry`; a null id reads nothing. A newer job
 * drops the older read's answer.
 *
 * Used by the proving-views module's `ShadowScoreboardView`.
 */
export function useScoreboardJob(jobId: string | null): { value: ScoreboardJob | null; trouble: AffectedAreasTrouble | null; retry: () => void } {
  const lane = useLaneRead<ScoreboardJob>(jobId, fetchJob);
  return { value: lane.value, trouble: lane.trouble, retry: lane.retry };
}
