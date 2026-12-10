import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { count } from '@/modules/proving-views/shadow-scoreboard/scoreboardShapes';
import type { CorpusShape, FootnotesShape } from '@/modules/proving-views/shadow-scoreboard/scoreboardShapes';
import { Readout, ShareBar } from '@/shared/ui';

/**
 * THE CORPUS: the estimator's real estimates the machine learned from. Four counts (the pairs built, those used for scoring
 * with those set aside, the estimate lines, and the corporate-era year, which is a tag and never a cutoff), then how much
 * evidence the pairs carry, each kind a share of the whole, then the span of dates and whether the evidence-leak check is clean.
 *
 * States: the summary not available, with the engine's reason.
 *
 * Used by the proving-views module's `ScoreboardScreen`, beside the job picker at a desk and over it on a phone.
 */
export function ScoreboardCorpus({ corpus }: { corpus: CorpusShape }) {
  const { t } = useTranslation();
  const headingId = useId();
  const unknown = t('cerberus.provingViews.shadowScoreboard.unknown');
  if (!corpus.available) {
    return (
      <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3" data-scoreboard="corpus">
        <h3 id={headingId} className="text-[15px] leading-snug font-semibold text-foreground">{t('cerberus.provingViews.shadowScoreboard.corpus.titleUnavailable')}</h3>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          {t('cerberus.provingViews.shadowScoreboard.corpus.unavailable', { reason: corpus.reason ?? t('cerberus.provingViews.shadowScoreboard.corpus.reasonUnknown') })}
        </p>
      </section>
    );
  }
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-4" data-scoreboard="corpus">
      <h3 id={headingId} className="text-[15px] leading-snug font-semibold text-foreground">{t('cerberus.provingViews.shadowScoreboard.corpus.title')}</h3>
      <div className="grid min-w-0 gap-x-6 gap-y-5 @min-[60rem]:grid-cols-2">
        <Readout label={t('cerberus.provingViews.shadowScoreboard.corpus.pairs')} value={corpus.pairs} unknownLabel={unknown} />
        <Readout
          label={t('cerberus.provingViews.shadowScoreboard.corpus.scoring')}
          value={corpus.scoring}
          note={corpus.setAside === null ? undefined : t('cerberus.provingViews.shadowScoreboard.corpus.setAside', { n: count(corpus.setAside) })}
          unknownLabel={unknown}
        />
        <Readout label={t('cerberus.provingViews.shadowScoreboard.corpus.lines')} value={corpus.lines} unknownLabel={unknown} />
        <Readout label={t('cerberus.provingViews.shadowScoreboard.corpus.marker')} value={corpus.markerYear} note={t('cerberus.provingViews.shadowScoreboard.corpus.markerNote')} unknownLabel={unknown} />
      </div>
      {corpus.epochs.length > 0 && (
        <ul className="m-0 grid min-w-0 list-none grid-cols-[minmax(0,1fr)_minmax(3rem,6rem)_auto] items-center gap-x-3 gap-y-2 p-0">
          {corpus.epochs.map((epoch) => (
            <li key={epoch.key} className="col-span-3 grid grid-cols-subgrid items-center">
              <span className="text-[13px] text-foreground">{t('cerberus.provingViews.shadowScoreboard.corpus.epochs.' + epoch.key, { defaultValue: epoch.key })}</span>
              <ShareBar share={epoch.share} />
              <span className="text-right text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">{t('cerberus.provingViews.shadowScoreboard.corpus.epochPairs', { n: count(epoch.pairs) })}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        {t(corpus.leakClean ? 'cerberus.provingViews.shadowScoreboard.corpus.rangeClean' : 'cerberus.provingViews.shadowScoreboard.corpus.range', { earliest: corpus.earliest ?? '?', latest: corpus.latest ?? '?' })}
      </p>
    </section>
  );
}

/**
 * THE FOOTNOTES: the pairs skipped from every number and why, what the estimator's-dollars column is and how a comparison past
 * 100% is capped, and the three versions the figures were built on (the model, the corpus, the build). Quiet, and readable.
 *
 * Used by the proving-views module's `ScoreboardScreen`, last on the page.
 */
export function ScoreboardFootnotes({ footnotes }: { footnotes: FootnotesShape }) {
  const { t } = useTranslation();
  return (
    <footer className="flex min-w-0 flex-col gap-1.5 border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground" data-scoreboard="footnotes">
      <p>{t('cerberus.provingViews.shadowScoreboard.footnotes.skipped', { n: count(footnotes.skipped), note: footnotes.skippedNote })}</p>
      <p>{t('cerberus.provingViews.shadowScoreboard.footnotes.dollars')}</p>
      <p>{t('cerberus.provingViews.shadowScoreboard.footnotes.versions', { model: footnotes.model, corpus: footnotes.corpus, build: footnotes.build })}</p>
    </footer>
  );
}
