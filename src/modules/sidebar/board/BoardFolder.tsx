import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Edit2, MoreHorizontal, Trash2 } from 'lucide-react';
import type { TFunction } from 'i18next';

import type { SessionsBoardView, SimpleListDragProps, SimpleListFolder } from '@/shared/types';
import { ActionMenu } from '@/shared/ui';
import { cn } from '@/shared/utils';

type BoardFolderProps = {
  /** The folder this column draws, or null for the column of the chats in no folder: it has a name and no verbs. */
  folder: SimpleListFolder | null;
  /** Just made: the name opens for typing and the column scrolls into view, once. */
  isFresh: boolean;
  onFreshShown: () => void;
  onRename: (name: string) => void;
  /** Delete: an empty folder goes at once, one that holds chats asks first and gives them back to the board. */
  onDelete: () => void;
  /** The column's chats, each a `BoardChatRow`. */
  children: ReactNode;
  /** The board's carry (`useBoardCarry`), spread on the folder's name: press it and carry the whole column. Absent on the column of the chats in no folder, which is not carried. */
  dragProps?: SimpleListDragProps;
  /** This column is the one in the hand. */
  isDragging?: boolean;
  /** A carried chat would land in this column with no chat to land beside: at its head (a folder with none), or out of every folder (the column of the chats in none). */
  dropInto?: boolean;
  /** A carried folder would land on this side of this column. */
  dropSide?: 'before' | 'after' | null;
  /** A column of the board, or a section of the list: one under another, headed by a hairline with its count at the end. */
  layout?: SessionsBoardView;
  /** How many chats it holds: the list's heading ends with it. */
  count?: number;
  t: TFunction;
};

/** Where a carried thing would land: a line in the accent, taking no press, one step above the thing in the hand (`z-40` over the kit's 30). */
const DROP_MARK = 'pointer-events-none absolute z-40 bg-primary';

/**
 * ONE FOLDER ON THE SESSIONS BOARD, as a column: its name in small capitals over its chats, which hang on one thread down the column's left edge, each by
 * its pin. The chats in no folder are a column too, named "No folder", with no thread and no verbs of its own.
 *
 * It is the simple list's folder header redrawn (`SidebarSimpleFolderRow`), with its verbs unchanged: Rename opens the name for typing in place, a folder
 * just made opens its name by itself with the placeholder selected, and Delete folder is the list's. The board draws every folder open: a column has no fold.
 *
 * CARRIED BY ITS NAME (`dragProps`): the whole column travels. Where a carried chat or folder would land is a line in the accent: across
 * the head of its chats for a chat with no chat to land beside (`dropInto`), down one side of the column for a folder (`dropSide`).
 *
 * IN THE LIST (`layout`) it is a section across the page: its name on a hairline with its count at the line's end, as the design system's
 * Rule heads a section, its menu after the count. A folder carried over it lands above or below it, and the line says which.
 *
 * Used by `SessionsBoard`, once per folder and once for the chats in none.
 */
export function BoardFolder({
  folder, isFresh, onFreshShown, onRename, onDelete, children, dragProps, isDragging = false, dropInto = false, dropSide = null, layout = 'board', count = 0, t,
}: BoardFolderProps) {
  const listed = layout !== 'board';
  // In the column beside an open chat a folder is its name on its hairline: no count, and its menu left to the home.
  const column = layout === 'column';
  const name = folder?.name ?? t('simpleList.noFolder');
  // Whether the name is open for typing: a fresh folder opens it on its own, the menu's Rename by hand.
  const [isEditing, setIsEditing] = useState(false);
  // The rename input's live value, seeded from the folder's name when editing starts.
  const [draft, setDraft] = useState(name);
  const rootRef = useRef<HTMLElement>(null);
  // Armed for a fresh folder and spent by the input's first focus: the name it is born with is a placeholder, so the first keystroke replaces it.
  const selectOnFocusRef = useRef(false);

  useEffect(() => {
    if (!isFresh) return;
    // oxlint-disable-next-line react/set-state-in-effect
    setDraft(name);
    setIsEditing(true);
    selectOnFocusRef.current = true;
    rootRef.current?.scrollIntoView({ block: 'nearest' });
    onFreshShown();
  }, [isFresh, name, onFreshShown]);

  const startRename = () => {
    setDraft(name);
    setIsEditing(true);
  };
  const saveRename = () => {
    const trimmed = draft.trim();
    setIsEditing(false);
    if (trimmed && trimmed !== name) onRename(trimmed);
  };

  return (
    <section
      ref={rootRef}
      data-board-folder={folder?.folderId ?? 'none'}
      data-dragging={isDragging ? 'true' : undefined}
      data-drop-side={dropSide ?? undefined}
      data-drop-into={dropInto ? 'true' : undefined}
      className="group/folder relative min-w-0"
    >
      {/* Half way into the gap between two columns (two sections, in the list), so the line reads as between them. */}
      {dropSide !== null && (
        <span
          aria-hidden="true"
          className={cn(DROP_MARK, listed ? 'inset-x-0 h-0.5' : 'inset-y-0 w-0.5', listed ? (dropSide === 'before' ? '-top-3.5' : '-bottom-3.5') : dropSide === 'before' ? '-left-4' : '-right-4')}
        />
      )}
      <header
        {...(folder !== null && !isEditing ? dragProps : undefined)}
        data-board-folder-handle={folder !== null ? folder.folderId : undefined}
        className={cn(
          'mb-1.5 ml-[13px] flex min-h-7 items-center gap-2',
          // The list's heading is the design system's Rule: its name, a hairline, its count, then its menu.
          listed ? 'ast-hrule' : 'justify-between',
          folder !== null && dragProps !== undefined && !isEditing && 'cursor-grab',
        )}
      >
        {isEditing ? (
          <input
            type="text"
            value={draft}
            data-board-folder-rename
            placeholder={t('simpleList.folderNamePlaceholder')}
            onChange={(event) => setDraft(event.target.value)}
            onFocus={(event) => {
              if (!selectOnFocusRef.current) return;
              selectOnFocusRef.current = false;
              event.currentTarget.select();
            }}
            onBlur={saveRename}
            onKeyDown={(event) => {
              if (event.key === 'Enter') saveRename();
              else if (event.key === 'Escape') setIsEditing(false);
            }}
            autoFocus
            className="min-w-0 flex-1 rounded border border-border bg-background px-2 py-1 text-sm focus:outline-hidden focus:ring-1 focus:ring-primary"
          />
        ) : (
          <h2
            className={cn(
              'min-w-0 truncate font-mono text-[10px] font-medium uppercase leading-[14px] text-muted-foreground transition-colors group-focus-within/folder:text-foreground group-hover/folder:text-foreground',
              listed ? 'ast-hrule-label' : 'tracking-[0.18em]',
            )}
          >
            {name}
          </h2>
        )}
        {listed && !isEditing && (
          <>
            <span className="ast-hrule-line" aria-hidden="true" />
            {!column && <span className="ast-hrule-end" data-board-folder-count={count}>{count}</span>}
          </>
        )}
        {folder !== null && !isEditing && !column && (
          <div className="flex-none transition-opacity focus-within:opacity-100 group-hover/folder:opacity-100 [&:has([aria-expanded=true])]:opacity-100 [@media(hover:hover)]:opacity-0">
            <ActionMenu
              label={t('simpleList.folderOptions', { name })}
              ariaLabel={t('simpleList.folderOptions', { name })}
              icon={MoreHorizontal}
              iconOnly
              variant="ghost"
              size="icon"
              triggerClassName="h-7 w-7 shrink-0 text-muted-foreground finger:h-11 finger:w-11"
              items={[
                { key: 'board-folder-rename', label: t('simpleList.rename'), icon: Edit2, onSelect: startRename },
                { key: 'board-folder-delete', label: t('simpleList.folderDelete'), icon: Trash2, showDividerBefore: true, isDanger: true, onSelect: onDelete },
              ]}
            />
          </div>
        )}
      </header>
      {/* The thread the folder's chats hang on. The chats in no folder hang on none: each stands by its own pin. */}
      <ul
        className={cn(
          'relative m-0 min-h-11 list-none border-l-[1.25px] p-0 transition-colors',
          folder === null ? 'border-transparent' : 'border-muted-foreground/50 group-focus-within/folder:border-foreground group-hover/folder:border-foreground',
        )}
      >
        {dropInto && <span aria-hidden="true" className={cn(DROP_MARK, 'inset-x-0 -top-px h-0.5')} />}
        {children}
      </ul>
    </section>
  );
}
