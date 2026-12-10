import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { ScoreboardFold } from '@/modules/proving-views/shadow-scoreboard/ScoreboardParts';
import { count } from '@/modules/proving-views/shadow-scoreboard/scoreboardShapes';
import type { CalibrationShape, WorkTypeRow, WorkTypesShape } from '@/modules/proving-views/shadow-scoreboard/scoreboardShapes';
import type { DataTableColumn } from '@/shared/types';
import { Button, DataTable, EmptyState, Readout } from '@/shared/ui';

/** What the fold explains, in order: the six columns, then how a work type is served. Each one's name and meaning are words under `workTypes.columns` and `workTypes.meanings`. */
const COLUMNS = ['type', 'comparisons', 'picks', 'coverage', 'dollars', 'quantity', 'served'] as const;

type ScoreboardWorkTypesProps = {
  workTypes: WorkTypesShape;
  whoseLabel: string;
  windowLabel: string;
  /** Every work type is shown, not only those the machine really estimates. */
  showAll: boolean;
  meaningsOpen: boolean;
  onShowAll: (showAll: boolean) => void;
  onMeaningsOpen: (open: boolean) => void;
};

/**
 * BY WORK TYPE: how the machine did on each Xactimate category, for the class and window the two switches hold, which the
 * title names. The rows are those where the machine is really estimating, most comparisons first; "Show all work types
 * (N more)" brings the rest, drawn in the quiet ink, and "Show fewer" takes them back.
 *
 * How a work type is served (the learned model, the baseline, not estimated yet, or a dash for work the machine never wrote)
 * stands under its name, in the first column, so it stays beside the name while the numbers scroll. What each column means is
 * one press away under the table (the standalone page had it on hover, which a finger has not).
 * The fifth column is "The estimator's dollars": the share of the estimator's estimate dollars carried by lines the machine
 * also found, never money collected.
 *
 * States: nothing scored in this view (the kit's empty line); no row the machine really estimates, with more behind the press.
 *
 * Used by the proving-views module's `ScoreboardScreen`.
 */
export function ScoreboardWorkTypes({ workTypes, whoseLabel, windowLabel, showAll, meaningsOpen, onShowAll, onMeaningsOpen }: ScoreboardWorkTypesProps) {
  const { t } = useTranslation();
  const headingId = useId();
  const title = t('cerberus.provingViews.shadowScoreboard.workTypes.title', { whose: whoseLabel, window: windowLabel.toLocaleLowerCase() });
  const columns: DataTableColumn<WorkTypeRow>[] = [
    {
      key: 'type',
      label: t('cerberus.provingViews.shadowScoreboard.workTypes.columns.type'),
      render: (row) => (
        <span className="flex min-w-34 flex-col whitespace-normal">
          <span className={row.signal ? 'font-semibold text-foreground' : 'text-muted-foreground'}>{row.name ?? row.code}</span>
          <span className="text-xs text-muted-foreground">
            {row.name === null ? t('cerberus.provingViews.shadowScoreboard.workTypes.code') : row.code}
            {' · '}
            {row.serve === null ? '—' : t('cerberus.provingViews.shadowScoreboard.workTypes.served.' + row.serve)}
          </span>
        </span>
      ),
    },
    { key: 'comparisons', label: t('cerberus.provingViews.shadowScoreboard.workTypes.columns.comparisons'), align: 'end', render: (row) => count(row.comparisons) },
    { key: 'picks', label: t('cerberus.provingViews.shadowScoreboard.workTypes.columns.picks'), align: 'end', render: (row) => row.picks },
    { key: 'coverage', label: t('cerberus.provingViews.shadowScoreboard.workTypes.columns.coverage'), align: 'end', render: (row) => row.coverage },
    { key: 'dollars', label: t('cerberus.provingViews.shadowScoreboard.workTypes.columns.dollars'), align: 'end', render: (row) => row.dollars },
    { key: 'quantity', label: t('cerberus.provingViews.shadowScoreboard.workTypes.columns.quantity'), align: 'end', render: (row) => row.quantity },
  ];
  const nothing = workTypes.rows.length === 0 && workTypes.more === 0;

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3" data-scoreboard="work-types">
      <h3 id={headingId} className="text-[15px] leading-snug font-semibold text-foreground">{title}</h3>
      {nothing && <EmptyState size="sm" title={t('cerberus.provingViews.shadowScoreboard.workTypes.empty')} />}
      {workTypes.rows.length > 0 && (
        <>
          <DataTable rows={workTypes.rows} columns={columns} rowKey={(row) => row.code} label={title} />
          <p className="text-xs text-muted-foreground @min-[1128px]:hidden" data-scoreboard="sideways">{t('cerberus.provingViews.shadowScoreboard.sideways')}</p>
        </>
      )}
      {!nothing && !showAll && <p className="text-[13px] leading-relaxed text-muted-foreground">{t('cerberus.provingViews.shadowScoreboard.workTypes.showing')}</p>}
      {(workTypes.more > 0 || showAll) && (
        <Button variant="outline" size="sm" className="self-start @max-[40rem]:h-11 finger:h-11" aria-expanded={showAll} onClick={() => onShowAll(!showAll)}>
          {showAll ? t('cerberus.provingViews.shadowScoreboard.workTypes.showFewer') : t('cerberus.provingViews.shadowScoreboard.workTypes.showAll', { n: workTypes.more })}
        </Button>
      )}
      {!nothing && (
        <ScoreboardFold label={t('cerberus.provingViews.shadowScoreboard.workTypes.meaningsFold')} open={meaningsOpen} onOpenChange={onMeaningsOpen}>
          <dl className="m-0 grid gap-x-6 gap-y-2 text-[13px] leading-relaxed @min-[34rem]:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
            {COLUMNS.map((column) => (
              <div key={column} className="contents">
                <dt className="mt-2 font-medium text-foreground @min-[34rem]:mt-0">{t('cerberus.provingViews.shadowScoreboard.workTypes.columns.' + column)}</dt>
                <dd className="m-0 text-muted-foreground">{t('cerberus.provingViews.shadowScoreboard.workTypes.meanings.' + column)}</dd>
              </div>
            ))}
          </dl>
        </ScoreboardFold>
      )}
    </section>
  );
}

type ScoreboardCalibrationProps = {
  calibration: CalibrationShape;
  whoseLabel: string;
  windowLabel: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * CONFIDENCE CALIBRATION, FOLDED: when the machine is sure about a line, how often the estimator had it too. It answers a
 * question about the model, not the owner's question, so it stands behind one line marked internal, under the work types; open,
 * it is the question, the figure for the class and window the switches hold, and two sentences saying it is a tuning number.
 *
 * States: no confident pick in this view (the unknown dash and its sentence).
 *
 * Used by the proving-views module's `ScoreboardScreen`.
 */
export function ScoreboardCalibration({ calibration, whoseLabel, windowLabel, open, onOpenChange }: ScoreboardCalibrationProps) {
  const { t } = useTranslation();
  return (
    <div className="flex min-w-0 flex-col" data-scoreboard="calibration">
      <ScoreboardFold label={t('cerberus.provingViews.shadowScoreboard.calibration.fold')} open={open} onOpenChange={onOpenChange}>
        <div className="flex min-w-0 flex-col gap-3">
          <p className="text-sm text-foreground">{t('cerberus.provingViews.shadowScoreboard.calibration.question', { percent: calibration.floorPercent })}</p>
          <Readout
            label={t('cerberus.provingViews.shadowScoreboard.headline.label', { whose: whoseLabel, window: windowLabel })}
            value={calibration.confident > 0 ? calibration.agreement : null}
            note={calibration.confident > 0
              ? t('cerberus.provingViews.shadowScoreboard.calibration.matched', { matched: count(calibration.matched), confident: count(calibration.confident) })
              : t('cerberus.provingViews.shadowScoreboard.calibration.none')}
            unknownLabel={t('cerberus.provingViews.shadowScoreboard.unknown')}
          />
          <div className="flex flex-col gap-2 text-[13px] leading-relaxed text-muted-foreground">
            <p>{t('cerberus.provingViews.shadowScoreboard.calibration.directional')}</p>
            <p>{t('cerberus.provingViews.shadowScoreboard.calibration.tuning')}</p>
          </div>
        </div>
      </ScoreboardFold>
    </div>
  );
}
