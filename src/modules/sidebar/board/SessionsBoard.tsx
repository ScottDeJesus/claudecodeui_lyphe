import { useCallback, useMemo, useState } from 'react';
import { Archive, FolderPlus, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { BoardChatRow } from '@/modules/sidebar/board/BoardChatRow';
import { ClosedChatsDialog } from '@/modules/sidebar/board/ClosedChatsDialog';
import { BoardFolder } from '@/modules/sidebar/board/BoardFolder';
import { useBoardCarry } from '@/modules/sidebar/hooks/useBoardCarry';
import { useMinuteTick } from '@/modules/sidebar/hooks/useMinuteTick';
import { useSimpleChatFolders } from '@/modules/sidebar/hooks/useSimpleChatFolders';
import { useSimpleChatList } from '@/modules/sidebar/hooks/useSimpleChatList';
import { useSimpleChatProject } from '@/modules/sidebar/hooks/useSimpleChatProject';
import { useSimpleChatRemove } from '@/modules/sidebar/hooks/useSimpleChatRemove';
import { subagentDots } from '@/modules/sidebar/utils/simpleChatMarks';
import SidebarSimpleDeleteDialog from '@/modules/sidebar/SidebarSimpleDeleteDialog';
import SidebarSimpleFolderPicker from '@/modules/sidebar/SidebarSimpleFolderPicker';
import SidebarSimpleHighlightPicker from '@/modules/sidebar/SidebarSimpleHighlightPicker';
import SidebarSimpleStopDialog from '@/modules/sidebar/SidebarSimpleStopDialog';
import { api } from '@/shared/api';
import { useSessionHostLiveSet } from '@/shared/context/SessionHostLivenessContext';
import { useAwaitingInputSessionIdSet, useBusySessionIdSet, useSubagentRunningSessionIdSet } from '@/shared/context/SessionProtectionContext';
import { useSubagentModelsBySession } from '@/shared/context/subagentModelsContext';
import { useCoreMaterials } from '@/shared/hooks/useCoreMaterials';
import { projectNameHints } from '@/shared/projectNameHints';
import type { Project, RecentConversationListItem, SessionsBoardView } from '@/shared/types';
import { Button, ConfirmDialog, EmptyState, Spinner } from '@/shared/ui';

/**
 * A press of the board's starts row (New chat, New folder, Closed): its mark and its word at a desk and its mark alone under a finger
 * (`worded`), or its mark alone at every width (`mark`), as in the narrow column beside an open chat. The word stays its name and title.
 */
const START_PRESS = { worded: 'finger:h-11 finger:w-11 finger:px-0', mark: 'w-9 px-0 finger:h-11 finger:w-11' } as const;
const START_WORD = { worded: 'finger:hidden', mark: 'hidden' } as const;

type SessionsBoardProps = {
  /** The workspace's projects: what names a chat's project apart from another of its name, and where a new chat starts. */
  projects: Project[];
  /** False until the board's page has been on screen once: until then no page of the feed is read and no socket subscription is held. */
  enabled: boolean;
  /** A chat was pressed: its page shows it. */
  onOpenChat: (chat: RecentConversationListItem) => void;
  /** New chat: the workspace's new-chat screen, in the project the simple list starts chats in. */
  onNewChat: (project: Project) => void;
  /** A chat was closed or deleted from the board, so the workspace lets go of it if it was the one open. */
  onSessionRemoved: (sessionId: string) => void;
  /** The folders side by side (the board), or one under another with a row per chat (the list); the board where none is said. */
  view?: SessionsBoardView;
  /** The chat open beside the board, by id: its row is marked. Said by the column beside an open chat; left off on the home. */
  current?: string | null;
};

/**
 * THE SIMPLE CHAT LIST AS A BOARD: every chat started from the list, laid out by folder, a column per folder and one for the chats in none, each chat a
 * tile that shows its state by how it stands (`SessionTile`). It is the sidebar's list (`SidebarSimpleList`) in another form and nothing else: the same feed
 * (`useSimpleChatList`, a second copy of its rows, kept on the same frames), the same folder verbs (`useSimpleChatFolders`), the same disposals with their
 * questions (`useSimpleChatRemove`, the stop and delete dialogs), the same pin write and the same rename. What a press does here it does there.
 *
 * CARRIED BY HAND, as on the list (`useBoardCarry`, the list's carry for columns side by side, feeding the same one write): a chat by its row, to a
 * place before or after a chat in any column, into a folder that holds none, or out of every folder; a folder by its name, with its whole column, to
 * either side of another folder. Where it would land is a line in the accent. While a chat from a folder is in the hand and no chat is outside one, the
 * "No folder" column is drawn empty, so there is somewhere to carry it out to. "Move to folder…" in a chat's menu still does it without a carry.
 *
 * WHAT THE BOARD LEAVES TO THE LIST: folding a folder (a column has no fold), and a chat's icon (the tile stands where the icon does).
 *
 * THE ORDER is the feed's: folders in the order the list draws them, each folder's chats in its own order, and the chats in no folder gathered, in their
 * order, in one last column.
 *
 * AS A LIST (`view`), the compact view, the same folders stand one under another, each headed by its name and its count on a hairline, and
 * each chat is one line across the page with no tile: its title, its state in words (always written, where the board waits for a pointer)
 * with a dot for each helper at work, its project, and how long since it last moved (drawn again each minute). Every press, verb and
 * carry is the board's; a folder is carried up or down instead of left or right.
 *
 * ITS OWN PRESSES, New chat, New folder and Closed, stand at its top, over the first folder and in line with the folders' names (on the
 * home, under the roadmap's circle): in both forms and whatever the feed answers, so none waits past the last folder. Only Load more,
 * which carries on from the last row, stands at the foot.
 *
 * Exported through the sidebar barrel for project-workspace's sessions home (`WorkspaceHome`), which hands it the workspace's projects and its three presses.
 */
export function SessionsBoard({ projects, enabled, onOpenChat, onNewChat, onSessionRemoved, view = 'board', current = null }: SessionsBoardProps) {
  const { t } = useTranslation(['sidebar', 'common']);
  const busySessionIds = useBusySessionIdSet();
  const awaitingInputSessionIds = useAwaitingInputSessionIdSet();
  const subagentRunningSessionIds = useSubagentRunningSessionIdSet();
  const subagentModels = useSubagentModelsBySession();
  // A helper's dot wears its model's core.
  const { materialOf } = useCoreMaterials();
  const liveHostSessionIds = useSessionHostLiveSet();

  const [closedOpen, setClosedOpen] = useState(false);
  // Drawn again each minute while a list, so the ages its rows write stay true.
  useMinuteTick(view !== 'board');

  // No chat is open on the board, so the feed is asked to keep none in view.
  const { items, hasMore, isLoading, hasError, reload, loadMore, patchLocal, patchFolderLocal, removeLocal, moveLocal } = useSimpleChatList(null, enabled);

  const handleClosed = useCallback((sessionId: string) => {
    removeLocal(sessionId);
    onSessionRemoved(sessionId);
  }, [removeLocal, onSessionRemoved]);
  const { pendingStop, pendingDelete, failedSessionId, remove, confirmStop, cancelStop, confirmDelete, cancelDelete } = useSimpleChatRemove({ onClosed: handleClosed });

  const newChatProject = useSimpleChatProject(projects);
  const projectHints = useMemo(() => projectNameHints(projects), [projects]);

  // The list's own rename: the title shows at once, and a write the server refused puts it back.
  const handleRename = useCallback(async (chat: RecentConversationListItem, title: string) => {
    patchLocal(chat.sessionId, { sessionTitle: title });
    try {
      const response = await api.renameSession(chat.sessionId, title);
      if (!response.ok) throw new Error(`renameSession answered HTTP ${response.status}`);
    } catch (error) {
      console.error('[SessionsBoard] Failed to rename the chat:', error);
      patchLocal(chat.sessionId, { sessionTitle: chat.sessionTitle });
    }
  }, [patchLocal]);

  // The list's own pin: the mark shows at once, the server's `session_upserted` re-read confirms it, and a refused write puts the mark back.
  const handleTogglePin = useCallback(async (chat: RecentConversationListItem) => {
    const next = !chat.pinned;
    patchLocal(chat.sessionId, { pinned: next });
    try {
      const response = await api.setSessionPinned(chat.sessionId, next);
      if (!response.ok) throw new Error(`setSessionPinned answered HTTP ${response.status}`);
    } catch (error) {
      console.error('[SessionsBoard] Failed to pin or unpin the chat:', error);
      patchLocal(chat.sessionId, { pinned: chat.pinned });
    }
  }, [patchLocal]);

  // The chat whose colour picker is open, null when none is. A pick shows at once; a refused write puts the old colour back.
  const [highlightTarget, setHighlightTarget] = useState<RecentConversationListItem | null>(null);
  const handlePickHighlight = useCallback(async (highlight: string | null) => {
    const target = highlightTarget;
    if (!target) return;
    setHighlightTarget(null);
    patchLocal(target.sessionId, { highlight });
    try {
      const response = await api.setSessionHighlight(target.sessionId, highlight);
      if (!response.ok) throw new Error(`setSessionHighlight answered HTTP ${response.status}`);
    } catch (error) {
      console.error('[SessionsBoard] Failed to set the chat highlight:', error);
      patchLocal(target.sessionId, { highlight: target.highlight ?? null });
    }
  }, [highlightTarget, patchLocal]);

  const {
    freshFolderId, onFreshShown, pickerChat, pickerFolderId, pendingDeleteFolder, createFolder, renameFolder, requestDelete,
    openFolderPicker, closeFolderPicker, moveToFolder, move, confirmDelete: confirmFolderDelete, cancelDelete: cancelFolderDelete,
  } = useSimpleChatFolders({ items, reload, patchFolderLocal, moveLocal, t });

  // The carry, feeding the folder hook's own `move`: a drop and a "Move to folder…" are one write.
  const { dragging, dropTarget, dragProps, boardRef } = useBoardCarry({ items, onMove: move });
  // Where the thing in the hand would land, as each row and column reads it.
  const rowTarget = dropTarget !== null && dropTarget.at === 'row' ? dropTarget : null;

  const folders = items.flatMap((item) => (item.kind === 'folder' ? [item.folder] : []));
  const loose = items.flatMap((item) => (item.kind === 'chat' ? [item.chat] : []));
  // The list writes each chat's project only while they are not all in one: a column saying the same word on every row says nothing.
  const manyProjects = new Set([...folders.flatMap((folder) => folder.chats), ...loose].map((chat) => chat.projectId ?? chat.projectDisplayName)).size > 1;

  // The list view reads newest first; the board keeps the dragged order.
  const when = (chat: RecentConversationListItem) => Date.parse(chat.lastActivity ?? '') || 0;
  const inOrder = (chats: RecentConversationListItem[]) => (view !== 'board' ? [...chats].sort((a, b) => when(b) - when(a)) : chats);

  const chatRow = (chat: RecentConversationListItem) => (
    <BoardChatRow
      key={chat.sessionId}
      row={chat}
      isRunning={busySessionIds.has(chat.sessionId)}
      isAwaitingInput={awaitingInputSessionIds.has(chat.sessionId)}
      isSubagentRunning={subagentRunningSessionIds.has(chat.sessionId)}
      subagents={subagentDots(subagentRunningSessionIds.has(chat.sessionId), subagentModels.get(chat.sessionId), materialOf)}
      // Only a Claude chat can have a session host, so only one can be asleep, and none is until the server's first census has arrived.
      isAsleep={liveHostSessionIds !== null && chat.provider === 'claude' && !liveHostSessionIds.has(chat.sessionId)}
      isRemoveFailed={failedSessionId === chat.sessionId}
      projectNameHint={(chat.projectId && projectHints.get(chat.projectId)) || null}
      onSelect={() => onOpenChat(chat)}
      onClose={() => remove(chat, 'close')}
      onTogglePin={() => void handleTogglePin(chat)}
      onChooseHighlight={() => setHighlightTarget(chat)}
      onDelete={() => remove(chat, 'delete')}
      onRename={(title) => void handleRename(chat, title)}
      // A board with no folder offers no way into one.
      onMoveToFolder={folders.length === 0 ? null : () => openFolderPicker(chat)}
      dragProps={dragProps}
      isDragging={dragging !== null && dragging.kind === 'chat' && dragging.id === chat.sessionId}
      dropEdge={rowTarget !== null && rowTarget.item.kind === 'chat' && rowTarget.item.id === chat.sessionId ? rowTarget.edge : null}
      layout={view}
      isCurrent={current !== null && current === chat.sessionId}
      showProject={manyProjects}
      t={t}
    />
  );

  // The two ways something new starts, and the way back to a closed chat, at the board's top, in line with the folders' names (their
  // heads stand 13 px in): each a button with its mark and its word; under a finger, the mark alone.
  const starts = (
    <div data-board-starts className="flex flex-wrap gap-2 pl-[13px]">
      <Button
        data-board-new-chat
        variant="outline"
        size="sm"
        className={START_PRESS[view === 'column' ? 'mark' : 'worded']}
        disabled={!newChatProject}
        aria-label={t('simpleList.newChat')}
        title={t('simpleList.newChat')}
        onClick={() => newChatProject && onNewChat(newChatProject)}
      >
        <Plus aria-hidden="true" />
        <span className={START_WORD[view === 'column' ? 'mark' : 'worded']}>{t('simpleList.newChat')}</span>
      </Button>
      <Button
        data-board-new-folder
        variant="outline"
        size="sm"
        className={START_PRESS[view === 'column' ? 'mark' : 'worded']}
        aria-label={t('simpleList.newFolder')}
        title={t('simpleList.newFolder')}
        onClick={() => void createFolder()}
      >
        <FolderPlus aria-hidden="true" />
        <span className={START_WORD[view === 'column' ? 'mark' : 'worded']}>{t('simpleList.newFolder')}</span>
      </Button>
      <Button
        data-board-closed
        variant="outline"
        size="sm"
        className={START_PRESS[view === 'column' ? 'mark' : 'worded']}
        aria-label={t('search.modeClosed')}
        title={t('search.modeClosed')}
        onClick={() => setClosedOpen(true)}
      >
        <Archive aria-hidden="true" />
        <span className={START_WORD[view === 'column' ? 'mark' : 'worded']}>{t('search.modeClosed')}</span>
      </Button>
    </div>
  );

  return (
    <div ref={boardRef} data-sessions-board data-board-view={view} data-board-carrying={dragging?.kind} className="mx-auto flex w-full min-w-0 max-w-[1180px] flex-col gap-7">
      {/* First, whatever the feed's state: a new chat or folder, or a closed chat, never waits on the board's rows. */}
      {starts}
      {hasError && items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-10 text-sm text-muted-foreground">
          {t('recent.loadFailed', 'Could not load recent conversations')}
          <Button variant="outline" size="sm" onClick={() => void reload()}>{t('buttons.retry', { ns: 'common', defaultValue: 'Try again' })}</Button>
        </div>
      ) : isLoading && items.length === 0 ? (
        <div className="grid place-items-center py-16"><Spinner size={32} /></div>
      ) : items.length === 0 ? (
        <div data-board-empty className="flex flex-col items-center py-10">
          <EmptyState title={t('board.empty')} />
        </div>
      ) : (
        <>
          <div className={view !== 'board' ? (view === 'column' ? 'flex flex-col gap-3' : 'flex flex-col gap-6') : 'grid items-start gap-x-8 gap-y-7 [grid-template-columns:repeat(auto-fill,minmax(min(100%,232px),1fr))]'}>
            {folders.map((folder) => (
              <BoardFolder
                key={folder.folderId}
                folder={folder}
                isFresh={folder.folderId === freshFolderId}
                onFreshShown={onFreshShown}
                onRename={(name) => renameFolder(folder.folderId, name)}
                onDelete={() => requestDelete(folder)}
                dragProps={dragProps}
                isDragging={dragging !== null && dragging.kind === 'folder' && dragging.id === folder.folderId}
                dropInto={dropTarget !== null && dropTarget.at === 'into' && dropTarget.folderId === folder.folderId}
                dropSide={rowTarget !== null && rowTarget.item.kind === 'folder' && rowTarget.item.id === folder.folderId ? rowTarget.edge : null}
                layout={view}
                count={folder.chats.length}
                t={t}
              >
                {inOrder(folder.chats).map(chatRow)}
              </BoardFolder>
            ))}
            {/* The chats in no folder; and, with none, the same column drawn empty while a chat is in the hand, so it can be carried out of its folder. */}
            {(loose.length > 0 || dragging?.kind === 'chat') && (
              <BoardFolder
                folder={null}
                isFresh={false}
                onFreshShown={onFreshShown}
                onRename={NO_RENAME}
                onDelete={NO_PRESS}
                dropInto={dropTarget !== null && dropTarget.at === 'end'}
                layout={view}
                count={loose.length}
                t={t}
              >
                {inOrder(loose).map(chatRow)}
              </BoardFolder>
            )}
          </div>
          {hasMore && (
            <div className="flex pl-[13px]">
              <Button data-board-load-more variant="ghost" size="sm" onClick={() => void loadMore()}>{t('simpleList.loadMore')}</Button>
            </div>
          )}
        </>
      )}

      <SidebarSimpleStopDialog open={pendingStop !== null} onConfirm={confirmStop} onCancel={cancelStop} t={t} />
      <SidebarSimpleDeleteDialog
        open={pendingDelete !== null}
        // Read at open time from the same busy model the hook acts on, so the sentence and the path it takes on confirm cannot disagree.
        isRunning={pendingDelete !== null && busySessionIds.has(pendingDelete.sessionId)}
        onConfirm={confirmDelete}
        onCancel={cancelDelete}
        t={t}
      />
      <SidebarSimpleFolderPicker
        open={pickerChat !== null}
        folders={folders}
        currentFolderId={pickerFolderId}
        onPick={moveToFolder}
        onCancel={closeFolderPicker}
        t={t}
      />
      <ConfirmDialog
        open={pendingDeleteFolder !== null}
        title={t('simpleList.folderDeleteTitle')}
        message={t('simpleList.folderDeleteBody')}
        actions={[
          { label: t('actions.cancel'), variant: 'outline', onSelect: cancelFolderDelete },
          { label: t('simpleList.folderDelete'), variant: 'destructive', onSelect: confirmFolderDelete },
        ]}
        onDismiss={cancelFolderDelete}
      />
      <SidebarSimpleHighlightPicker
        open={highlightTarget !== null}
        currentHighlight={highlightTarget?.highlight ?? null}
        onPick={handlePickHighlight}
        onCancel={() => setHighlightTarget(null)}
        t={t}
      />
      {closedOpen && <ClosedChatsDialog onDismiss={() => setClosedOpen(false)} />}
    </div>
  );
}

/** The column of the chats in no folder has no name to change and nothing to delete. */
const NO_RENAME = (_name: string) => {};
const NO_PRESS = () => {};
