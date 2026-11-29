import { Wrench } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { CerberusFixStanding } from '@/shared/cerberus-types';
import { cn } from '@/shared/utils';

type FixStandingLineProps = {
  /** Where the check stands in the fix pipeline, or null for a check the pipeline holds nothing on: then nothing is drawn. */
  standing: CerberusFixStanding | null;
  className?: string;
};

/**
 * WHERE A CHECK STANDS IN THE FIX PIPELINE, IN ONE LINE: the standing's own words, then its why in the quiet ink. The same line the
 * Fixes view's row says, for the two places a check is read alone: its Needs-you card and its sheet. It says, and offers no
 * press: the press is on the Fixes view.
 *
 * It wraps and is never cut: the why is the part a reader acts on.
 */
export function FixStandingLine({ standing, className }: FixStandingLineProps) {
  const { t } = useTranslation();
  if (standing === null) return null;
  return (
    <p data-fix-standing-line={standing.kind} className={cn('flex min-w-0 items-start gap-1.5 text-[12.5px] leading-[18px] text-secondary-foreground', className)}>
      <Wrench aria-hidden="true" className="mt-[2px] size-3.5 flex-none text-muted-foreground" />
      <span className="sr-only">{t('cerberus.fixes.standingLabel')}</span>
      <span className="min-w-0 [overflow-wrap:anywhere]">
        <span className="font-medium">{standing.words}</span>
        {standing.why !== null && <span className="text-muted-foreground"> · {standing.why}</span>}
      </span>
    </p>
  );
}
