import { useCallback } from 'react';

import { useProjectSidebarState } from '@/modules/project-workspace/context/ProjectsStateContext';
import { SessionsBoard } from '@/modules/sidebar';
import { useStationDoors } from '@/shared/context/StationLayerContext';
import type { Project, RecentConversationListItem } from '@/shared/types';

/**
 * THE OTHER CHATS AS A LIST, in the column beside an open chat: the sessions home's own board in its `column` view (`SessionsBoard`),
 * with everything the home's has. Each chat is a small mark of its state, its title whole, a short age, its state in words while it
 * works or waits and a dot for each helper; its pin on the folder's thread and its menu (Rename, Pin, Move to folder, Close, Delete
 * permanently) under a pointer; each folder its count and its menu; and at the list's top New chat, New folder and Closed as their
 * marks alone. The open chat (`sessionId`) is marked. A press opens a chat here; a chat closed or deleted is let go of by the
 * workspace when it was the one open, as from the home.
 *
 * It reads the sidebar's state for the workspace's projects and the two presses the home hands its board. That state is rebuilt on
 * every session change, so this is drawn only while the column shows its list, and nothing over it reads that state.
 *
 * Used by `ChatDesk`, in the column's list.
 */
export function ChatDeskList({ sessionId }: { sessionId: string | null }) {
  const doors = useStationDoors();
  const { projects, onNewSession, onSessionDelete } = useProjectSidebarState().sidebarSharedProps;
  const openChat = useCallback((chat: RecentConversationListItem) => doors.openChatInWorkspace(chat.sessionId), [doors]);
  // The workspace's own New chat: its new-chat screen, in the project the list starts chats in.
  const newChat = useCallback((project: Project) => {
    onNewSession(project);
    doors.navigate('/');
  }, [onNewSession, doors]);
  return <SessionsBoard projects={projects} enabled onOpenChat={openChat} onNewChat={newChat} onSessionRemoved={onSessionDelete} view="column" current={sessionId} />;
}
