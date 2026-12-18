import { useTranslation } from 'react-i18next';

import { Button } from '@/shared/ui';

/**
 * Used by the dispatcher module's `DispatchArcControls`: the epic deck's "Build in one session", drawn while at least one of the epic's
 * features would be moved (`arc.single_build.movable`: cut into steps, none started, on Claude, not already one session). The press runs
 * `dispatcher single <arc> --by app:card` through the arc's verb route: every feature the plan card's press would accept is moved in one write,
 * and each builds in its own new session in the epic's order, a feature starting only when every feature it consumes is done. The title says
 * how many it moves and how they run (`width`: one at a time at 1, otherwise up to that many at a time). Nothing optimistic: the deck's readout
 * (`ArcSingleBuild`) shows what is building, what is next and what was left as it was from the next frame, and a refusal is the toast every verb
 * of the deck speaks through.
 *
 * Handles: `data-dispatch-arc-one-session` on the press, `data-movable` its count.
 */
export function ArcOneSessionPress({ movable, width, busy, onPress }: { movable: number; width: number; busy: boolean; onPress: () => void }) {
  const { t } = useTranslation();
  const title = width > 1
    ? t('dispatcher.oneSession.arcPressTitleWide', { count: movable, width })
    : t('dispatcher.oneSession.arcPressTitle', { count: movable });
  return (
    <Button type="button" variant="secondary" size="sm" className="h-8 finger:h-11" disabled={busy}
      title={title} onClick={onPress} data-dispatch-arc-one-session data-movable={movable}>
      {t('dispatcher.oneSession.press')}
    </Button>
  );
}
