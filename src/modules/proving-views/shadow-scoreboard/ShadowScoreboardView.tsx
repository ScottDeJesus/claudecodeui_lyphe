import { useMemo, useState } from 'react';

import { useScoreboardJob, useShadowScoreboard } from '@/modules/proving-views/hooks/useShadowScoreboard';
import { ScoreboardScreen } from '@/modules/proving-views/shadow-scoreboard/ScoreboardScreen';
import type { ScoreboardWhose, ScoreboardWindow } from '@/modules/proving-views/shadow-scoreboard/scoreboardShapes';
import { jobIdOf, jobShapeOf, scoreboardShapeOf } from '@/modules/proving-views/utils/scoreboardModel';

/**
 * THE SHADOW SCOREBOARD VIEW's data hub: the scoreboard's read (first show and Refresh only), the two switches and the folds,
 * which redraw from the payload held and read nothing, and one job's read, line by line. Every figure is worded by
 * `utils/scoreboardModel.ts`; `ScoreboardScreen` places it.
 *
 * Used by the proving-views module's `ProvingViews`, as its `shadow-scoreboard` row.
 */
export function ShadowScoreboardView() {
  const scoreboard = useShadowScoreboard();
  // The Time window switch: `all` at first.
  const [timeWindow, setTimeWindow] = useState<ScoreboardWindow>('all');
  // The Whose estimates switch: `overall` at first.
  const [whose, setWhose] = useState<ScoreboardWhose>('overall');
  // Every work type shown, not only those the machine really estimates; folded back by either switch.
  const [showAllWorkTypes, setShowAllWorkTypes] = useState(false);
  // The fold of what the work-type columns mean; closed at first.
  const [meaningsOpen, setMeaningsOpen] = useState(false);
  // The fold of the confidence calibration; closed at first.
  const [calibrationOpen, setCalibrationOpen] = useState(false);
  // The job-ID field's text as typed.
  const [jobIdText, setJobIdText] = useState('');
  // Show was pressed on a text that is no uuid, so nothing was sent; cleared by the next keystroke.
  const [jobIdRefused, setJobIdRefused] = useState(false);
  // The job asked for (a recent job pressed, or a typed uuid shown); null until one is.
  const [openJobId, setOpenJobId] = useState<string | null>(null);
  const jobRead = useScoreboardJob(openJobId);

  const { payload } = scoreboard;
  const board = useMemo(() => (payload === null ? null : scoreboardShapeOf(payload, timeWindow, whose, showAllWorkTypes)), [payload, timeWindow, whose, showAllWorkTypes]);
  const job = useMemo(
    () => (openJobId === null ? null : jobShapeOf({ value: jobRead.value, trouble: jobRead.trouble }, payload?.family_order ?? [])),
    [openJobId, jobRead.value, jobRead.trouble, payload],
  );

  function openJob(jobId: string) {
    // The same job asked for again is read again; a new one is read by its key changing.
    if (jobId === openJobId) jobRead.retry();
    setOpenJobId(jobId);
  }

  return (
    <ScoreboardScreen
      board={board}
      trouble={scoreboard.trouble}
      refreshing={scoreboard.refreshing}
      readAt={scoreboard.readAt}
      timeWindow={timeWindow}
      whose={whose}
      showAllWorkTypes={showAllWorkTypes}
      meaningsOpen={meaningsOpen}
      calibrationOpen={calibrationOpen}
      jobIdText={jobIdText}
      jobIdRefused={jobIdRefused}
      openJobId={openJobId}
      job={job}
      onRefresh={scoreboard.refresh}
      onTimeWindow={(next) => {
        setTimeWindow(next);
        setShowAllWorkTypes(false);
      }}
      onWhose={(next) => {
        setWhose(next);
        setShowAllWorkTypes(false);
      }}
      onShowAllWorkTypes={setShowAllWorkTypes}
      onMeaningsOpen={setMeaningsOpen}
      onCalibrationOpen={setCalibrationOpen}
      onJobIdText={(text) => {
        setJobIdText(text);
        setJobIdRefused(false);
      }}
      onShowJob={() => {
        const jobId = jobIdOf(jobIdText);
        if (jobId === null) {
          setJobIdRefused(true);
          return;
        }
        setJobIdText(jobId);
        openJob(jobId);
      }}
      onOpenJob={(jobId) => {
        setJobIdText(jobId);
        setJobIdRefused(false);
        openJob(jobId);
      }}
      onRetryJob={jobRead.retry}
    />
  );
}
