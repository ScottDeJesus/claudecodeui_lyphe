import { useTranslation } from 'react-i18next';

import { CohortReadouts, CompareTable, SideView } from '@/modules/proving-views/shadow-scoreboard/ScoreboardParts';
import { count } from '@/modules/proving-views/shadow-scoreboard/scoreboardShapes';
import type { ChecklistShape, DemoSheetShape, EitherShape } from '@/modules/proving-views/shadow-scoreboard/scoreboardShapes';
import { Banner } from '@/shared/ui';

/**
 * THE DEMO-SHEET JOBS: the comparisons whose job had the crew's demo sheet, beside jobs from the same stretch of time that had
 * none. The size of the set is read first, in the full ink, because a handful of jobs moves these numbers a lot; then why the
 * other column is the same period and not every job ever done; then the three tests. All time by construction.
 *
 * The title and the covered column say what is true of the serving machine: it could see what was demolished, or only that a
 * sheet exists. A comparison that claims a sheet nobody can find is a fault, and the one warn banner on the card says so.
 *
 * States: not measured yet.
 *
 * Used by the proving-views module's `ScoreboardScreen`, third of the side views.
 */
export function ScoreboardDemoSheet({ demoSheet }: { demoSheet: DemoSheetShape }) {
  const { t } = useTranslation();
  const title = t(demoSheet.machineReads ? 'cerberus.provingViews.shadowScoreboard.demoSheet.titleReads' : 'cerberus.provingViews.shadowScoreboard.demoSheet.titleExists');
  const measured = demoSheet.measured;
  if (measured === null) {
    return (
      <SideView caption={t('cerberus.provingViews.shadowScoreboard.side.caption')} title={title} note={demoSheet.note}>
        <p className="text-[13px] leading-relaxed text-muted-foreground">{t('cerberus.provingViews.shadowScoreboard.demoSheet.notMeasured')}</p>
      </SideView>
    );
  }
  const sizes = [
    measured.covered === null ? null : t('cerberus.provingViews.shadowScoreboard.demoSheet.sizeCovered', { comparisons: count(measured.covered.comparisons), jobs: count(measured.covered.jobs) }),
    measured.base === null ? null : t(measured.baseIsPeers ? 'cerberus.provingViews.shadowScoreboard.demoSheet.sizePeers' : 'cerberus.provingViews.shadowScoreboard.demoSheet.sizeRest', { comparisons: count(measured.base.comparisons), jobs: count(measured.base.jobs) }),
  ].filter((part): part is string => part !== null);
  return (
    <SideView caption={t('cerberus.provingViews.shadowScoreboard.side.captionAllTime')} title={title} note={demoSheet.note} caveat={demoSheet.caveat}>
      {sizes.length > 0 && <p className="text-[13px] leading-relaxed font-semibold text-foreground">{sizes.join(' · ')}.</p>}
      {measured.era !== null && (
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          {t('cerberus.provingViews.shadowScoreboard.demoSheet.era', { comparisons: count(measured.era.comparisons), allRate: measured.era.allRate, recentRate: measured.era.recentRate })}
        </p>
      )}
      <CompareTable
        rows={measured.rows}
        baseLabel={t(measured.baseIsPeers ? 'cerberus.provingViews.shadowScoreboard.demoSheet.samePeriod' : 'cerberus.provingViews.shadowScoreboard.demoSheet.noSheet')}
        otherLabel={t(demoSheet.machineReads ? 'cerberus.provingViews.shadowScoreboard.demoSheet.withSheet' : 'cerberus.provingViews.shadowScoreboard.demoSheet.sheetExists')}
        subs={{
          estimate: t('cerberus.provingViews.shadowScoreboard.side.subs.estimate'),
          lines: t('cerberus.provingViews.shadowScoreboard.side.subs.lines'),
          dollars: t('cerberus.provingViews.shadowScoreboard.side.subs.dollars'),
        }}
      />
      <div className="flex flex-col gap-2 text-[13px] leading-relaxed text-muted-foreground">
        {measured.typical !== null && <p>{t('cerberus.provingViews.shadowScoreboard.demoSheet.typical', { base: measured.typical.base, covered: measured.typical.covered })}</p>}
        {measured.waited !== null && (
          <p>
            {t('cerberus.provingViews.shadowScoreboard.demoSheet.waited', {
              days: measured.waited.days,
              covered: measured.waited.covered,
              base: measured.waited.base,
              coveredComparisons: count(measured.waited.coveredComparisons),
              baseComparisons: count(measured.waited.baseComparisons),
            })}
          </p>
        )}
        {measured.unused > 0 && <p>{t('cerberus.provingViews.shadowScoreboard.demoSheet.unused', { n: count(measured.unused) })}</p>}
      </div>
      {measured.unfound > 0 && (
        <Banner tone="warn">
          <p className="text-sm">{t('cerberus.provingViews.shadowScoreboard.demoSheet.unfound', { n: count(measured.unfound) })}</p>
        </Banner>
      )}
    </SideView>
  );
}

/**
 * THE TAGGED-CHECKLIST JOBS: the comparisons whose frozen estimate carries a tagged checklist item, with their own three
 * figures and no second column, on purpose: the set is a dozen-odd comparisons, too small and too new to carve a fair
 * neighbour set out of. Its size leads; under it the corpus's own count of the same set, and whether the two independent
 * spellings of the admission rule agree on it. A disagreement, or a comparison that claims a checklist nobody can find, is a
 * fault and is drawn as a warn banner. All time by construction.
 *
 * States: not measured yet; a set with nothing scored (the size and the counts, no figures).
 *
 * Used by the proving-views module's `ScoreboardScreen`, fourth of the side views.
 */
export function ScoreboardChecklist({ checklist }: { checklist: ChecklistShape }) {
  const { t } = useTranslation();
  const title = t('cerberus.provingViews.shadowScoreboard.checklist.title');
  const measured = checklist.measured;
  if (measured === null) {
    return (
      <SideView caption={t('cerberus.provingViews.shadowScoreboard.side.caption')} title={title} note={checklist.note}>
        <p className="text-[13px] leading-relaxed text-muted-foreground">{t('cerberus.provingViews.shadowScoreboard.checklist.notMeasured')}</p>
      </SideView>
    );
  }
  const census = measured.census === null ? [] : [
    measured.census.atLabel === null ? null : t('cerberus.provingViews.shadowScoreboard.checklist.censusAtLabel', { pairs: count(measured.census.atLabel.pairs), jobs: count(measured.census.atLabel.jobs) }),
    measured.census.waited === null ? null : t('cerberus.provingViews.shadowScoreboard.checklist.censusWaited', { pairs: count(measured.census.waited.pairs), jobs: count(measured.census.waited.jobs), days: measured.census.waited.days }),
  ].filter((part): part is string => part !== null);
  const disagreements = measured.agreement === null || measured.agreement === 'agree' ? [] : measured.agreement;
  return (
    <SideView caption={t('cerberus.provingViews.shadowScoreboard.side.captionAllTime')} title={title} note={checklist.note} caveat={checklist.caveat}>
      {measured.figures !== null && (
        <p className="text-[13px] leading-relaxed font-semibold text-foreground">
          {t('cerberus.provingViews.shadowScoreboard.checklist.size', { comparisons: count(measured.figures.comparisons), jobs: count(measured.figures.jobs) })}
        </p>
      )}
      {(census.length > 0 || measured.agreement === 'agree') && (
        <div className="flex flex-col gap-2 text-[13px] leading-relaxed text-muted-foreground">
          {census.length > 0 && <p>{t('cerberus.provingViews.shadowScoreboard.checklist.census', { parts: census.join('; ') })}</p>}
          {measured.agreement === 'agree' && <p>{t('cerberus.provingViews.shadowScoreboard.checklist.agree')}</p>}
        </div>
      )}
      {disagreements.length > 0 && (
        <Banner tone="warn">
          <p className="text-sm">
            {t('cerberus.provingViews.shadowScoreboard.checklist.disagree', {
              parts: disagreements.map((row) => t('cerberus.provingViews.shadowScoreboard.checklist.disagreeView', {
                view: t('cerberus.provingViews.shadowScoreboard.checklist.views.' + row.view),
                pairs: count(row.pairs),
                mirrorPairs: count(row.mirrorPairs),
                jobs: count(row.jobs),
                mirrorJobs: count(row.mirrorJobs),
              })).join('; '),
            })}
          </p>
        </Banner>
      )}
      {measured.figures !== null && measured.figures.comparisons > 0 && <CohortReadouts figures={measured.figures} />}
      {(measured.waited !== null || measured.unused > 0) && (
        <div className="flex flex-col gap-2 text-[13px] leading-relaxed text-muted-foreground">
          {measured.waited !== null && <p>{t('cerberus.provingViews.shadowScoreboard.checklist.waited', { days: measured.waited.days, rate: measured.waited.rate, comparisons: count(measured.waited.comparisons) })}</p>}
          {measured.unused > 0 && <p>{t('cerberus.provingViews.shadowScoreboard.checklist.unused', { n: count(measured.unused) })}</p>}
        </div>
      )}
      {measured.unfound > 0 && (
        <Banner tone="warn">
          <p className="text-sm">{t('cerberus.provingViews.shadowScoreboard.checklist.unfound', { n: count(measured.unfound) })}</p>
        </Banner>
      )}
    </SideView>
  );
}

/**
 * EITHER KIND OF EXTRA EVIDENCE: the jobs with a demo sheet or a tagged checklist, each counted once, with their own three
 * figures and the count of those that carry both, which is what shows nothing was counted twice.
 *
 * Used by the proving-views module's `ScoreboardScreen`, last of the side views, drawn only once the checklist set has
 * something scored.
 */
export function ScoreboardEither({ either }: { either: EitherShape }) {
  const { t } = useTranslation();
  return (
    <SideView caption={t('cerberus.provingViews.shadowScoreboard.side.captionEither')} title={t('cerberus.provingViews.shadowScoreboard.either.title')} note={t('cerberus.provingViews.shadowScoreboard.either.about')}>
      <p className="text-[13px] leading-relaxed font-semibold text-foreground">
        {t('cerberus.provingViews.shadowScoreboard.either.size', { comparisons: count(either.figures.comparisons), jobs: count(either.figures.jobs) })}
      </p>
      <CohortReadouts figures={either.figures} />
      {either.overlap !== null && (
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          {either.overlap.comparisons === 0
            ? t('cerberus.provingViews.shadowScoreboard.either.overlapNone')
            : t('cerberus.provingViews.shadowScoreboard.either.overlap', { comparisons: count(either.overlap.comparisons), jobs: count(either.overlap.jobs) })}
        </p>
      )}
    </SideView>
  );
}
