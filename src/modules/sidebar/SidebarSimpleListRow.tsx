import { useState } from 'react';
import { DoorClosed, Edit2, FolderInput, Highlighter, MoreHorizontal, Pin, PinOff, Smile, Trash2 } from 'lucide-react';
import type { TFunction } from 'i18next';

import { ActionMenu, SignalLoop, Tooltip } from '@/shared/ui';
import { PAGE_ANCHOR } from '@/shared/constants';
import { usePageAnchor } from '@/shared/context/PageAnchorsContext';
import { cn } from '@/shared/utils';
import type { RecentConversationListItem, SimpleListDragProps } from '@/shared/types';
import { useCompactSidebar } from '@/modules/sidebar/hooks/useCompactSidebar';
import { SimpleChatIconGlyph } from '@/modules/sidebar/SidebarSessionIcon';
import { simpleChatHighlightColor } from '@/modules/sidebar/SidebarSimpleHighlightPicker';
import { chatMarks } from '@/modules/sidebar/utils/simpleChatMarks';

// File-local: read only by SidebarSimpleList, which renders one of these per row.
type SidebarSimpleListRowProps = {
  row: RecentConversationListItem;
  isSelected: boolean;
  isRunning: boolean;
  /**
   * A question or permission prompt for this chat waits on the user: drawn as a yellow dot in place
   * of the spinner, and on its own when the chat has no run left to spin — a question outlives the
   * turn that asked it.
   */
  isAwaitingInput: boolean;
  /**
   * A subagent from this chat is still running — often after the chat's own turn has ended. Drawn
   * as a purple dot BESIDE whichever mark above applies, never instead of one.
   */
  isSubagentRunning: boolean;
  /** The chat has no live session host: the row is grayed and says so on hover. It stays fully usable — the next message starts a host. */
  isAsleep: boolean;
  isRemoveFailed: boolean;
  // What sets the chat's project apart from another of the same name; null when its name is its own.
  projectNameHint: string | null;
  // One step in, under the folder this chat sits in: indented, and marked `data-nested`.
  isNested: boolean;
  onSelect: () => void;
  // Close: the chat leaves the list but nothing is deleted; Closed lists it and Reopen brings it back.
  onClose: () => void;
  // Pin when the chat is not pinned, Unpin when it is.
  onTogglePin: () => void;
  onDelete: () => void;
  onRename: (title: string) => void;
  onChooseIcon: () => void;
  // Open the colour picker: the chat's own highlight, his mark for himself.
  onChooseHighlight: () => void;
  // The "Move to folder…" entry, or null while the list holds no folder to move this chat into.
  onMoveToFolder: (() => void) | null;
  // The pointer handlers that pick this row up; null when the list offers no reorder.
  dragProps: SimpleListDragProps | null;
  // True while this very row is the one being carried. The kit's carry moves it (`sortable/carried.ts`); the row itself only says so.
  isDragging: boolean;
  // Which edge of this row the carried row would land on, or null when it is not the target.
  dropEdge: 'before' | 'after' | null;
  t: TFunction;
};

/** One row of SidebarSimpleList: its icon, title, project, a running spinner or unread dot, a pin mark when pinned, and Rename/Change icon/Pin/Close/Delete behind one ActionMenu. */
export default function SidebarSimpleListRow({
  row,
  isSelected,
  isRunning,
  isAwaitingInput,
  isSubagentRunning,
  isAsleep,
  isRemoveFailed,
  projectNameHint,
  isNested,
  onSelect,
  onClose,
  onTogglePin,
  onDelete,
  onRename,
  onChooseIcon,
  onChooseHighlight,
  onMoveToFolder,
  dragProps,
  isDragging,
  dropEdge,
  t,
}: SidebarSimpleListRowProps) {
  const isCompact = useCompactSidebar();
  // The row is an anchor a floating guide can point at while its chat is the one being read, drafted for or walked.
  const anchorRef = usePageAnchor(PAGE_ANCHOR.chatRow(row.sessionId));
  // Whether the inline rename input is open for this row.
  const [isEditing, setIsEditing] = useState(false);
  // The rename input's live value, seeded from the row's title when editing starts.
  const [draft, setDraft] = useState(row.sessionTitle);
  // The colour he marked this chat with, or null for none.
  const highlightColor = simpleChatHighlightColor(row.highlight);
  // Which of the four marks this chat draws, from the row's own facts — the same rule the session
  // picker's rows read, so the two rows cannot disagree. Editing hides all four below.
  const marks = chatMarks({
    unread: row.unread,
    isSelected,
    isRunning,
    isAwaitingInput,
    isSubagentRunning,
  });

  const startRename = () => {
    setDraft(row.sessionTitle);
    setIsEditing(true);
  };

  const saveRename = () => {
    const trimmed = draft.trim();
    setIsEditing(false);
    if (trimmed && trimmed !== row.sessionTitle) {
      onRename(trimmed);
    }
  };

  return (
    <div
      ref={anchorRef}
      {...(dragProps ?? {})}
      data-testid="simple-chat-row"
      data-session-id={row.sessionId}
      data-dragging={isDragging ? 'true' : 'false'}
      // Present only on a chat with no live session host, so `[data-asleep]` finds exactly those.
      data-asleep={isAsleep ? 'true' : undefined}
      // Present only on a pinned chat, so `[data-pinned]` finds exactly those.
      data-pinned={row.pinned ? 'true' : undefined}
      data-drop-edge={dropEdge ?? undefined}
      // Present only on a row that sits inside a folder, so `[data-nested]` finds exactly those.
      data-nested={isNested ? 'true' : undefined}
      // Present only on a chat he marked with a colour, so `[data-highlight]` finds exactly those.
      data-highlight={highlightColor === null ? undefined : row.highlight}
      // His mark: a wash of the colour across the row and a bar of it at the leading edge. The selected
      // wash and the hover wash are classes below and would hide a class-set tint, so this one is a style.
      style={highlightColor === null ? undefined : {
        backgroundColor: `color-mix(in oklab, ${highlightColor} ${isSelected ? 26 : 16}%, transparent)`,
        boxShadow: `inset 3px 0 0 0 ${highlightColor}`,
      }}
      className={cn(
        'group relative flex min-w-0 items-center gap-2 rounded-lg px-2 text-left transition-colors',
        // ONE STEP IN, and the step is this row's own icon box plus its gap (`w-6` + `gap-2` = 32px),
        // so a nested row's GLYPH starts in the folder header's chevron column and its title starts
        // 13px past the folder's own name. Measured, not guessed: at 16px the title landed 3px LEFT
        // of the folder's name — a near-miss that reads as a mistake — and the glyph sat between the
        // header's glyph and its chevron, three columns crowded into one 54px band.
        isNested && 'ml-8',
        // No `py-2` in compact mode: the anchor below reaches 44px by stretching to fill this
        // row's own content box, so vertical padding here would eat directly into that box and
        // force the row taller than its own 44px floor to compensate (measured live: 60px).
        // Desktop is unaffected — it never carries the compact height floor at all.
        isCompact ? 'min-h-11' : 'py-2',
        isSelected ? 'bg-primary/10 text-foreground' : 'text-foreground hover:bg-accent/60',
      )}
    >
      <span
        data-testid="simple-chat-icon"
        data-icon={row.icon ?? 'default'}
        className={cn(
          'flex h-7 w-6 shrink-0 items-center justify-center',
          // Faint only off the selected wash: on `bg-primary/10` faint ink reads 2.83:1 (graphic needs 3).
          isAsleep && !isSelected ? 'text-ink-faint' : 'text-muted-foreground',
        )}
      >
        <SimpleChatIconGlyph icon={row.icon} className="h-4 w-4" />
      </span>

      {isEditing ? (
        <input
          type="text"
          value={draft}
          data-testid="simple-chat-rename-input"
          placeholder={t('simpleList.renamePlaceholder')}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) saveRename();
            else if (event.key === 'Escape') setIsEditing(false);
          }}
          autoFocus
          className="min-w-0 flex-1 rounded border border-border bg-background px-2 py-1 text-sm focus:outline-hidden focus:ring-1 focus:ring-primary"
        />
      ) : (
        <a
          href={`/session/${row.sessionId}`}
          // The browser's own link drag would fight the pointer reorder the row carries.
          draggable={false}
          title={isAsleep ? t('simpleList.asleep') : undefined}
          // `self-stretch` fills the row div's CONTENT box, which in compact mode is now exactly
          // the row's own 44px floor (no padding above to shrink it) — `flex flex-col
          // justify-center` keeps the two text lines centred inside that. Measured against the
          // live DOM, not just grepped for a class name.
          className={cn('min-w-0 flex-1', isCompact && 'self-stretch flex flex-col justify-center')}
          onClick={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onSelect();
          }}
        >
          {/* Asleep: muted ink; one step up (ink-mid) on the selected wash, where muted reads 4.30:1 (AA is 4.5). */}
          <span className={cn('block truncate text-[13px] font-normal leading-4', isAsleep && (isSelected ? 'text-secondary-foreground' : 'text-muted-foreground'))}>{row.sessionTitle}</span>
          <span className="mt-0.5 flex min-w-0 items-center gap-1 text-[10px] leading-3 text-muted-foreground">
            <span className="truncate">{row.projectDisplayName}</span>
            {/* Beside the name, never in it: the name stays what the rename box and the server read. The
                name gives way first on a narrow row, because the hint is the part that tells this project
                from the other of its name. */}
            {projectNameHint && (
              <span data-testid="simple-chat-project-hint" className="max-w-[60%] shrink-0 truncate">{`· ${projectNameHint}`}</span>
            )}
          </span>
          {isRemoveFailed && (
            <span className="mt-0.5 block truncate text-[10px] leading-3 text-destructive">
              {t('simpleList.removeFailed')}
            </span>
          )}
        </a>
      )}

      {/* The three marks below sit inside a Tooltip, which opens on a 350 ms touch hold: `data-no-drag` keeps
          the carry's 400 ms hold from lifting the row under a tooltip that has just opened. */}
      {marks.awaitingInput && !isEditing && (
        <Tooltip content={t('simpleList.awaitingInput')} position="top">
          <span
            data-testid="simple-chat-awaiting-input"
            data-no-drag
            role="status"
            aria-label={t('simpleList.awaitingInput')}
            className="vv-pulse flex h-5 w-5 shrink-0 items-center justify-center"
          >
            {/* The same 8px disc as the unread dot beside it, in the warning ink. */}
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-warn-ink" />
          </span>
        </Tooltip>
      )}

      {marks.running && !isEditing && (
        <Tooltip content={t('simpleList.running')} position="top">
          <span
            data-testid="simple-chat-running"
            data-no-drag
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-muted-foreground"
          >
            <SignalLoop state="thinking" size={13} />
          </span>
        </Tooltip>
      )}

      {marks.subagents && !isEditing && (
        <Tooltip content={t('simpleList.subagentsRunning')} position="top">
          <span
            data-testid="simple-chat-subagents-running"
            data-no-drag
            role="status"
            aria-label={t('simpleList.subagentsRunning')}
            className="flex h-5 w-5 shrink-0 items-center justify-center"
          >
            {/* The pinned strip's own running mark, in its own ink. */}
            <SignalLoop state="working" signal="secondary" size={12} />
          </span>
        </Tooltip>
      )}

      {marks.unread && !isEditing && (
        <span
          data-testid="simple-chat-unread"
          role="img"
          aria-label={t('simpleList.unread')}
          title={t('simpleList.unread')}
          className="mx-1.5 h-2 w-2 shrink-0 rounded-full bg-primary"
        />
      )}

      {/* A pinned chat's mark: it stays where the list draws pinned chats, and `data-pinned` finds exactly those rows. */}
      {row.pinned && !isEditing && (
        <Tooltip content={t('simpleList.pinned')} position="top">
          <span
            data-testid="simple-chat-pinned"
            data-no-drag
            role="img"
            aria-label={t('simpleList.pinned')}
            className="flex h-5 w-4 shrink-0 items-center justify-center text-muted-foreground"
          >
            <Pin className="h-3 w-3" aria-hidden="true" />
          </span>
        </Tooltip>
      )}

      {!isEditing && (
        <div data-testid="simple-chat-menu">
          <ActionMenu
            label="Chat options"
            ariaLabel={`Chat options for ${row.sessionTitle}`}
            icon={MoreHorizontal}
            iconOnly
            variant="ghost"
            size="icon"
            triggerClassName="h-7 w-7 shrink-0 text-muted-foreground opacity-70 hover:bg-muted hover:opacity-100"
            items={[
              {
                key: 'simple-chat-rename',
                label: t('simpleList.rename'),
                icon: Edit2,
                onSelect: startRename,
              },
              {
                key: 'simple-chat-icon',
                label: t('simpleList.changeIcon'),
                icon: Smile,
                onSelect: onChooseIcon,
              },
              {
                key: 'simple-chat-highlight',
                label: t('simpleList.highlight', { defaultValue: 'Highlight' }),
                icon: Highlighter,
                onSelect: onChooseHighlight,
              },
              {
                key: 'simple-chat-pin',
                label: row.pinned ? t('simpleList.unpin') : t('simpleList.pin'),
                icon: row.pinned ? PinOff : Pin,
                onSelect: onTogglePin,
              },
              // Only when the list holds a folder to move into: the entry sits between Pin
              // and Close, and the divider below stays with Close.
              ...(onMoveToFolder === null
                ? []
                : [{
                  key: 'simple-chat-move-to-folder',
                  label: t('simpleList.moveToFolder'),
                  icon: FolderInput,
                  onSelect: onMoveToFolder,
                }]),
              // Two entries where there was one "Remove", because they are two different
              // outcomes: close keeps the transcript and can be undone from the Closed
              // list (Reopen), delete takes it off disk. Only the second is painted as danger.
              {
                key: 'simple-chat-close',
                label: t('simpleList.close', { defaultValue: 'Close' }),
                icon: DoorClosed,
                showDividerBefore: true,
                onSelect: onClose,
              },
              {
                key: 'simple-chat-delete',
                label: t('simpleList.delete', { defaultValue: 'Delete permanently' }),
                icon: Trash2,
                isDanger: true,
                onSelect: onDelete,
              },
            ]}
          />
        </div>
      )}

      {/* Where the carried row lands. It ignores the pointer, so the row under it stays the
          target it marks, and it stands one step above the carried row (`z-40` over the kit's 30),
          which is drawn under the pointer, over this very row. */}
      {dropEdge && (
        <span
          aria-hidden
          className={cn(
            'pointer-events-none absolute inset-x-1 z-40 h-0.5 rounded-full bg-primary',
            dropEdge === 'before' ? 'top-0' : 'bottom-0',
          )}
        />
      )}
    </div>
  );
}
