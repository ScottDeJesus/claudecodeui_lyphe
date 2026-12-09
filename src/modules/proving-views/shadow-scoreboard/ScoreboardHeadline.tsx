import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { count } from '@/modules/proving-views/shadow-scoreboard/scoreboardShapes';
import type { BehindShape, FidelityRow, HeadlineShape } from '@/modules/proving-views/shadow-scoreboard/scoreboardShapes';
import { Meter, Readout } from '@/shared/ui';

type ScoreboardHeadlineProps = {
  headline: HeadlineShape;
  /** The two switches' chosen words ("Everyone", "All time"): they name what the figure is drawn over, so a moved switch is seen in it. */
  whoseLabel: string;
  windowLabel: string;
};

/**
 * THE SCORE AT THE TOP: the page's question, then its answer as the screen's one large figure, named by the two switches,
 * with the count behind it as its note; the goal bar under it (today's share, a tick at the goal: climbing to it, not failing
 * it); and the three sentences that say how to read it.
 *
 * States: a view with nothing scored (the unknown dash and "Nothing scored in this view yet.").
 *
 * Used by the proving-views module's `ScoreboardScreen`.
 */
export function ScoreboardHeadline({ headline, whoseLabel, windowLabel }: ScoreboardHeadlineProps) {
  const { t } = useTranslation();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-4" data-scoreboard="headline">
      <h3 id={headingId} className="text-[15px] leading-snug font-semibold text-foreground">
        {t('cerberus.provingViews.shadowScoreboard.headline.question')}
      </h3>
      <Readout
        size="lg"
        label={t('cerberus.provingViews.shadowScoreboard.headline.label', { whose: whoseLabel, window: windowLabel })}
        value={headline.percent}
        tone={headline.tone}
        note={headline.scored > 0
          ? t('cerberus.provingViews.shadowScoreboard.headline.detail', { accurate: count(headline.accurate), scored: count(headline.scored), dollars: headline.dollarPercent, lines: headline.linePercent })
          : t('cerberus.provingViews.shadowScoreboard.headline.nothing')}
        unknownLabel={t('cerberus.provingViews.shadowScoreboard.unknown')}
      />
      <Meter
        percent={headline.fill}
        label={t('cerberus.provingViews.shadowScoreboard.headline.today')}
        value={headline.percent ?? '—'}
        tickAt={headline.goalPercent}
        tickLabel={t('cerberus.provingViews.shadowScoreboard.headline.goal', { percent: headline.goalPercent })}
        sub={t('cerberus.provingViews.shadowScoreboard.headline.goalMark', { percent: headline.goalPercent })}
      />
      <div className="flex flex-col gap-2 text-[13px] leading-relaxed text-muted-foreground">
        {headline.scored > 0 && headline.jobs !== null && (
          <p>{t('cerberus.provingViews.shadowScoreboard.headline.fanOut', { scored: count(headline.scored), jobs: count(headline.jobs) })}</p>
        )}
        <p>{t('cerberus.provingViews.shadowScoreboard.headline.bothHalves')}</p>
        <p>{t('cerberus.provingViews.shadowScoreboard.headline.directional')}</p>
      </div>
    </section>
  );
}

/**
 * HOW THE NUMBERS WERE MEASURED: each way the comparisons were measured, with how many it holds and how many of those were
 * accurate. Both ways always stand, the empty one as "0 so far" in the quiet ink, because the sentence under them promises
 * that comparisons will move into it. All time by construction, and each row says so: it does not move with the switches.
 *
 * Used by the proving-views module's `ScoreboardScreen`, beside the headline at a desk and under it on a phone.
 */
export function ScoreboardMeasured({ fidelity }: { fidelity: FidelityRow[] }) {
  const { t } = useTranslation();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3" data-scoreboard="measured">
      <h3 id={headingId} className="text-[15px] leading-snug font-semibold text-foreground">
        {t('cerberus.provingViews.shadowScoreboard.measured.title')}
      </h3>
      <ul className="m-0 list-none divide-y divide-border border-y border-border p-0">
        {fidelity.map((row) => (
          <li key={row.key} className="flex flex-col gap-0.5 py-2.5">
            <span className={row.comparisons > 0 ? 'text-sm text-foreground' : 'text-sm text-muted-foreground'}>
              {t('cerberus.provingViews.shadowScoreboard.measured.kinds.' + row.key, { defaultValue: row.key })}
            </span>
            <span className="text-[13px] text-muted-foreground tabular-nums">
              {row.comparisons === 0 && t('cerberus.provingViews.shadowScoreboard.measured.none')}
              {row.comparisons > 0 && row.accurate === null && t('cerberus.provingViews.shadowScoreboard.measured.count', { comparisons: count(row.comparisons) })}
              {row.comparisons > 0 && row.accurate !== null && t('cerberus.provingViews.shadowScoreboard.measured.countAccurate', { comparisons: count(row.comparisons), accurate: row.accurate })}
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2 text-[13px] leading-relaxed text-muted-foreground">
        <p>{t('cerberus.provingViews.shadowScoreboard.measured.fresh')}</p>
        <p>{t('cerberus.provingViews.shadowScoreboard.measured.codeRequired')}</p>
      </div>
    </section>
  );
}

/**
 * WHAT IS BEHIND THE NUMBER: the two halves of the score as shares of comparisons (found the lines, landed on the dollars) and
 * how far off the dollars typically run, each a kit `Readout` whose note carries its own count; then, in sentences, what the
 * machine could not price, what its total leaves out, what those lines are worth, and which way it leans.
 *
 * Used by the proving-views module's `ScoreboardScreen`.
 */
export function ScoreboardBehind({ behind }: { behind: BehindShape }) {
  const { t } = useTranslation();
  const headingId = useId();
  const unknown = t('cerberus.provingViews.shadowScoreboard.unknown');
  const scored = count(behind.scored);
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-4" data-scoreboard="behind">
      <h3 id={headingId} className="text-[15px] leading-snug font-semibold text-foreground">
        {t('cerberus.provingViews.shadowScoreboard.behind.title')}
      </h3>
      <div className="grid min-w-0 gap-x-8 gap-y-5 @min-[66rem]:grid-cols-3">
        <Readout
          label={t('cerberus.provingViews.shadowScoreboard.behind.lines')}
          value={behind.lines.rate}
          note={behind.scored > 0 ? t('cerberus.provingViews.shadowScoreboard.behind.linesNote', { n: count(behind.lines.found), scored, percent: behind.linePercent }) : undefined}
          unknownLabel={unknown}
        />
        <Readout
          label={t('cerberus.provingViews.shadowScoreboard.behind.dollars')}
          value={behind.dollars.rate}
          note={behind.scored > 0 ? t('cerberus.provingViews.shadowScoreboard.behind.dollarsNote', { n: count(behind.dollars.landed), scored, percent: behind.dollarPercent }) : undefined}
          unknownLabel={unknown}
        />
        <Readout
          label={t('cerberus.provingViews.shadowScoreboard.behind.off')}
          value={behind.typicallyOff}
          note={behind.basis !== null && behind.basis > 0 ? t('cerberus.provingViews.shadowScoreboard.behind.offNote', { basis: count(behind.basis) }) : undefined}
          unknownLabel={unknown}
        />
      </div>
      <div className="flex flex-col gap-2 text-[13px] leading-relaxed text-muted-foreground">
        {(behind.unpriced > 0 || behind.noTotal > 0) && (
          <p>
            {behind.unpriced > 0 && t('cerberus.provingViews.shadowScoreboard.behind.unpriced', { n: count(behind.unpriced) })}
            {behind.unpriced > 0 && behind.noTotal > 0 && ' '}
            {behind.noTotal > 0 && t(behind.unpriced > 0 ? 'cerberus.provingViews.shadowScoreboard.behind.noTotalAnother' : 'cerberus.provingViews.shadowScoreboard.behind.noTotal', { n: count(behind.noTotal) })}
          </p>
        )}
        {behind.unpricedLineShare !== null && <p>{t('cerberus.provingViews.shadowScoreboard.behind.share', { percent: behind.unpricedLineShare })}</p>}
        {behind.uplift !== null && <p>{t('cerberus.provingViews.shadowScoreboard.behind.uplift', { amount: behind.uplift })}</p>}
        {behind.ratio !== null && <p>{t('cerberus.provingViews.shadowScoreboard.behind.ratio.' + behind.ratio.way, { times: behind.ratio.times })}</p>}
      </div>
    </section>
  );
}
