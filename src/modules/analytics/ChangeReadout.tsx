import { useTranslation } from 'react-i18next';

import { Readout } from '@/shared/ui';
import { signedChange } from '@/modules/analytics/sections/figureWords';

type ChangeReadoutProps = {
  /** The figure's key in its answer; the drawn change carries it as `data-change`. */
  figure: string;
  label: string;
  /** The figure in words, or null for none. */
  value: string | null;
  /** The signed percentage against the comparison, or null when there is nothing to compare with. */
  change: number | null;
  /** The comparison's own figure in words, or null when it has none. */
  against: string | null;
  unknownLabel: string;
};

/**
 * Used by the analytics module's Usage-saving mode and Lean context sections: one figure beside what it is compared to, its change
 * signed in words (− a saving, + an extra cost) and toned to match, so the direction never rests on colour alone. The change's
 * mark rides the wrapper as `data-change` (the figure) and `data-change-tone` (saving, extra or even).
 */
export function ChangeReadout({ figure, label, value, change, against, unknownLabel }: ChangeReadoutProps) {
  const { t } = useTranslation('common');
  const note = against === null ? t('analytics.change.noOrdinary') : t('analytics.change.against', { value: against });
  if (change === null) return <Readout label={label} value={value} note={note} unknownLabel={unknownLabel} />;
  const signed = signedChange(change);
  return (
    <div className="min-w-0" data-change={figure} data-change-tone={signed.mark}>
      <Readout label={label} value={value} note={note} change={{ words: signed.signed ?? t('analytics.change.even'), tone: signed.tone }} unknownLabel={unknownLabel} />
    </div>
  );
}
