import { useCallback } from 'react';
import type { ReactNode } from 'react';

import { ChatHostFab } from '@/modules/chat-host/ChatHostFab';
import { ChatHostHeader } from '@/modules/chat-host/ChatHostHeader';
import { ChatHostPanel } from '@/modules/chat-host/ChatHostPanel';
import { ChatHostWindow } from '@/modules/chat-host/ChatHostWindow';
import { useChatHost, useChatHostMechanics } from '@/modules/chat-host/context/ChatHostContext';
import { useFloatingPanel } from '@/modules/chat-host/hooks/useFloatingPanel';
import { HeldPage } from '@/shared/ui';

/** The workspace's half of "open in chat page": it routes to the conversation (null when the chat has none yet) once the chat is home. */
type OpenInChatPage = (sessionId: string | null) => void;

/**
 * The panel and its button, in a component of its own so that the anchor, the viewport, the size and the pair's place are read
 * only while the panel exists.
 *
 * FOLDED, THE PANEL IS HELD (`HeldPage`), not taken down: it stays mounted with the chat's node in its body, so the transcript
 * keeps its scroll and the composer its draft, and nothing of it is seen, focused or pressed until the button brings it back.
 */
function FloatingPanel({ header, onOpenInChatPage }: { header: ReactNode; onOpenInChatPage?: () => void }) {
  const { collapse, canPopOut, popOut, folded } = useChatHost();
  const { placement, bodyRef, onResize, onResizeEnd, moveHandle, fabPosition, onFabDragStart, onFabPositionChange } = useFloatingPanel();

  return (
    <>
      <HeldPage held={folded}>
        <ChatHostPanel
          placement={placement}
          header={<ChatHostHeader header={header} onCollapse={collapse} onOpenInChatPage={onOpenInChatPage} onPopOut={canPopOut ? popOut : undefined} moveHandle={moveHandle} />}
          bodyRef={bodyRef}
          onResize={onResize}
          onResizeEnd={onResizeEnd}
        />
      </HeldPage>
      <ChatHostFab position={fabPosition} onDragStart={onFabDragStart} onPositionChange={onFabPositionChange} />
    </>
  );
}

/**
 * Used by project-workspace's WorkspaceFrame, beside the frame and outside its hold, so the chat floats over every page of the
 * app: the host the chat floats in. `header` is the header's session part.
 *
 * It draws the panel and its button while the placement is 'panel', the picture-in-picture window's header while it is 'window',
 * and nothing otherwise. It reads the placement, the window, `collapse` and `readSessionId` (stable verbs), and none of the anchor,
 * so a drag of the button or the header, which moves the anchor many times a second, re-renders the panel beneath it and never
 * this component. "Open in chat page" is built here, once for both hosts, and keeps one identity while the workspace's half does.
 */
export function ChatHostFloating({ header, onOpenInChatPage }: { header: ReactNode; onOpenInChatPage?: OpenInChatPage }) {
  const { placement, pipWindow, collapse } = useChatHost();
  const { readSessionId } = useChatHostMechanics();
  // The session is read before the chat goes home, then the chat comes home by the header's own collapse (the node moves, never
  // remounts, so a draft and a streaming reply carry over), then the workspace routes to it. From the window the move home is its
  // `pagehide`, after this press; the route does not wait for it, and this tab is brought forward to where the chat lands.
  const pressOpenInChatPage = useCallback(() => {
    const sessionId = readSessionId();
    collapse();
    onOpenInChatPage?.(sessionId);
    window.focus();
  }, [readSessionId, collapse, onOpenInChatPage]);
  const openInChatPage = onOpenInChatPage ? pressOpenInChatPage : undefined;
  if (placement === 'panel') return <FloatingPanel header={header} onOpenInChatPage={openInChatPage} />;
  if (placement === 'window' && pipWindow) return <ChatHostWindow pip={pipWindow} header={header} onOpenInChatPage={openInChatPage} />;
  return null;
}
