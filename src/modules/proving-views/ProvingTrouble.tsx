import { RotateCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { AffectedAreasTrouble } from '@/shared/types';
import { Banner, Button, IconWord } from '@/shared/ui';

type ProvingTroubleProps = {
  /** Why the read brought no answer: the three proving lanes ride the forwarder the Tours and Bulletins lanes ride, and fail the same five ways. */
  trouble: AffectedAreasTrouble;
  /** What the read was of, as the i18n context that names a missing or failed one (`codexQueue`: "The review queue could not be read"). */
  subject: string;
  onRetry: () => void;
};

/**
 * What a view of the Proving face draws where its read brought no answer: the warn banner with Try again, in the shape of
 * the Bulletins view's `BulletinsTrouble`, saying the cause in the lane's words and what follows from it on a second line.
 * A failed read is never drawn as an empty list.
 *
 * Warn, not danger: nothing was refused by a person. The wrapper is an alert, heard when it mounts.
 *
 * Used by the proving-views module's Bulletin compare, Codex review and Shadow scoreboard screens.
 */
export function ProvingTrouble({ trouble, subject, onRetry }: ProvingTroubleProps) {
  const { t } = useTranslation();
  return (
    <div role="alert">
      <Banner
        tone="warn"
        action={(
          <Button variant="tonal" size="sm" className="h-8 flex-none px-2.5 text-xs max-md:h-11 finger:size-11 finger:px-0" aria-label={t('cerberus.provingViews.trouble.retry')} title={t('cerberus.provingViews.trouble.retry')} onClick={onRetry}>
            <IconWord icon={RotateCw} word={t('cerberus.provingViews.trouble.retry')} />
          </Button>
        )}
      >
        <p className="text-sm font-medium">{t(`cerberus.provingViews.trouble.${trouble}`, { context: subject })}</p>
        <p className="mt-0.5 text-xs">{t(`cerberus.provingViews.trouble.${trouble}Detail`, { context: subject })}</p>
      </Banner>
    </div>
  );
}
