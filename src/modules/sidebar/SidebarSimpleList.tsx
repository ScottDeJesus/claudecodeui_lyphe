import { useCallback, useEffect, useMemo, useState } from 'react';
import type { TFunction } from 'i18next';

import { api } from '@/shared/api';
import { projectNameHints } from '@/shared/projectNameHints';
import { Button, ConfirmDialog, EmptyState } from '@/shared/ui';
import { useAwaitingInputSessionIdSet, useBusySessionIdSet, useSubagentRunningSessionIdSet } from '@/shared/context/SessionProtectionContext';
import { useSessionHostLiveSet } from '@/shared/context/SessionHostLivenessContext';
import type { Project, ProjectSession, RecentConversationListItem, SessionWithProvider } from '@/shared/types';
import { useSimpleChatList } from '@/modules/sidebar/hooks/useSimpleChatList';
import { useSimpleChatProject } from '@/modules/sidebar/hooks/useSimpleChatProject';
import { useSimpleChatRemove } from '@/modules/sidebar/hooks/useSimpleChatRemove';
import { useSimpleChatDrag } from '@/modules/sidebar/hooks/useSimpleChatDrag';
import { useSimpleChatFolders } from '@/modules/sidebar/hooks/useSimpleChatFolders';
import SidebarSimpleListItems from '@/modules/sidebar/SidebarSimpleListItems';
import SidebarSimpleFolderPicker from '@/modules/sidebar/SidebarSimpleFolderPicker';
import SidebarNewChatButton from '@/modules/sidebar/SidebarNewChatButton';
import SidebarSimpleDeleteDialog from '@/modules/sidebar/SidebarSimpleDeleteDialog';
import SidebarSimpleStopDialog from '@/modules/sidebar/SidebarSimpleStopDialog';
import SidebarSimpleHighlightPicker from '@/modules/sidebar/SidebarSimpleHighlightPicker';
import SidebarSimpleIconPicker from '@/modules/sidebar/SidebarSimpleIconPicker';

// File-local: this shape is read only here (the frontend standard's single-file rule for a
// prop type with exactly one consumer) — `SidebarProjectListProps` at src/shared/types.ts:1381
// is the two-file precedent this deliberately avoids.
//
// `onSessionSelect` is typed SessionWithProvider, not the wider ProjectSession the plan's prose
// names it after: it is wired directly to the controller's `handleSessionClick`, which already
// requires `__provider` (mirroring the sibling `SidebarProjectListProps.onSessionSelect`), and
// every row here always has one — RecentConversationListItem.provider is never optional.
type SidebarSimpleListProps = {
  projects: Project[];
  selectedProject: Project | null;
  selectedSession: ProjectSession | null;
  isMobile: boolean;
  onProjectSelect: (project: Project) => void;
  onSessionSelect: (session: SessionWithProvider, projectId: string) => void;
  onNewSession: (project: Project) => void;
  onSessionRemoved: (sessionId: string) => void;
  onRenameSession: (sessionId: string, summary: string) => Promise<void>;
  t: TFunction;
};

/**
 * Rendered by Sidebar (not SidebarContent) in place of the project tree when the "Simple chat
 * list" preference is on: the server-tagged feed of chats started from this view, drawn as a tree
 * — a loose chat, or a folder with its chats — and ending in the New chat pill and the New folder
 * button; a new chat's project is picked on the new-chat screen. The composer:
 * `useSimpleChatList` (the feed), `useSimpleChatDrag` (the carry), `useSimpleChatFolders` (the
 * folder verbs) and `useSimpleChatRemove` (the disposals) hold every rule; this file wires them to
 * `SidebarSimpleListItems` and the five dialogs below.
 */
export default function SidebarSimpleList({
  projects,
  selectedProject,
  selectedSession,
  onProjectSelect,
  onSessionSelect,
  onNewSession,
  onSessionRemoved,
  onRenameSession,
  t,
}: SidebarSimpleListProps) {
  const busySessionIds = useBusySessionIdSet();
  const awaitingInputSessionIds = useAwaitingInputSessionIdSet();
  const subagentRunningSessionIds = useSubagentRunningSessionIdSet();
  const liveHostSessionIds = useSessionHostLiveSet();

  const { items, hasMore, isLoading, hasError, reload, loadMore, patchLocal, patchFolderLocal, removeLocal, moveLocal } =
    useSimpleChatList(selectedSession?.id ?? null);

  const handleClosed = useCallback((sessionId: string) => {
    removeLocal(sessionId);
    onSessionRemoved(sessionId);
  }, [removeLocal, onSessionRemoved]);

  const {
    pendingStop,
    pendingDelete,
    failedSessionId,
    remove,
    confirmStop,
    cancelStop,
    confirmDelete,
    cancelDelete,
  } = useSimpleChatRemove({ onClosed: handleClosed });

  const effectiveProject = useSimpleChatProject(projects);
  // Worked out over the whole project list, not per row, so a project reads the same here as in the
  // new-chat picker and the session picker.
  const projectHints = useMemo(() => projectNameHints(projects), [projects]);

  // Deliberately the ids, not the objects: a new selectedSession/selectedProject/effectiveProject
  // reference with the SAME id must not re-arm the effect below, or a parent re-render (not a
  // real transition) would fire onProjectSelect again.
  const effectiveProjectId = effectiveProject?.projectId ?? null;
  const selectedSessionId = selectedSession?.id ?? null;
  const selectedProjectId = selectedProject?.projectId ?? null;

  // Keeps Files/Git/Shell pointed at the saved project whenever no chat is open. Fires at
  // most once per transition to "no chat open": the moment it runs, selectedProject catches up
  // to effectiveProject and the guard below stops matching, so it never loops and never fires
  // while a chat IS open (the first guard). The deps array intentionally tracks ids rather than
  // the objects the body reads, for the reason above — exhaustive-deps' "missing dependency"
  // read on the objects would defeat the once-per-transition guarantee this effect exists for.
  /* oxlint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    if (selectedSession) return;
    if (!effectiveProject) return;
    if (selectedProject?.projectId === effectiveProject.projectId) return;
    onProjectSelect(effectiveProject);
  }, [effectiveProjectId, selectedSessionId, selectedProjectId, onProjectSelect]);
  /* oxlint-enable react-hooks/exhaustive-deps */

  const handleRowSelect = useCallback((row: RecentConversationListItem) => {
    const project = projects.find((candidate) => candidate.projectId === row.projectId);
    // `summary` carries the row's own title across. Without it this handed the workspace a
    // session with an id and nothing else, and the workspace header read "New Session" beside
    // a sidebar row reading the real name — because `getSessionTitle` falls back to that
    // string when `summary` is empty. The URL-resolution effect in `useProjectsState` does NOT
    // repair it: its guard is `selectedSession?.id !== sessionId`, and by then the id already
    // matches, so the titleless stub stands. The list is rendering the title one line above;
    // dropping it here was the whole defect.
    const session: SessionWithProvider = {
      id: row.sessionId,
      summary: row.sessionTitle,
      __provider: row.provider,
      __projectId: row.projectId ?? undefined,
    };
    if (project) {
      // Project first, then session — mirrors Sidebar.tsx's own conversation-result handler.
      onProjectSelect(project);
      onSessionSelect(session, project.projectId);
    } else {
      onSessionSelect(session, row.projectId ?? '');
    }
  }, [projects, onProjectSelect, onSessionSelect]);

  const handleRename = useCallback(async (sessionId: string, title: string) => {
    await onRenameSession(sessionId, title);
    patchLocal(sessionId, { sessionTitle: title });
  }, [onRenameSession, patchLocal]);

  // The row whose icon picker is open, null when none is. The picker seeds its grid from this
  // very object, and closing the dialog is one write of null — so the target and the open flag
  // are the same fact rather than two that can disagree.
  const [iconTarget, setIconTarget] = useState<RecentConversationListItem | null>(null);
  const handlePickIcon = useCallback(async (icon: string | null) => {
    const target = iconTarget;
    if (!target) return;
    // Closed first: the row below is this click's feedback, and it shows the choice at once.
    setIconTarget(null);
    patchLocal(target.sessionId, { icon });
    try {
      const response = await api.setSessionIcon(target.sessionId, icon);
      if (!response.ok) throw new Error(`setSessionIcon answered HTTP ${response.status}`);
    } catch (error) {
      // The server never took the icon, so the row goes back to the one the picker opened on.
      console.error('[SidebarSimpleList] Failed to set the chat icon:', error);
      patchLocal(target.sessionId, { icon: target.icon });
    }
  }, [iconTarget, patchLocal]);

  // The row whose highlight picker is open, null when none is: the same one-fact shape as iconTarget above.
  const [highlightTarget, setHighlightTarget] = useState<RecentConversationListItem | null>(null);
  const handlePickHighlight = useCallback(async (highlight: string | null) => {
    const target = highlightTarget;
    if (!target) return;
    // Closed first: the row's own tint is this click's feedback, and it shows the choice at once.
    setHighlightTarget(null);
    patchLocal(target.sessionId, { highlight });
    try {
      const response = await api.setSessionHighlight(target.sessionId, highlight);
      if (!response.ok) throw new Error(`setSessionHighlight answered HTTP ${response.status}`);
    } catch (error) {
      // The server never took the colour, so the row goes back to the one the picker opened on.
      console.error('[SidebarSimpleList] Failed to set the chat highlight:', error);
      patchLocal(target.sessionId, { highlight: target.highlight ?? null });
    }
  }, [highlightTarget, patchLocal]);

  // Pin or unpin from the row's menu. The mark shows at once; the server's own `session_upserted`
  // re-read confirms it a moment later and puts the chat where the list draws pinned chats. A write
  // the server refused puts the mark back where it was.
  const handleTogglePin = useCallback(async (chat: RecentConversationListItem) => {
    const next = !chat.pinned;
    patchLocal(chat.sessionId, { pinned: next });
    try {
      const response = await api.setSessionPinned(chat.sessionId, next);
      if (!response.ok) throw new Error(`setSessionPinned answered HTTP ${response.status}`);
    } catch (error) {
      console.error('[SidebarSimpleList] Failed to pin or unpin the chat:', error);
      patchLocal(chat.sessionId, { pinned: chat.pinned });
    }
  }, [patchLocal]);

  // The folder verbs and the three facts behind them: the folder just made, the chat whose picker
  // is open, and the folder whose delete waits on a yes.
  const {
    freshFolderId, onFreshShown, pickerChat, pickerFolderId, pendingDeleteFolder, createFolder,
    renameFolder, toggleFolder, requestDelete, openFolderPicker, closeFolderPicker, moveToFolder,
    move, confirmDelete: confirmFolderDelete, cancelDelete: cancelFolderDelete,
  } = useSimpleChatFolders({ items, reload, patchFolderLocal, moveLocal, t });

  // The carry, feeding the folder hook's own `move`: a drop and a "Move to folder…" are one write.
  const { dragging, dropTarget, dragProps, listRef } = useSimpleChatDrag({ items, onMove: move });
  // The tree's folders in drawn order: what the folder picker lists.
  const folders = items.flatMap((item) => (item.kind === 'folder' ? [item.folder] : []));

  // Drawn at the end of the list in the empty state and the listed one alike, and the one way a
  // folder is born: named for the button that made it until its header opens the name for typing.
  const newFolderButton = (
    <Button
      data-testid="simple-chat-new-folder"
      variant="ghost"
      size="sm"
      className="mt-1"
      onClick={() => void createFolder()}
    >
      {t('simpleList.newFolder')}
    </Button>
  );

  return (
    <div ref={listRef} data-testid="simple-chat-list" className="flex flex-col gap-2 px-2 py-2">
      {hasError && items.length === 0 ? (
        <div className="px-2 py-6 text-center text-sm text-muted-foreground">
          {t('recent.loadFailed', 'Could not load recent conversations')}
          <Button variant="ghost" size="sm" className="mt-2 block" onClick={() => void reload()}>
            {t('buttons.retry', { ns: 'common', defaultValue: 'Try again' })}
          </Button>
        </div>
      ) : !isLoading && items.length === 0 ? (
        <div className="flex flex-col gap-1">
          <div data-testid="simple-chat-empty">
            <EmptyState title={t('simpleList.empty')} />
          </div>
          <SidebarNewChatButton project={effectiveProject} onNewSession={onNewSession} t={t} />
          {newFolderButton}
        </div>
      ) : (
        <div data-testid="simple-chat-list-rows" className="flex flex-col gap-1">
          <SidebarSimpleListItems
            items={items}
            selectedSessionId={selectedSessionId}
            busySessionIds={busySessionIds}
            awaitingInputSessionIds={awaitingInputSessionIds}
            subagentRunningSessionIds={subagentRunningSessionIds}
            liveHostSessionIds={liveHostSessionIds}
            projectNameHints={projectHints}
            failedSessionId={failedSessionId}
            freshFolderId={freshFolderId}
            onFreshShown={onFreshShown}
            dragging={dragging}
            dropTarget={dropTarget}
            dragProps={dragProps}
            onSelectChat={handleRowSelect}
            onCloseChat={(chat) => remove(chat, 'close')}
            onTogglePinChat={(chat) => void handleTogglePin(chat)}
            onDeleteChat={(chat) => remove(chat, 'delete')}
            onChooseIcon={(chat) => setIconTarget(chat)}
            onChooseHighlight={(chat) => setHighlightTarget(chat)}
            onRenameChat={(sessionId, title) => void handleRename(sessionId, title)}
            // A list with no folder offers no way into one: the entry is drawn only once `folders`
            // holds one, and null is what tells every row so.
            onMoveToFolder={folders.length === 0 ? null : openFolderPicker}
            onToggleFolder={toggleFolder}
            onRenameFolder={renameFolder}
            onDeleteFolder={requestDelete}
            t={t}
          />
          <SidebarNewChatButton project={effectiveProject} onNewSession={onNewSession} t={t} />
          {newFolderButton}
          {hasMore && (
            <Button
              data-testid="simple-chat-load-more"
              variant="ghost"
              size="sm"
              className="mt-1"
              onClick={() => void loadMore()}
            >
              {t('simpleList.loadMore')}
            </Button>
          )}
        </div>
      )}

      <SidebarSimpleStopDialog
        open={pendingStop !== null}
        onConfirm={confirmStop}
        onCancel={cancelStop}
        t={t}
      />

      <SidebarSimpleDeleteDialog
        open={pendingDelete !== null}
        // Read at open time from the same busy model the hook acts on, so the sentence the
        // dialog shows and the path it takes on confirm can never disagree.
        isRunning={pendingDelete !== null && busySessionIds.has(pendingDelete.sessionId)}
        onConfirm={confirmDelete}
        onCancel={cancelDelete}
        t={t}
      />

      <SidebarSimpleIconPicker
        open={iconTarget !== null}
        currentIcon={iconTarget?.icon ?? null}
        onPick={handlePickIcon}
        onCancel={() => setIconTarget(null)}
        t={t}
      />

      <SidebarSimpleHighlightPicker
        open={highlightTarget !== null}
        currentHighlight={highlightTarget?.highlight ?? null}
        onPick={handlePickHighlight}
        onCancel={() => setHighlightTarget(null)}
        t={t}
      />

      <SidebarSimpleFolderPicker
        open={pickerChat !== null}
        // The tree's folders in drawn order, and the folder the chat is in now — the row the
        // dialog presses and disables.
        folders={folders}
        currentFolderId={pickerFolderId}
        onPick={moveToFolder}
        onCancel={closeFolderPicker}
        t={t}
      />

      {/* The one delete that stops to ask: a folder that holds chats gives them back to the list,
          and the sentence below says so before the yes. */}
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
    </div>
  );
}
