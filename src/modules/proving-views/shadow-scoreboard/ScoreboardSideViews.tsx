import { useTranslation } from 'react-i18next';

import { CompareTable, SideView } from '@/modules/proving-views/shadow-scoreboard/ScoreboardParts';
import { count } from '@/modules/proving-views/shadow-scoreboard/scoreboardShapes';
import type { FinalBillShape, MeasurementsShape } from '@/modules/proving-views/shadow-scoreboard/scoreboardShapes';

/**
 * IF THE MACHINE WAITED FOR THE MEASUREMENTS: the three tests at the estimate date beside the same tests with a week more of
 * the crew's measurements admitted, each with how it moved; then what the dollars are typically off by each way, and how many
 * comparisons stand behind each column, since a view over part of the fleet must say so. The engine's caveat closes it.
 *
 * States: not scored this way yet (said out loud, with how far the run has got, never drawn as 0%).
 *
 * Used by the proving-views module's `ScoreboardScreen`, first of the side views under what is behind the number.
 */
export function ScoreboardMeasurements({ measurements }: { measurements: MeasurementsShape }) {
  const { t } = useTranslation();
  const title = t('cerberus.provingViews.shadowScoreboard.measurements.title');
  const scored = measurements.scored;
  if (scored === null) {
    return (
      <SideView caption={t('cerberus.provingViews.shadowScoreboard.side.caption')} title={title} note={measurements.note}>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          {measurements.run === null
            ? t('cerberus.provingViews.shadowScoreboard.measurements.notScored')
            : t('cerberus.provingViews.shadowScoreboard.measurements.notScoredCount', { run: count(measurements.run.done), pairs: count(measurements.run.of) })}
        </p>
      </SideView>
    );
  }
  return (
    <SideView caption={t('cerberus.provingViews.shadowScoreboard.side.caption')} title={title} note={measurements.note} caveat={measurements.caveat}>
      <CompareTable
        rows={scored.rows}
        baseLabel={t('cerberus.provingViews.shadowScoreboard.measurements.atDate')}
        otherLabel={t('cerberus.provingViews.shadowScoreboard.measurements.withMore', { days: measurements.days })}
        subs={{
          estimate: t('cerberus.provingViews.shadowScoreboard.side.subs.estimate'),
          lines: t('cerberus.provingViews.shadowScoreboard.side.subs.lines'),
          dollars: t('cerberus.provingViews.shadowScoreboard.side.subs.dollars'),
        }}
      />
      <div className="flex flex-col gap-2 text-[13px] leading-relaxed text-muted-foreground">
        {scored.typical !== null && <p>{t('cerberus.provingViews.shadowScoreboard.measurements.typical', { base: scored.typical.base, other: scored.typical.other })}</p>}
        {(scored.counts !== null || scored.notRun > 0) && (
          <p>
            {scored.counts !== null && t('cerberus.provingViews.shadowScoreboard.measurements.scored', { other: count(scored.counts.other), base: count(scored.counts.base) })}
            {scored.counts !== null && scored.notRun > 0 && ' '}
            {scored.notRun > 0 && t('cerberus.provingViews.shadowScoreboard.measurements.notRun', { n: count(scored.notRun) })}
          </p>
        )}
      </div>
    </SideView>
  );
}

/**
 * AGAINST THE FIRST WRITE, AND AGAINST THE FINAL BILL: the machine's first estimate put to the three tests twice, against the
 * estimator's first estimate and against everything the job was finally billed for. Per job and all time by construction: the
 * Whose estimates switch moves it, the Time window does not, and its caption says so. Under the rows: which way the machine
 * leans on each yardstick, how many of the jobs were supplemented, and the jobs left out, which are shown and never scored as
 * a miss.
 *
 * Used by the proving-views module's `ScoreboardScreen`, second of the side views.
 */
export function ScoreboardFinalBill({ finalBill }: { finalBill: FinalBillShape }) {
  const { t } = useTranslation();
  const leftOut = finalBill.nothingComparable > 0 || finalBill.noFirst > 0;
  return (
    <SideView caption={t('cerberus.provingViews.shadowScoreboard.side.captionPerJob')} title={t('cerberus.provingViews.shadowScoreboard.finalBill.title')} note={finalBill.note}>
      <CompareTable
        rows={finalBill.rows}
        baseLabel={t('cerberus.provingViews.shadowScoreboard.finalBill.first')}
        otherLabel={t('cerberus.provingViews.shadowScoreboard.finalBill.final')}
        subs={{
          estimate: t('cerberus.provingViews.shadowScoreboard.side.subs.estimate'),
          lines: t('cerberus.provingViews.shadowScoreboard.side.subs.linesYardstick'),
          dollars: t('cerberus.provingViews.shadowScoreboard.side.subs.dollarsYardstick'),
        }}
      />
      <div className="flex flex-col gap-2 text-[13px] leading-relaxed text-muted-foreground">
        {finalBill.ratio !== null && <p>{t('cerberus.provingViews.shadowScoreboard.finalBill.ratio', { first: finalBill.ratio.first, final: finalBill.ratio.final })}</p>}
        {finalBill.supplemented !== null && <p>{t('cerberus.provingViews.shadowScoreboard.finalBill.supplemented', { jobs: count(finalBill.supplemented.jobs), of: count(finalBill.supplemented.of) })}</p>}
        {leftOut && (
          <p>
            {finalBill.nothingComparable > 0 && t('cerberus.provingViews.shadowScoreboard.finalBill.nothingComparable', { n: count(finalBill.nothingComparable) }) + ' '}
            {finalBill.noFirst > 0 && t('cerberus.provingViews.shadowScoreboard.finalBill.noFirst', { n: count(finalBill.noFirst) }) + ' '}
            {t('cerberus.provingViews.shadowScoreboard.finalBill.counted')}
          </p>
        )}
      </div>
    </SideView>
  );
}
