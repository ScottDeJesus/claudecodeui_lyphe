import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { AppPane } from '@/modules/app-switcher/AppPane';
import { useAppSwitcher } from '@/modules/app-switcher/context/AppSwitcherContext';
import type { AppEntry } from '@/shared/app-types';
import { HEAD_NAME, HEAD_ROW } from '@/shared/constants';
import type { PaneSlot } from '@/shared/types';
import { SplitPane } from '@/shared/ui';
import { cn } from '@/shared/utils';

/** An app on screen: the registry row, its resolved url, and the nonce its frame is keyed on. */
type PaneApp = { app: AppEntry; src: string; reloadNonce: number };

/**
 * What the layer draws, as SplitPane takes it. A lone application sits in the LEFT slot, because
 * `SplitPane` draws its left child whether or not there is a right one — and the provider keeps it
 * there (`loneAppOnTheLeft`), so the half that is drawn and the half the state names are one half.
 * `right` is non-null only with dual screen on AND two apps chosen, which is what keeps the divider
 * off a split that has nothing on one side of it.
 */
type PaneApps = { left: PaneApp | null; right: PaneApp | null };

type AppSwitcherLayerProps = {
  /**
   * The way to every place (project-workspace's `PlacesMenu`), handed in on a phone, where no rail stands beside the layer. With it
   * the layer draws a head; null, at a desk, it draws none.
   */
  menu?: ReactNode;
};

/**
 * The open applications, over the MAIN REGION only.
 *
 * Mounted by the project-workspace shell as the last child of the main-region wrapper, which is
 * `relative` for it. At a desk it never covers the places rail (`PlacesRail`), which stands beside the frame and is
 * the way back to every place, so CloudCLI stays the shell while an application is up. The workspace underneath keeps
 * running — a streaming chat keeps streaming — because this is a layer over it, not a route.
 *
 * `z-40` sits over everything the main region draws (its sticky rows are z-10 and z-20), every page's head included.
 *
 * ON A PHONE THE LAYER HAS A HEAD OF ITS OWN. No rail stands beside it there, and the page's head, with the menu's press, is under
 * it. Handed that press (`menu`), the layer draws every head's row (`HEAD_ROW`) over its panes: the press at its start, on the spot
 * it has on every page, then the name of what is up. The press brings the places out as a drawer, whose foot carries Close app,
 * Reload app and Open in tab, so the layer draws no control of an application itself. The row takes its height from the panes and
 * covers nothing an application draws. At a desk `menu` is null and no head is drawn: the rail's own head is the press.
 */
export function AppSwitcherLayer({ menu = null }: AppSwitcherLayerProps) {
  const { t } = useTranslation();
  const { apps, panes, dual, ratio, setRatio } = useAppSwitcher();

  // A side's app: the registry row (for the frame's title) and the url the open site resolved. A row
  // the registry no longer holds reads as nothing at all — framing an address this app cannot name
  // would be a pane with no title and no way to say what is in it.
  function paneOf(slot: PaneSlot): PaneApp | null {
    if (slot.appId === null || slot.src === null) return null;
    const app = apps.find((entry) => entry.id === slot.appId);
    return app ? { app, src: slot.src, reloadNonce: slot.reloadNonce } : null;
  }

  const left = paneOf(panes.left);
  const right = dual ? paneOf(panes.right) : null;
  const paneApps: PaneApps = {
    // The left slot, or — for a state no action can leave behind, since the provider moves a survivor
    // left — the right slot's app filling rather than vanishing. One application up always fills the
    // layer, and the divider stands only when BOTH sides hold one, so a split can never be one
    // application drawn twice.
    left: left ?? right,
    right: left ? right : null,
  };

  // Nothing up: nothing drawn, and the workspace is exactly as it was.
  if (paneApps.left === null) return null;

  // What is up, by name: one application, or the two of a split, left then right.
  const names = paneApps.right ? `${paneApps.left.app.name} · ${paneApps.right.app.name}` : paneApps.left.app.name;

  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-background">
      {menu !== null && (
        // Over the panes: under a finger the press's catch reaches 4 px below this row (`HEAD_PRESS`), and a pane drawn after it
        // would take them. Nothing drawn is over a pane.
        <header data-app-head="" className={cn(HEAD_ROW, 'relative z-10 border-b border-border/60 bg-background')}>
          {menu}
          <div className={HEAD_NAME}>
            <h1 className="min-w-0 truncate text-xl font-normal leading-6 text-foreground finger:text-sm" title={names}>{names}</h1>
          </div>
        </header>
      )}
      <div className="flex min-h-0 flex-1">
        <SplitPane
          ratio={ratio}
          onRatioChange={setRatio}
          left={
            <AppPane
              key={`${paneApps.left.app.id}:${paneApps.left.reloadNonce}`}
              src={paneApps.left.src}
              title={paneApps.left.app.name}
              side="left"
            />
          }
          right={
            paneApps.right ? (
              <AppPane
                key={`${paneApps.right.app.id}:${paneApps.right.reloadNonce}`}
                src={paneApps.right.src}
                title={paneApps.right.app.name}
                side="right"
              />
            ) : null
          }
          dividerLabel={t('applications.divider')}
        />
      </div>
    </div>
  );
}
