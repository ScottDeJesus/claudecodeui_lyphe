import { useTranslation } from 'react-i18next';

import type { GinaActState } from '@/modules/daybook-feedback/utils/ginaModel';
import type { GinaAct } from '@/shared/daybook-feedback-types';
import { Banner, Button } from '@/shared/ui';

type ActFootProps = {
  /** Which act this form presses. */
  kind: GinaAct;
  /** The face's act state; it speaks here only while it is this act's. */
  act: GinaActState;
  /** The form holds what the act needs. */
  ready: boolean;
  onCancel: () => void;
};

/**
 * A FORM'S FOOT: what the last press answered, right over the press that answers it, then the press and Cancel.
 *
 * Refused (the house said no and made nothing): in the danger tone, our sentence and the house's own words under it,
 * so he can change what it named and press again. Made but not recorded (the 502): in the warn tone, what was made, by
 * its title, and that pressing again records it, since the act finds what it made and never makes it twice. Running:
 * the press says what it is doing and takes no second press, and the status line announces it.
 *
 * Used by this module's `BugForm`, `FeatureForm` and `AsideForm`.
 */
export function ActFoot({ kind, act, ready, onCancel }: ActFootProps) {
  const { t } = useTranslation();
  const a = 'cerberus.gina.act';
  const mine = act.phase !== 'idle' && act.act === kind ? act : null;
  const running = mine !== null && mine.phase === 'running';
  const press = t(`${a}.press.${kind}`);

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {mine !== null && mine.phase === 'refused' && (
        <div role="alert" data-gina-refused={kind}>
          <Banner tone="danger">
            <p className="text-sm font-medium">{t(`${a}.refused.${kind}`)}</p>
            <p className="mt-0.5 text-xs break-words">{mine.words}</p>
          </Banner>
        </div>
      )}
      {mine !== null && mine.phase === 'unmade' && (
        <div role="alert" data-gina-unmade={kind}>
          <Banner tone="warn">
            <p className="text-sm font-medium">{t(`${a}.unmade.${kind}`, { title: mine.made.title ?? '' })}</p>
            <p className="mt-0.5 text-xs">{t(`${a}.again`, { press })}</p>
          </Banner>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2.5">
        <Button type="submit" className="h-10 max-md:h-11" disabled={running || !ready} data-gina-press={kind}>
          {running ? t(`${a}.running.${kind}`) : press}
        </Button>
        <Button type="button" variant="outline" className="h-10 max-md:h-11" disabled={running} onClick={onCancel} data-gina-cancel>
          {t(`${a}.cancel`)}
        </Button>
        <span className="sr-only" role="status">{running ? t(`${a}.running.${kind}`) : ''}</span>
      </div>
    </div>
  );
}
