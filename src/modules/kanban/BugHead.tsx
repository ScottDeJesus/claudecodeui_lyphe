import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { HEAD_BAND, HEAD_FRAMED_ROW, HEAD_NAME, HEAD_PRESS, HOLDS_TRAIL, SCREEN_FRAME } from '@/shared/constants';
import { useWayBack } from '@/shared/context/HeadBackContext';
import { Button } from '@/shared/ui';
import { WAY_BACK } from '@/shared/ui/overlayEscape';
import { cn } from '@/shared/utils';

type BugHeadProps = {
  /** The switch between the board's hoop and its list (`HoopViewSwitch`), just before the menu; null where nothing is a hoop. */
  view?: ReactNode;
  /** The way to every other place, the workspace's (`PlacesMenu`), last in the head. */
  menu: ReactNode;
};

/**
 * THE HEAD OF THE BUGS VIEW, as the chat's head is drawn: the way back at the start (to the last place the reader stood on, as every
 * head's goes, `useWayBack`; Escape presses it, `WAY_BACK`; held, it opens the trail of places, `HOLDS_TRAIL`), then what this is: BUGS. At the end the menu to
 * every other place, and before it, on the faces that show the instrument, the switch between its hoop and its list (`view`). The board's
 * picker is not here: it stands under the place strip in KanbanPanel. Nothing
 * else: what the board is doing is its instrument's to say, and everything that sets the board up is behind its core. It is drawn in
 * every screen's head row, kept to the page's frame as Cerberus's is (`HEAD_BAND`, `HEAD_FRAMED_ROW`, `SCREEN_FRAME`): the board's hoop
 * and its dashboard stand in the middle of the window, so at a wide desk its arrow and its menu stand over them, on the same spots as
 * on every page that is read, never at the window's corners.
 *
 * It stands in place of the sidebar, the rail and the phone's strip while the Bugs view is on screen (`WorkspaceMain` and
 * `ProjectSidebarRegion` leave them out). Drawn by the panel (`KanbanPanel`).
 */
export function BugHead({ view = null, menu }: BugHeadProps) {
  const { t } = useTranslation();
  const wayBack = useWayBack();

  return (
    <header data-bug-head="" className={HEAD_BAND}>
      <div className={cn(SCREEN_FRAME, HEAD_FRAMED_ROW)}>
        <Button
          data-bug-head-back=""
          {...WAY_BACK}
          {...HOLDS_TRAIL}
          variant="outline"
          size="icon"
          className={HEAD_PRESS}
          aria-label={wayBack.label}
          title={wayBack.label}
          onClick={wayBack.go}
        >
          <ArrowLeft aria-hidden="true" />
        </Button>
        <div className={`${HEAD_NAME} gap-2.5`}>
          <p className="shrink-0 font-mono text-[10px] font-medium uppercase leading-[14px] tracking-[0.18em] text-muted-foreground">
            {t('kanban.ring.eyebrow', { defaultValue: 'Bugs' })}
          </p>
        </div>
        {view}
        {menu}
      </div>
    </header>
  );
}
