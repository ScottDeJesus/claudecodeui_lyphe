import '@/modules/project-workspace/places/places.css';

import { Menu } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { usePlaces } from '@/modules/project-workspace/context/PlacesContext';
import { HEAD_PRESS } from '@/shared/constants';
import { Button } from '@/shared/ui';
import { cn } from '@/shared/utils';

/**
 * THE MENU'S PRESS: the one way to the navigation from a page, a hamburger at the START of every head (it orders itself first in its
 * row, before the way back). The navigation is the rail (`PlacesRail`) and nothing else: this press shows it where it is not showing.
 * - At a desk it draws nothing: the rail's own head carries the press, on one spot whether the rail is showing or hidden.
 * - On a phone it brings the rail out as a drawer; the same press at the drawer's head puts it away.
 * What waits elsewhere is a bead at its corner (the accent for a word owed, green for finished work unseen), said as its description.
 *
 * Drawn by this module's `ScreenHead` and `ChatHead`, the Bugs head (handed in by `WorkspaceMain`), `PlacesCorner` (the station) and
 * `home/WorkspaceHome` (the home's head).
 */
export function PlacesMenu() {
  const { t } = useTranslation();
  const { menuMark, rail, showRail } = usePlaces();
  const markId = useId();
  // While the rail stands, its own head carries this press, and no page draws a second one.
  if (rail) return null;

  return (
    <Button
      data-places-menu=""
      data-mark={menuMark?.kind}
      variant="outline"
      size="icon"
      className={cn(HEAD_PRESS, 'order-first')}
      aria-label={t('places.menu')}
      aria-describedby={menuMark === null ? undefined : markId}
      title={t('places.menu')}
      aria-haspopup="menu"
      onClick={showRail}
    >
      <Menu aria-hidden="true" />
      {menuMark !== null && <span className="places-burger-bead" data-mark={menuMark.kind} aria-hidden="true" />}
      {menuMark !== null && <span id={markId} hidden>{menuMark.words}</span>}
    </Button>
  );
}
