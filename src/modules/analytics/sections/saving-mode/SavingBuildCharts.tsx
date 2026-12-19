import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { SavingBand, SavingBuild, SavingGateCost, SavingKind, SavingKindRow } from '@/shared/saving-mode-types';
import { EmptyState, Rule } from '@/shared/ui';
import { PairBars } from '@/modules/analytics/charts/PairBars';
import { RowMarks } from '@/modules/analytics/charts/RowMarks';
import { StackBars } from '@/modules/analytics/charts/StackBars';
import { changeOf, modelWords, usdWords } from '@/modules/analytics/sections/figureWords';
import { SavingTimeCharts } from '@/modules/analytics/sections/saving-mode/SavingTimeCharts';

/** The gates a build's cost is cut at, in the order a session walks them; `other` only when some build has a launch no gate names. */
const GATES: (keyof SavingGateCost)[] = ['scenarios', 'build', 'review', 'docs', 'other'];
const PERCENT = 100;

const KIND_WORDS: Record<SavingKind, string> = {
  feature: 'analytics.savingMode.kindWords.feature',
  card: 'analytics.savingMode.kindWords.card',
  inline: 'analytics.savingMode.kindWords.inline',
};

/** A build's key among the rows: its chain, or its name and when it finished. */
function keyOf(build: SavingBuild): string {
  return build.chain ?? `${build.name}/${build.finished_at}`;
}

/**
 * THE SINGLE-SESSION BUILDS, costliest first (SavingModeSection orders them): where each one's cost went, one stacked bar a build
 * cut at its gates; then each one's cost per file as a bar over the ordinary builds of its kind and size, wearing its cost, kind,
 * model, files, gates sent back and compaction as marks; then cost over time per kind (SavingTimeCharts). With no single build,
 * one empty state stands for all three. Drawn by SavingModeSection, after the kinds.
 */
export function SavingBuildCharts({ builds, kinds, bands }: { builds: SavingBuild[]; kinds: SavingKindRow[]; bands: SavingBand[] }) {
  const { t } = useTranslation('common');
  const gatesId = useId();
  const buildsId = useId();

  if (builds.length === 0) {
    return (
      <section className="flex min-w-0 flex-col gap-3" aria-labelledby={buildsId} data-saving-part="builds">
        <Rule id={buildsId}>{t('analytics.savingMode.buildsTitle')}</Rule>
        <EmptyState title={t('analytics.savingMode.noBuildsTitle')} message={t('analytics.savingMode.noBuildsMessage')} />
      </section>
    );
  }

  const gates = GATES.filter((gate) => gate !== 'other' || builds.some((build) => (build.gate_cost?.other ?? null) !== null));
  const say = (signed: string | null) => (signed === null ? t('analytics.savingMode.even') : t('analytics.savingMode.vsOrdinary', { signed }));
  const bandWords = (band: number | null): string | null => {
    const found = band === null ? undefined : bands[band];
    if (found === undefined) return null;
    return found.to === null ? t('analytics.savingMode.bandOpen', { from: found.from }) : t('analytics.savingMode.band', { from: found.from, to: found.to });
  };

  /** A build's facts as marks: what it cost in all, its kind, model, files and size band, gates sent back, a compaction. */
  const marksOf = (build: SavingBuild) => {
    const marks: { key: string; words: string }[] = [
      { key: 'cost', words: t('analytics.savingMode.marks.cost', { cost: usdWords(build.cost_usd) }) },
      { key: 'kind', words: t(KIND_WORDS[build.kind]) },
    ];
    if (build.model !== null) marks.push({ key: 'model', words: modelWords(build.model) });
    if (build.files !== null) {
      const band = bandWords(build.band);
      marks.push({ key: 'files', words: band === null ? t('analytics.savingMode.marks.files', { count: build.files }) : t('analytics.savingMode.marks.filesBand', { count: build.files, band }) });
    }
    if (build.sent_back !== null && build.sent_back > 0) marks.push({ key: 'sentBack', words: t('analytics.savingMode.marks.sentBack', { count: build.sent_back }) });
    if (build.compacted === true) marks.push({ key: 'compacted', words: t('analytics.savingMode.marks.compacted') });
    return marks;
  };

  const gateRows = builds.map((build) => ({
    key: keyOf(build),
    label: build.name,
    marks: <RowMarks marks={[{ key: 'kind', words: t(KIND_WORDS[build.kind]) }]} />,
    parts: gates.map((gate) => build.gate_cost?.[gate] ?? null),
    partFigures: gates.map((gate) => {
      const cost = build.gate_cost?.[gate] ?? null;
      return cost === null ? null : usdWords(cost);
    }),
    total: build.cost_usd,
    totalFigure: usdWords(build.cost_usd),
  }));

  const pairRows = builds.map((build) => {
    const own = build.cost_per_file;
    const sameSize = build.band_cost_per_file;
    return {
      key: keyOf(build),
      label: build.name,
      marks: <RowMarks marks={marksOf(build)} />,
      value: own,
      figure: own === null ? null : usdWords(own),
      against: sameSize,
      againstFigure: sameSize === null ? null : usdWords(sameSize),
      // The same sense and rounding as the verb's own changes: (this build − ordinary) ÷ ordinary.
      change: own === null || sameSize === null || sameSize === 0 ? null : changeOf((PERCENT * (own - sameSize)) / sameSize, say),
    };
  });

  return (
    <>
      <section className="flex min-w-0 flex-col gap-4" aria-labelledby={gatesId} data-saving-part="gates">
        <Rule id={gatesId}>{t('analytics.savingMode.gatesTitle')}</Rule>
        <StackBars series={gates.map((gate) => ({ key: gate, label: t(`analytics.savingMode.gates.${gate}`) }))} rows={gateRows} label={t('analytics.savingMode.gatesChart')} />
      </section>
      <section className="flex min-w-0 flex-col gap-4" aria-labelledby={buildsId} data-saving-part="builds">
        <Rule id={buildsId} end={builds.length.toLocaleString()}>
          {t('analytics.savingMode.buildsTitle')}
        </Rule>
        <PairBars
          rows={pairRows}
          legend={[t('analytics.savingMode.thisBuild'), t('analytics.savingMode.sameSize')]}
          missing={[t('analytics.savingMode.noFiles'), t('analytics.savingMode.noSameSize')]}
          label={t('analytics.savingMode.buildsChart')}
        />
      </section>
      <SavingTimeCharts builds={builds} kinds={kinds} />
    </>
  );
}
