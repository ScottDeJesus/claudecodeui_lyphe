import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { PlacesMenu } from '@/modules/project-workspace/PlacesMenu';
import { SessionFollowupsSwitch, SessionPanelSwitch, useSessionPanelBack } from '@/modules/session-panel';
import { HEAD_NAME, HEAD_PRESS, HEAD_ROW, HOLDS_TRAIL } from '@/shared/constants';
import { useWayBack } from '@/shared/context/HeadBackContext';
import type { Project, ProjectSession } from '@/shared/types';
import { Button } from '@/shared/ui';
import { WAY_BACK } from '@/shared/ui/overlayEscape';
import { cn, getSessionTitle } from '@/shared/utils';

type ChatHeadProps = {
  /** The project the open chat belongs to; null before one is chosen. */
  selectedProject: Project | null;
  /** The open chat; null on a chat not yet begun. */
  selectedSession: ProjectSession | null;
  /** What a chat not yet begun is called. */
  newSessionLabel: string;
};

/**
 * THE HEAD OF A CHAT: the way back and what this is. A back arrow at the start goes back to the last place the reader stood on, as
 * every head's does (`useWayBack`): the screen, the page or the chat he came from, one more step back with each press, and the
 * sessions home when there is nothing behind. WHILE THE CHAT'S PANEL IS OPEN it puts the panel away first (`useSessionPanelBack`),
 * named for the chat it stays in, and only the next press leaves. ESCAPE PRESSES IT (`WAY_BACK`): the key is the way back out of a chat, and no longer
 * stops its turn, which the core's own Stop does. HELD, it opens the trail (`HOLDS_TRAIL`): every place the reader has been, any of
 * them one press away. Beside it, the word Chat with the project's name, and the chat's own title under them. At the end, where the
 * chat has them: the toggle for its next steps (`SessionFollowupsSwitch`) and the toggle for its panel (`SessionPanelSwitch`); and
 * always, last, the menu to every other place (`PlacesMenu`), which draws nothing while the places' rail stands. Nothing else: what
 * the chat is doing is its core's to say (`ChatCore`), and everything that sets the chat up is behind that core.
 *
 * IT IS THE HEAD OF THE CHAT'S OWN SURFACE (`ChatDesk`'s `head`): at a desk it is the top of the surface the chat stands on beside
 * the column, over the chat and its panel alike, with the surface's hairline under it (`chatDesk.css`), and the column beside it
 * runs from the window's top. With no column (a narrow window, a phone) it is the top of the screen, the window's width.
 * `pwa-header-safe` keeps it clear of a phone's status bar. Under a finger it is one line: the words side by side, the title in the
 * small size, the arrow and the menu drawn 28 px and still caught at 44 (`HEAD_PRESS`).
 *
 * Drawn by `WorkspaceMain`, handed to the chat's pane (`ChatDesk`).
 */
export default function ChatHead({ selectedProject, selectedSession, newSessionLabel }: ChatHeadProps) {
  const { t } = useTranslation();
  const wayBack = useWayBack();
  const title = selectedSession ? getSessionTitle(selectedSession) : newSessionLabel;
  // An open panel is put away first, as the station's is: the arrow then names the chat it stays in, and the next press leaves it.
  const closePanel = useSessionPanelBack();
  const backLabel = closePanel === null ? wayBack.label : title;
  const goBack = closePanel ?? wayBack.go;

  return (
    <header
      data-chat-head=""
      // Over the transcript's own layers: under a finger the way back's catch reaches 4 px below the head (`HEAD_PRESS`), and a
      // press scrolled there (a file chip, which is positioned under a finger) would otherwise take that strip of it.
      className={cn(HEAD_ROW, 'relative z-10')}
    >
      <Button
        data-chat-head-back=""
        {...WAY_BACK}
        {...HOLDS_TRAIL}
        variant="outline"
        size="icon"
        className={HEAD_PRESS}
        aria-label={backLabel}
        title={backLabel}
        onClick={goBack}
      >
        <ArrowLeft aria-hidden="true" />
      </Button>
      {/* `min-w-0` on the flex child is what lets `truncate` work: without it a long title pushes the row wider than a phone. The
          eyebrow and the title fill the press's height together at a desk (12 and 24 px). */}
      <div className={HEAD_NAME}>
        <div className="min-w-0 finger:flex finger:items-baseline finger:gap-2">
          <p className="truncate font-mono text-[10px] font-medium uppercase leading-3 tracking-[0.18em] text-muted-foreground finger:max-w-[40%] finger:shrink-0">
            {[t('chatHead.chat', { defaultValue: 'Chat' }), selectedProject?.displayName].filter(Boolean).join(' · ')}
          </p>
          <h1 className="truncate text-xl font-normal leading-6 text-foreground finger:min-w-0 finger:text-sm" title={title}>{title}</h1>
        </div>
      </div>
      {/* The chat's next steps, shown and put away from here; with none this draws nothing. */}
      <SessionFollowupsSwitch />
      {/* The chat's panel is opened and put away from here; with no panel this draws nothing. */}
      <SessionPanelSwitch />
      {/* The way to every other place, last in the head: the same menu at the same end as on every page's head. */}
      <PlacesMenu />
    </header>
  );
}
