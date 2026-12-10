import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { RndFeatureReading, RndMeasure } from '@/shared/analytics-types';
import { Badge, Button, Collapsible, CollapsibleContent, CollapsibleTrigger, FoldChevron, Readout } from '@/shared/ui';
import { cn } from '@/shared/utils';
import { dayWordsOf, isMeasured, ownSectionOf, shortNameOf, toneOf, trendOf } from '@/modules/analytics/sections/rnd/rndReadingFigures';
import { RndFeatureUsage } from '@/modules/analytics/sections/rnd/RndFeatureUsage';
import { RndSpikeBars } from '@/modules/analytics/sections/rnd/RndSpikeBars';

type RndFeatureRowProps = {
  /** One adopted feature, as dispatcher rnd readings prints it. */
  feature: RndFeatureReading;
  /** Opens another Analytics section by its id: the feature's own tab. */
  onOpenSection: (id: string) => void;
};

/** A row's pills: the roadmap's word for the feature, and before it the row's only red, for a reading that failed. */
function RowPills({ feature }: { feature: RndFeatureReading }) {
  const { t } = useTranslation('common');
  if (feature.state !== 'failed' && feature.word === null) return null;
  return (
    <span className="flex flex-none flex-wrap items-center gap-1.5">
      {feature.state === 'failed' && (
        <Badge as="span" tone="danger">
          {t('analytics.rnd.failed')}
        </Badge>
      )}
      {feature.word !== null && (
        <Badge as="span" tone="neutral">
          {feature.word}
        </Badge>
      )}
    </span>
  );
}

/** The head of a row that has a measure: the press that opens it, named by the feature's short name, then its pills. */
function RowHead({ feature, open, quiet = false }: { feature: RndFeatureReading; open: boolean; quiet?: boolean }) {
  return (
    <div className="flex w-full min-w-0 items-start gap-3">
      <CollapsibleTrigger className={cn('flex min-w-0 items-start gap-2 text-left text-sm text-foreground finger:min-h-11 finger:items-center', !quiet && 'font-medium')}>
        <span className="mt-0.5 flex-none text-muted-foreground finger:mt-0">
          <FoldChevron collapsed={!open} />
        </span>
        <span className="min-w-0 [overflow-wrap:anywhere]">{shortNameOf(feature.title)}</span>
      </CollapsibleTrigger>
      <RowPills feature={feature} />
    </div>
  );
}

/** What a row opens on, under itself: the title whole, what is measured, what was promised, the reading's detail, the days stored. */
function RowOpening({ feature, measure, open }: { feature: RndFeatureReading; measure: RndMeasure; open: boolean }) {
  const { t } = useTranslation('common');
  const { history } = feature;
  const detail = feature.reading?.detail ?? null;

  return (
    <CollapsibleContent aria-hidden={!open}>
      {/* A detail may hold a table's or a module's name, and a title a long compound: an unbroken word wraps here. */}
      <div className="flex max-w-prose min-w-0 flex-col gap-2 pt-3 pl-6 [overflow-wrap:anywhere]" data-rnd-opening={feature.candidate}>
        <p className="text-sm text-foreground">{feature.title}</p>
        <p className="text-sm text-muted-foreground">{measure.says}</p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          <span className="font-medium text-foreground">{t('analytics.rnd.promised')}</span> {measure.promised}
        </p>
        {detail !== null && (
          <p className="text-xs leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">{t('analytics.rnd.now')}</span> {detail}
          </p>
        )}
        {history.length > 0 && (
          <p className="text-xs text-muted-foreground" data-rnd-history={history.length}>
            {t('analytics.rnd.readings', { count: history.length, since: dayWordsOf(history[0].day) })}
          </p>
        )}
      </div>
    </CollapsibleContent>
  );
}

/**
 * ONE FEATURE ADOPTED FROM R&D, DRAWN BY ITS STATE. Rendered by RndCompare, one per measured feature, and by RndWaiting,
 * one per feature not measured yet. Nothing else mounts it.
 *
 * A MEASURED FEATURE IS ONE LINE TO READ ACROSS AND COMPARE DOWN: its short name and the roadmap's word for it; the
 * number now, the line's one toned figure (better the good green, worse the warn gold, level plain ink, each with the
 * tone's glyph), with its stored daily readings under it as the kit's trend, one stored reading as a point; the spike's
 * number against now as two bars (RndSpikeBars); and how often it is used (RndFeatureUsage). At a desk these are four
 * columns, so every feature's number, bars and usage are read down one line each; on a phone the name leads, the two
 * figures stand side by side and the bars run the full width under them.
 *
 * THE WORDS ARE ONE PRESS AWAY: the name is the press, and the line opens under itself on the title whole, what is
 * measured, what was promised, the reading's detail and how many days are stored.
 *
 * A FEATURE NOT MEASURED YET IS A QUIET LINE, AND NO NUMBER IS NEVER A ZERO: not built yet and a failed reading say so
 * in words, the second with the row's only red and the fault as the dispatcher wrote it, and open on their measure as a
 * measured line does. A feature with no measure named is its title and one sentence, with nothing to open.
 *
 * The second press, drawn only for a feature whose measure names a section the strip holds, opens that section.
 */
export function RndFeatureRow({ feature, onOpenSection }: RndFeatureRowProps) {
  const { t } = useTranslation('common');
  // Open or closed, held here for the visit: a row opens on its title whole, what is measured and what was promised.
  const [open, setOpen] = useState(false);
  const { state } = feature;
  const measure = state === 'none' ? null : feature.measure;
  const ownSection = ownSectionOf(feature);
  const noReading = t('analytics.rnd.noReading');

  if (measure === null) {
    return (
      <li className="flex min-w-0 flex-col gap-1 py-3 pl-6" data-rnd-feature={feature.candidate} data-rnd-state={state}>
        <div className="flex min-w-0 items-start gap-3">
          <p className="min-w-0 text-sm [overflow-wrap:anywhere] text-foreground">{feature.title}</p>
          <RowPills feature={feature} />
        </div>
        <p className="text-xs text-muted-foreground">{t('analytics.rnd.none')}</p>
      </li>
    );
  }

  const openPress = ownSection !== null && (
    <Button variant="outline" size="sm" className="ml-6 self-start finger:h-11" onClick={() => onOpenSection(ownSection.id)}>
      {t('analytics.rnd.open', { section: t(ownSection.titleKey) })}
      <ArrowRight aria-hidden="true" />
    </Button>
  );

  if (isMeasured(feature)) {
    return (
      <li className="min-w-0 py-3" data-rnd-feature={feature.candidate} data-rnd-state={state}>
        <Collapsible open={open} onOpenChange={setOpen} className="flex min-w-0 flex-col">
          <div className="grid min-w-0 grid-cols-2 items-start gap-x-6 gap-y-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.8fr)_minmax(0,1.3fr)_minmax(0,0.9fr)] lg:gap-x-8">
            <div className="col-span-2 flex min-w-0 flex-col gap-2 lg:col-span-1">
              <RowHead feature={feature} open={open} />
              {openPress}
            </div>
            <Readout
              label={t('analytics.rnd.now')}
              value={feature.reading.value}
              unit={feature.measure.unit}
              tone={toneOf(feature.reading.against)}
              trend={trendOf(feature)}
              unknownLabel={noReading}
            />
            <div className="order-last col-span-2 min-w-0 lg:order-none lg:col-span-1">
              <RndSpikeBars measure={feature.measure} reading={feature.reading} />
            </div>
            <RndFeatureUsage feature={feature} />
          </div>
          <RowOpening feature={feature} measure={feature.measure} open={open} />
        </Collapsible>
      </li>
    );
  }

  return (
    <li className="min-w-0 py-3" data-rnd-feature={feature.candidate} data-rnd-state={state}>
      <Collapsible open={open} onOpenChange={setOpen} className="flex min-w-0 flex-col gap-1">
        <RowHead feature={feature} open={open} quiet />
        {/* A fault is a command's last line as written: a long unbroken word wraps here. */}
        <p className="pl-6 text-xs [overflow-wrap:anywhere] text-muted-foreground">
          {state === 'failed' ? (feature.fault ?? t('analytics.rnd.failed')) : state === 'not_built' ? t('analytics.rnd.notBuilt') : noReading}
        </p>
        {openPress}
        <RowOpening feature={feature} measure={measure} open={open} />
      </Collapsible>
    </li>
  );
}
