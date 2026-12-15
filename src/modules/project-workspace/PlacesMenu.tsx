import '@/modules/project-workspace/places/places.css';

import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { usePlaces } from '@/modules/project-workspace/context/PlacesContext';
import { PlacesDial } from '@/modules/project-workspace/places/PlacesDial';
import { HEAD_PRESS } from '@/shared/constants';
import { cn } from '@/shared/utils';
import { useAutopilot } from '@/shared/hooks/useAutopilot';

/**
 * THE MENU'S PRESS: the one way to the navigation from a page, the dial (`PlacesDial`) at the START of every head (it orders itself first in its
 * row, before the way back). The navigation is the rail (`PlacesRail`) and nothing else: this press shows it where it is not showing.
 * - At a desk it draws nothing: the rail's own head carries the press, on one spot whether the rail is showing or hidden.
 * - On a phone it brings the rail out as a drawer; the same press at the drawer's head puts it away.
 * What waits elsewhere is a bead on the dial at that place's bearing (the accent for a word owed, green for finished work unseen), said as
 * its description.
 *
 * Drawn by this module's `ScreenHead` and `ChatHead`, the Bugs head (handed in by `WorkspaceMain`), `PlacesCorner` (the station),
 * `home/WorkspaceHome` (the home's head), the floating chat's phone strip (`WorkspaceHeader`) and the head of an open application
 * (handed to the app-switcher's `AppSwitcherLayer` by `WorkspaceFrame`).
 */
export function PlacesMenu() {
  // The master off is the dial's first word: nothing runs by itself, whatever is still finishing.
  const autopilotOff = useAutopilot().picture?.master === false;
  const { t } = useTranslation();
  const { places, seats, waiting, menuMark, pulse, rail, showRail } = usePlaces();
  const markId = useId();
  // While the rail stands, its own head carries this press, and no page draws a second one.
  if (rail) return null;

  return (
    <button
      type="button"
      data-places-menu=""
      data-mark={menuMark?.kind}
      data-autopilot={autopilotOff ? 'off' : pulse.landed ?? (pulse.working ? 'working' : undefined)}
      className={cn('places-menu order-first', HEAD_PRESS)}
      aria-label={t('places.menu')}
      aria-describedby={menuMark === null ? undefined : markId}
      title={t('places.menu')}
      aria-haspopup="menu"
      onClick={showRail}
    >
      <PlacesDial places={places} seats={seats} waiting={waiting} />
      {menuMark !== null && <span id={markId} hidden>{menuMark.words}</span>}
    </button>
  );
}
