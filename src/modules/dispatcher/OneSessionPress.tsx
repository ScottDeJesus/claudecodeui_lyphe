import { useTranslation } from 'react-i18next';

import { useDispatcherVerbs } from '@/modules/dispatcher/hooks/useDispatcherVerbs';
import { Button } from '@/shared/ui';

/**
 * Used by the dispatcher module's `PlanControls`: the plan card's "Build in one session", drawn on a feature already cut
 * into steps, none of them started, that builds on Claude (`offersOneSession` there decides when). The press runs
 * `dispatcher single <plan> --by app:card` through the plan's own verb route, as Override does: the steps are replaced by
 * one session's; an approved feature keeps its approval and its place in the queue, and one not yet approved is accepted
 * by the press (the operator's ruling, 2026-12-17). Nothing optimistic: the card redraws as the single-session card
 * (its tag and four gates) from the next frame, and a refusal is the toast every verb of the card speaks through,
 * in the dispatcher's own sentence.
 *
 * Handles: `data-dispatcher-one-session` on the press.
 */
export function OneSessionPress({ name }: { name: string }) {
  const { t } = useTranslation();
  const { single, busy } = useDispatcherVerbs(name, 'plan');
  return (
    <Button type="button" variant="secondary" size="sm" className="h-8 finger:h-11" disabled={busy !== null}
      title={t('dispatcher.oneSession.pressTitle')} onClick={() => void single()} data-dispatcher-one-session>
      {t('dispatcher.oneSession.press')}
    </Button>
  );
}
