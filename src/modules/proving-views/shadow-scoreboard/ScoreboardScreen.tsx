import { useTranslation } from 'react-i18next';

import { ProvingTrouble } from '@/modules/proving-views/ProvingTrouble';
import { RefreshButton } from '@/modules/proving-views/RefreshButton';
import { ScoreboardChecklist, ScoreboardDemoSheet, ScoreboardEither } from '@/modules/proving-views/shadow-scoreboard/ScoreboardCohorts';
import { ScoreboardCorpus, ScoreboardFootnotes } from '@/modules/proving-views/shadow-scoreboard/ScoreboardCorpus';
import { ScoreboardBehind, ScoreboardHeadline, ScoreboardMeasured } from '@/modules/proving-views/shadow-scoreboard/ScoreboardHeadline';
import { ScoreboardJobLines, ScoreboardJobPicker } from '@/modules/proving-views/shadow-scoreboard/ScoreboardJob';
import { ScoreboardLayers } from '@/modules/proving-views/shadow-scoreboard/ScoreboardLayers';
import { ScoreboardFinalBill, ScoreboardMeasurements } from '@/modules/proving-views/shadow-scoreboard/ScoreboardSideViews';
import { ScoreboardCalibration, ScoreboardWorkTypes } from '@/modules/proving-views/shadow-scoreboard/ScoreboardWorkTypes';
import type { JobShape, ScoreboardShape, ScoreboardWhose, ScoreboardWindow } from '@/modules/proving-views/shadow-scoreboard/scoreboardShapes';
import type { AffectedAreasTrouble } from '@/shared/types';
import { SegmentedControl, Spinner } from '@/shared/ui';

/** The two switches' choices, in the order drawn. */
const WINDOWS: ScoreboardWindow[] = ['all', '180d', '30d'];
const WHOSE: ScoreboardWhose[] = ['overall', 'authored', 'corp'];

export type ScoreboardScreenProps = {
  /** The scoreboard as the screens draw it; null until the first read answers, and after a first read that failed. */
  board: ScoreboardShape | null;
  /** Why the last read brought no answer; null when it did, or while the first is out. */
  trouble: AffectedAreasTrouble | null;
  /** A read is out while a board is held: the figures stay and a line says they are from the last read. */
  refreshing: boolean;
  /** The clock time of the answer held ("14:32"); null with none. */
  readAt: string | null;
  timeWindow: ScoreboardWindow;
  whose: ScoreboardWhose;
  showAllWorkTypes: boolean;
  meaningsOpen: boolean;
  calibrationOpen: boolean;
  jobIdText: string;
  jobIdRefused: boolean;
  openJobId: string | null;
  /** The job asked for, in the state its read is in; null until one is asked for, and its section is not drawn. */
  job: JobShape | null;
  onRefresh: () => void;
  onTimeWindow: (timeWindow: ScoreboardWindow) => void;
  onWhose: (whose: ScoreboardWhose) => void;
  onShowAllWorkTypes: (showAll: boolean) => void;
  onMeaningsOpen: (open: boolean) => void;
  onCalibrationOpen: (open: boolean) => void;
  onJobIdText: (text: string) => void;
  onShowJob: () => void;
  onOpenJob: (jobId: string) => void;
  onRetryJob: () => void;
};

/**
 * THE SHADOW SCOREBOARD'S SCREEN: how close the machine's silent estimate gets to the one the estimator submitted.
 *
 * Read top to bottom, in the standalone page's order: the title, one sentence saying what this is, and the face's Refresh with
 * the time of the read held; the two switches (Time window, Whose estimates), which redraw from what is held and read nothing; then
 * the score at the top with its goal bar, beside how the numbers were measured; what is behind the number; the side views,
 * each framed and captioned as not the score (waiting for the measurements, first write against final bill, the demo-sheet
 * jobs, the tagged-checklist jobs, either kind of evidence); where the machine's lines come from; by work type; the
 * confidence calibration, folded; the corpus beside the job picker; the picked job line by line across the full width; the
 * footnotes.
 *
 * States: the first read out, which takes about half a minute and says so, with nothing else drawn under the title; a read
 * that brought no answer (the face's warn banner with Try again, never an empty board); a read out again over a board already
 * held (the figures stay, under a line saying they are from the last read). A section the engine sent no block for is left out.
 *
 * The gutter is the view's own, as the face asks of each view.
 *
 * Used by the proving-views module's `ShadowScoreboardView`, which holds the reads, the switches and the presses.
 */
export function ScoreboardScreen({
  board, trouble, refreshing, readAt, timeWindow, whose, showAllWorkTypes, meaningsOpen, calibrationOpen, jobIdText, jobIdRefused, openJobId, job,
  onRefresh, onTimeWindow, onWhose, onShowAllWorkTypes, onMeaningsOpen, onCalibrationOpen, onJobIdText, onShowJob, onOpenJob, onRetryJob,
}: ScoreboardScreenProps) {
  const { t } = useTranslation();
  const windowLabel = t('cerberus.provingViews.shadowScoreboard.switches.windows.' + timeWindow);
  const whoseLabel = t('cerberus.provingViews.shadowScoreboard.switches.whoseOptions.' + whose);
  const reading = board === null && trouble === null;

  return (
    <div className="@container flex min-w-0 max-w-320 flex-col gap-8 px-[clamp(16px,4cqi,32px)] pb-7 pt-5" data-scoreboard="screen">
      <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
        <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1">
          <h2 className="text-[20px] leading-tight font-bold tracking-[-0.01em] text-foreground">{t('cerberus.provingViews.shadowScoreboard.title')}</h2>
          <p className="max-w-190 text-[13.5px] leading-relaxed text-muted-foreground">{t('cerberus.provingViews.shadowScoreboard.lede')}</p>
        </div>
        <div className="ml-auto flex flex-none items-center gap-3">
          {readAt !== null && <span className="text-xs text-muted-foreground tabular-nums">{t('cerberus.provingViews.shadowScoreboard.readAt', { time: readAt })}</span>}
          <RefreshButton onRefresh={onRefresh} />
        </div>
      </header>

      {trouble !== null && <ProvingTrouble trouble={trouble} subject="scoreboard" onRetry={onRefresh} />}

      {reading && (
        <div className="flex flex-col items-center gap-3 py-16 text-center" aria-busy="true" data-scoreboard="reading">
          <Spinner label={t('cerberus.provingViews.shadowScoreboard.reading')} />
          <p className="max-w-sm text-[13px] leading-relaxed text-muted-foreground">{t('cerberus.provingViews.shadowScoreboard.readingAbout')}</p>
        </div>
      )}

      {board !== null && (
        <>
          <div className="flex min-w-0 flex-wrap gap-x-8 gap-y-4" data-scoreboard="switches">
            <div className="flex max-w-full min-w-0 flex-col gap-1.5">
              <p className="text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase">{t('cerberus.provingViews.shadowScoreboard.switches.window')}</p>
              <SegmentedControl
                options={WINDOWS.map((value) => ({ value, label: t('cerberus.provingViews.shadowScoreboard.switches.windows.' + value) }))}
                value={timeWindow}
                onChange={onTimeWindow}
                label={t('cerberus.provingViews.shadowScoreboard.switches.window')}
              />
            </div>
            <div className="flex max-w-full min-w-0 flex-col gap-1.5">
              <p className="text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase">{t('cerberus.provingViews.shadowScoreboard.switches.whose')}</p>
              <SegmentedControl
                options={WHOSE.map((value) => ({ value, label: t('cerberus.provingViews.shadowScoreboard.switches.whoseOptions.' + value) }))}
                value={whose}
                onChange={onWhose}
                label={t('cerberus.provingViews.shadowScoreboard.switches.whose')}
              />
            </div>
          </div>

          {refreshing && (
            <p role="status" className="text-[13px] leading-relaxed text-muted-foreground" data-scoreboard="refreshing">{t('cerberus.provingViews.shadowScoreboard.refreshing')}</p>
          )}

          <div className="grid min-w-0 gap-x-10 gap-y-8 @min-[56rem]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <ScoreboardHeadline headline={board.headline} whoseLabel={whoseLabel} windowLabel={windowLabel} />
            <ScoreboardMeasured fidelity={board.fidelity} />
          </div>

          <ScoreboardBehind behind={board.behind} />

          <div className="grid min-w-0 gap-4 @min-[68rem]:grid-cols-2 @min-[68rem]:items-start" data-scoreboard="side-views">
            {board.measurements !== null && <ScoreboardMeasurements measurements={board.measurements} />}
            {board.finalBill !== null && <ScoreboardFinalBill finalBill={board.finalBill} />}
            {board.demoSheet !== null && <ScoreboardDemoSheet demoSheet={board.demoSheet} />}
            {board.checklist !== null && <ScoreboardChecklist checklist={board.checklist} />}
            {board.either !== null && <ScoreboardEither either={board.either} />}
          </div>

          {board.layers !== null && <ScoreboardLayers layers={board.layers} />}

          <ScoreboardWorkTypes
            workTypes={board.workTypes}
            whoseLabel={whoseLabel}
            windowLabel={windowLabel}
            showAll={showAllWorkTypes}
            meaningsOpen={meaningsOpen}
            onShowAll={onShowAllWorkTypes}
            onMeaningsOpen={onMeaningsOpen}
          />

          <ScoreboardCalibration calibration={board.calibration} whoseLabel={whoseLabel} windowLabel={windowLabel} open={calibrationOpen} onOpenChange={onCalibrationOpen} />

          <div className="grid min-w-0 gap-x-10 gap-y-8 @min-[56rem]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <ScoreboardCorpus corpus={board.corpus} />
            <ScoreboardJobPicker jobs={board.recentJobs} idText={jobIdText} idRefused={jobIdRefused} openJobId={openJobId} onIdText={onJobIdText} onShow={onShowJob} onOpenJob={onOpenJob} />
          </div>

          {job !== null && <ScoreboardJobLines job={job} onRetry={onRetryJob} />}

          <ScoreboardFootnotes footnotes={board.footnotes} />
        </>
      )}
    </div>
  );
}
