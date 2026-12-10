import { type ReactNode, useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { RndFeatureReading } from '@/shared/analytics-types';
import type { Tone } from '@/shared/types';
import { Readout, Rule, ShareBar } from '@/shared/ui';
import { cn } from '@/shared/utils';
import { IDLE_DAYS, glanceOf, shareOf } from '@/modules/analytics/sections/rnd/rndReadingFigures';

type RndGlanceProps = {
  /** Every feature adopted from R&D, measured or not. */
  features: RndFeatureReading[];
};

type RndGlanceShareProps = {
  /** Which figure this is, for a probe. */
  name: 'better' | 'measured' | 'used';
  /** How many of the whole. */
  part: number;
  /** What the part is counted against. Zero draws an empty track. */
  whole: number;
  /** The fill's tone while the share is short of its whole. Left off, the chart ink: a gap, not an alarm. */
  shortTone?: Tone;
  /** Its place in the glance's grid, when it is not one plain cell. */
  className?: string;
  /** The figure: a Readout whose value is the part and whose note names the whole. */
  children: ReactNode;
};

/**
 * One glance figure that is a share of a whole: its Readout, and under it the same share as a ShareBar. The words stay
 * the reading; the bar is that fact as a length, so a whole share is seen full and a short one shows its gap before
 * either number is read. A full bar is the good green. A short one is the chart ink unless the caller names a tone for
 * the shortfall. A whole of zero is an empty track under the words the Readout already says.
 *
 * It fills its grid row's height and keeps the bar at its foot, so the bars of one row stand on one line whatever the
 * size of the figure above each.
 */
function RndGlanceShare({ name, part, whole, shortTone, className, children }: RndGlanceShareProps) {
  const full = whole > 0 && part === whole;
  return (
    <div
      className={cn('flex min-w-0 flex-col justify-between gap-3 self-stretch', className)}
      data-rnd-glance-share={name}
      data-share={whole === 0 ? 'empty' : full ? 'full' : 'short'}
    >
      {children}
      <ShareBar share={shareOf(part, whole)} tone={full ? 'positive' : shortTone} />
    </div>
  );
}

/**
 * THE SECTION'S FIRST ANSWER: ARE THE FEATURES ADOPTED FROM R&D DOING WHAT THEIR SPIKES PROMISED. The large figure is
 * how many read better than their spike's number, of those measured; it wears the good green only when every measured
 * one does, and a feature that reads worse is said first on its note's line in the warn gold, so a quiet section reads
 * quiet and one worse number is seen.
 *
 * Beside it stand the counts it is read against: how many were adopted, how many of those are built and answer their
 * measure, and how many were used in the last IDLE_DAYS days, of those that say when they were last used. With none
 * saying so, that last figure is not known, and is never a zero. Counts only: every figure counts rows by the
 * dispatcher's own words.
 *
 * The three figures that are a share of a whole each stand over that share as a bar (RndGlanceShare). Only a last use
 * gone quiet paints its shortfall, in the warn gold: a feature not measured yet, or one that reads level, is a gap and
 * no fault. Adopted is a plain count and stands alone.
 *
 * Rendered by RndReadingsSection, first. Nothing else mounts it.
 */
export function RndGlance({ features }: RndGlanceProps) {
  const { t } = useTranslation('common');
  const headingId = useId();
  const count = (figure: number) => figure.toLocaleString();
  const unknownLabel = t('analytics.rnd.noReading');
  const { adopted, measured, better, worse, reporting, usedLately } = glanceOf(features, Date.now());
  const waiting = adopted - measured;

  return (
    <section className="flex min-w-0 flex-col gap-4" aria-labelledby={headingId} data-rnd-glance>
      <Rule id={headingId}>{t('analytics.rnd.title')}</Rule>

      <div className="grid grid-cols-2 items-start gap-x-6 gap-y-7 lg:grid-cols-4 lg:gap-x-8">
        <RndGlanceShare name="better" part={better} whole={measured} className="col-span-2 lg:col-span-1">
          <Readout
            size="lg"
            label={t('analytics.rnd.glance.better')}
            value={better}
            tone={measured > 0 && better === measured ? 'positive' : undefined}
            change={worse > 0 ? { words: t('analytics.rnd.glance.worse', { count: worse }), tone: 'warn' } : undefined}
            note={measured > 0 ? t('analytics.rnd.glance.betterNote', { measured: count(measured) }) : t('analytics.rnd.glance.betterNone')}
            unknownLabel={unknownLabel}
          />
        </RndGlanceShare>

        <Readout
          label={t('analytics.rnd.glance.adopted')}
          value={adopted}
          note={waiting > 0 ? t('analytics.rnd.glance.adoptedWaiting', { waiting: count(waiting) }) : t('analytics.rnd.glance.adoptedAll')}
          unknownLabel={unknownLabel}
        />
        <RndGlanceShare name="measured" part={measured} whole={adopted}>
          <Readout
            label={t('analytics.rnd.glance.measured')}
            value={measured}
            note={t('analytics.rnd.glance.measuredNote', { adopted: count(adopted) })}
            unknownLabel={unknownLabel}
          />
        </RndGlanceShare>
        <RndGlanceShare name="used" part={usedLately} whole={reporting} shortTone="warn">
          <Readout
            label={t('analytics.rnd.glance.usedLately', { days: IDLE_DAYS })}
            value={reporting > 0 ? usedLately : null}
            note={reporting > 0 ? t('analytics.rnd.glance.usedLatelyNote', { reporting: count(reporting) }) : t('analytics.rnd.glance.usedLatelyNone')}
            unknownLabel={unknownLabel}
          />
        </RndGlanceShare>
      </div>
    </section>
  );
}
