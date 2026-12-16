import { useState } from 'react';
import { DoorClosed, Edit2, FolderInput, Highlighter, MoreHorizontal, Pin, PinOff, Trash2 } from 'lucide-react';
import type { TFunction } from 'i18next';

import { SessionTile } from '@/modules/sidebar/board/SessionTile';
import { simpleChatHighlightColor } from '@/modules/sidebar/SidebarSimpleHighlightPicker';
import { chatMarks } from '@/modules/sidebar/utils/simpleChatMarks';
import { MOST_HELPER_DOTS, SUBAGENT_DOT_FILL } from '@/shared/constants';
import type { RecentConversationListItem, SessionsBoardView, SimpleListDragProps, SubagentDot } from '@/shared/types';
import { ActionMenu } from '@/shared/ui';
import { cn, formatRelativeTime, formatShortAge } from '@/shared/utils';

/** A helper's dot is round; a solder dot (a model served from this box) is a square with a corner of 1px, as its mark is everywhere else. */
function dotCorners(dot: SubagentDot): string {
  return dot === 'solder' ? 'rounded-[1px]' : 'rounded-full';
}

type BoardChatRowProps = {
  row: RecentConversationListItem;
  isRunning: boolean;
  /** A question or permission prompt for this chat waits on the reader. */
  isAwaitingInput: boolean;
  /** A subagent from this chat is still running, often after the chat's own turn has ended. */
  isSubagentRunning: boolean;
  /** Those subagents, one entry for each, as the dots the tile draws for them (`subagentDots`). */
  subagents: readonly SubagentDot[];
  /** The chat has no live session host. It stays fully usable: the next message starts a host. */
  isAsleep: boolean;
  isRemoveFailed: boolean;
  /** What sets the chat's project apart from another of the same name; null when its name is its own. */
  projectNameHint: string | null;
  onSelect: () => void;
  /** Close: the chat leaves the board but nothing is deleted. */
  onClose: () => void;
  /** Pin when the chat is not pinned, Unpin when it is. */
  onTogglePin: () => void;
  /** Open the colour picker: the chat's own highlight, his mark for himself. */
  onChooseHighlight: () => void;
  onDelete: () => void;
  onRename: (title: string) => void;
  /** The "Move to folder…" entry, or null while the board holds no folder to move this chat into. */
  onMoveToFolder: (() => void) | null;
  /** The board's carry (`useBoardCarry`), spread on the row: press it anywhere that is not a control and carry it. */
  dragProps?: SimpleListDragProps;
  /** This row is the one in the hand. */
  isDragging?: boolean;
  /** A carried chat would land on this edge of this row. */
  dropEdge?: 'before' | 'after' | null;
  /**
   * A tile and its title on the board; one compact line across the page in the list (no tile, the state always in words, the project
   * and the age beside it); or, in the column beside an open chat, a small mark of its state, its title whole, a short age, and under
   * the title its state in words only while it works or waits, a dot for each helper at work, and its project while there is more than one. Every form has the row's pin and its menu.
   */
  layout?: SessionsBoardView;
  /** The list's project column: drawn only while the home's chats are in more than one project, where it tells them apart. */
  showProject?: boolean;
  /** This chat is the one open beside the board (the column's): its row is marked and its title strong. */
  isCurrent?: boolean;
  t: TFunction;
};

/**
 * ONE CHAT ON THE SESSIONS BOARD: its pin on the folder's thread, its tile (`SessionTile`), its title over its state in words, and its verbs behind one menu.
 * It is the simple list's own row redrawn, with the row's own rules and nothing added: the marks are `chatMarks`'; the press opens the chat (an anchor, so a
 * middle press opens it in a tab of its own); Rename opens the title for typing in place; Pin, Move to folder, Close and Delete permanently are the list's
 * (`SidebarSimpleListRow`). Change icon is not offered: the board draws the tile where the list draws the icon.
 *
 * THE PIN IS A PRESS OF ITS OWN, on the thread: filled, the chat is pinned and stays; hollow, it is not, and closes itself when it falls asleep with
 * nothing for him.
 *
 * QUIET UNTIL POINTED AT. With a pointer that hovers, the state's words and the menu wait for the pointer or the keyboard to reach the row: the tile has
 * already said the state. Under a finger both are always drawn.
 *
 * CARRIED BY THE ROW ITSELF (`dragProps`): anywhere on it that is not a control. Where a carried chat would land beside this one is a
 * line in the accent on that edge (`dropEdge`). While its title is open for typing the row is not carried.
 *
 * IN THE LIST (`layout`) the row is one compact line across the page, with no tile: the title (its ink says waiting on you, a reply
 * unread or asleep, as on the board), the state in words with a dot after them for each helper at work in its model's colour, the
 * project (while the home holds more than one), and how long since it last moved, each in its own column so the rows read down as a
 * table; on a phone, the title over the state, and the age. The words are always written there: a list is read, not pointed at.
 * Rows are parted by hairlines.
 *
 * Used by `BoardFolder`, once per chat of a column.
 */
export function BoardChatRow({
  row, isRunning, isAwaitingInput, isSubagentRunning, subagents, isAsleep, isRemoveFailed, projectNameHint,
  onSelect, onClose, onTogglePin, onChooseHighlight, onDelete, onRename, onMoveToFolder, dragProps, isDragging = false, dropEdge = null, layout = 'board', showProject = true, isCurrent = false, t,
}: BoardChatRowProps) {
  const listed = layout !== 'board';
  // The colour he marked this chat with, or null for none.
  const highlightColor = simpleChatHighlightColor(row.highlight);
  // The column beside an open chat: the row is a mark, its title whole and a short age, with the pin and the menu every row has.
  const column = layout === 'column';
  // Whether the title is open for typing: the menu's Rename opens it, Enter or a blur saves, Escape leaves it as it was.
  const [isEditing, setIsEditing] = useState(false);
  // The rename input's live value, seeded from the row's title when editing starts.
  const [draft, setDraft] = useState(row.sessionTitle);
  // The board holds no open chat: every chat on it is out of sight, so a reply not read is always drawn.
  const marks = chatMarks({ unread: row.unread, isSelected: false, isRunning, isAwaitingInput, isSubagentRunning });
  const awake = !isAsleep || marks.running || marks.awaitingInput;

  const startRename = () => {
    setDraft(row.sessionTitle);
    setIsEditing(true);
  };
  const saveRename = () => {
    const trimmed = draft.trim();
    setIsEditing(false);
    if (trimmed && trimmed !== row.sessionTitle) onRename(trimmed);
  };

  // The state in words, the tile's own order: what it is doing, then what waits beside that.
  const words = [
    marks.awaitingInput ? t('simpleList.awaitingInput') : marks.running ? t('simpleList.running') : awake ? t('board.idle') : t('board.asleep'),
    marks.unread ? t('simpleList.unread') : null,
    marks.subagents ? t('simpleList.subagentsRunning') : null,
  ].filter(Boolean).join(' · ');
  // What the chat is doing, one word: the column's small mark draws it, and its words are written only for the first three.
  const state = isRemoveFailed ? 'failed' : marks.awaitingInput ? 'waiting' : marks.running ? 'working' : marks.unread ? 'unread' : awake ? 'idle' : 'asleep';
  const columnWords = isRemoveFailed ? t('simpleList.removeFailed') : marks.awaitingInput ? t('simpleList.awaitingInput') : marks.running ? t('simpleList.running') : null;
  const project = projectNameHint ? `${row.projectDisplayName} · ${projectNameHint}` : row.projectDisplayName;
  const wordsTone = isRemoveFailed ? 'text-destructive' : marks.awaitingInput ? 'text-accent-ink' : 'text-muted-foreground';
  const titleTone = marks.awaitingInput ? 'text-accent-ink' : marks.unread ? 'text-foreground' : awake ? 'text-secondary-foreground' : 'text-muted-foreground';

  return (
    <li
      {...(isEditing ? undefined : dragProps)}
      data-board-row={row.sessionId}
      data-asleep={awake ? undefined : 'true'}
      data-board-state={state}
      data-board-current={isCurrent ? '' : undefined}
      aria-current={isCurrent ? 'page' : undefined}
      data-pinned={row.pinned ? 'true' : undefined}
      data-dragging={isDragging ? 'true' : undefined}
      data-drop-edge={dropEdge ?? undefined}
      // Present only on a chat he marked with a colour. His mark is a wash of it across the row and a bar at the leading edge.
      data-highlight={highlightColor === null ? undefined : row.highlight}
      style={highlightColor === null ? undefined : {
        backgroundColor: `color-mix(in oklab, ${highlightColor} 16%, transparent)`,
        boxShadow: `inset 3px 0 0 0 ${highlightColor}`,
      }}
      className={cn('group/row relative flex min-w-0 items-center pl-3.5', listed && '[&+li]:border-t [&+li]:border-[color:var(--hairline)]')}
    >
      {dropEdge !== null && (
        // One step above the carried row (`z-40` over the kit's 30), which is drawn under the pointer, over this very row.
        <span aria-hidden="true" className={cn('pointer-events-none absolute inset-x-0 z-40 h-0.5 bg-primary', dropEdge === 'before' ? '-top-px' : '-bottom-px')} />
      )}
      {isCurrent && <span aria-hidden="true" className="pointer-events-none absolute inset-y-2 left-0 w-0.5 bg-accent-ink" />}
      <button
        type="button"
        data-board-pin
        aria-pressed={row.pinned}
        aria-label={`${row.sessionTitle}: ${row.pinned ? t('simpleList.unpin') : t('simpleList.pin')}`}
        title={row.pinned ? t('simpleList.pinned') : t('simpleList.pin')}
        onClick={onTogglePin}
        className={cn(
          'group/pin absolute -left-[13px] top-1/2 grid w-[26px] -translate-y-1/2 place-items-center finger:h-11 finger:w-11 finger:justify-items-start finger:pl-[9.5px]',
          // As tall as its row in the list's tighter rows, so two pins do not share a press; under a finger still caught at 44.
          listed ? 'h-9' : 'h-11',
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'size-[7px] rounded-full border-[1.25px] border-muted-foreground transition-transform group-hover/pin:scale-150 group-hover/pin:border-foreground',
            row.pinned ? 'bg-muted-foreground group-hover/pin:bg-foreground' : 'bg-background',
          )}
        />
      </button>

      {isEditing ? (
        <div className={cn('flex min-w-0 flex-1 items-center gap-3 py-1 pr-1.5', listed ? 'min-h-9 finger:min-h-11' : 'min-h-[52px]')}>
          {!listed && <SessionTile marks={marks} subagents={subagents} isAsleep={isAsleep} />}
          <input
            type="text"
            value={draft}
            data-board-rename
            placeholder={t('simpleList.renamePlaceholder')}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={saveRename}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) saveRename();
              else if (event.key === 'Escape') setIsEditing(false);
            }}
            autoFocus
            className="min-w-0 flex-1 rounded border border-border bg-background px-2 py-1 text-sm focus:outline-hidden focus:ring-1 focus:ring-primary"
          />
        </div>
      ) : column ? (
        <a
          href={`/session/${row.sessionId}`}
          draggable={false}
          title={project}
          className="grid min-h-9 min-w-0 flex-1 grid-cols-[10px_minmax(0,1fr)_auto] items-start gap-x-2.5 gap-y-0.5 py-2 pr-1.5 finger:min-h-11 focus-visible:outline focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-ring"
          onClick={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onSelect();
          }}
        >
          {/* The state, small: a frame asleep, filled awake, a bar over it for a reply unread, the accent while a word is owed, an
              accent ring turning while it works, red where a removal failed. */}
          <span
            aria-hidden="true"
            data-board-mark={state}
            className={cn(
              'mt-1 size-2.5 rounded-[2px] border border-[color:var(--ink-muted)]',
              state === 'idle' && 'border-transparent bg-[var(--ink-muted)]',
              state === 'unread' && 'border-0 border-t-[3px] border-solid border-foreground bg-[var(--ink-muted)]',
              state === 'waiting' && 'border-transparent bg-accent-ink motion-safe:animate-pulse',
              state === 'working' && 'rounded-full border-2 border-dashed border-accent-ink motion-safe:animate-[spin_2.4s_linear_infinite]',
              state === 'failed' && 'border-transparent bg-destructive',
            )}
          />
          {/* The title whole: it wraps, never cut. */}
          <span className={cn('min-w-0 text-sm leading-[18px] [overflow-wrap:anywhere]', titleTone, isCurrent && 'font-semibold')}>{row.sessionTitle}</span>
          <time data-board-age dateTime={row.lastActivity ?? undefined} className="mt-0.5 font-mono text-[10px] uppercase leading-[14px] tracking-[0.04em] text-muted-foreground tabular-nums">
            {formatShortAge(row.lastActivity)}
          </time>
          {(columnWords !== null || subagents.length > 0 || showProject) && (
            <span className="col-start-2 flex min-w-0 items-center gap-2">
              {columnWords !== null && (
                <span data-board-words className={cn('truncate font-mono text-[10px] uppercase leading-[14px] tracking-[0.04em]', wordsTone)}>{columnWords}</span>
              )}
              {subagents.length > 0 && (
                // One dot for each helper at work, in its model's colour, as the tile draws them.
                <span role="img" aria-label={t('simpleList.subagentsRunning')} data-board-helpers={subagents.length} className="flex flex-none items-center gap-[3px]">
                  {subagents.slice(0, MOST_HELPER_DOTS).map((dot, index) => (
                    // The dots are a row of like things with no identity of their own: the place in the row is the key.
                    <span key={index} className={cn('size-1.5', dotCorners(dot))} style={{ background: dot ? SUBAGENT_DOT_FILL[dot] : 'var(--ink-muted)' }} />
                  ))}
                </span>
              )}
              {/* Its project, while the chats are in more than one: last on the line, and the first to give way. */}
              {showProject && (
                <span data-board-project className="min-w-0 flex-1 truncate font-mono text-[10px] uppercase leading-[14px] tracking-[0.04em] text-muted-foreground">{project}</span>
              )}
            </span>
          )}
        </a>
      ) : listed ? (
        <a
          href={`/session/${row.sessionId}`}
          draggable={false}
          title={project}
          className={cn(
            'grid min-h-9 min-w-0 flex-1 items-center gap-x-3 gap-y-0.5 py-1 pr-1.5 finger:min-h-11 focus-visible:outline focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-ring',
            // A phone: the title over the state, the age. From a laptop up: the title, the state, the project, the age.
            'grid-cols-[minmax(0,1fr)_auto] sm:gap-x-5',
            showProject ? 'sm:grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,1fr)_88px]' : 'sm:grid-cols-[minmax(0,2.4fr)_minmax(0,1.6fr)_88px]',
          )}
          onClick={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onSelect();
          }}
        >
          {/* Placed in the grid: on a phone the state stands under the title and the age beside both; from a laptop up each has its column. */}
          <span className={cn('col-start-1 row-start-1 truncate text-sm leading-[18px]', titleTone)}>{row.sessionTitle}</span>
          <span className="col-start-1 row-start-2 flex min-w-0 items-center gap-2 sm:col-start-2 sm:row-start-1">
            <span data-board-words className={cn('truncate font-mono text-[10px] uppercase leading-[14px] tracking-[0.04em]', wordsTone)}>
              {isRemoveFailed ? t('simpleList.removeFailed') : words}
            </span>
            {subagents.length > 0 && (
              // The words say helpers are out; the dots say how many and on which models, as the tile's row of dots does.
              <span aria-hidden="true" data-board-helpers={subagents.length} className="flex flex-none items-center gap-[3px]">
                {subagents.slice(0, MOST_HELPER_DOTS).map((dot, index) => (
                  // The dots are a row of like things with no identity of their own: the place in the row is the key.
                  <span key={index} className={cn('size-[5px]', dotCorners(dot))} style={{ background: dot ? SUBAGENT_DOT_FILL[dot] : 'var(--ink-muted)' }} />
                ))}
              </span>
            )}
          </span>
          {showProject && (
            <span data-board-project className="hidden truncate font-mono text-[10px] uppercase leading-[14px] tracking-[0.04em] text-muted-foreground sm:col-start-3 sm:row-start-1 sm:block">
              {project}
            </span>
          )}
          <time
            data-board-age
            dateTime={row.lastActivity ?? undefined}
            className={cn(
              'col-start-2 row-span-2 row-start-1 truncate text-right font-mono text-[10px] uppercase leading-[14px] tracking-[0.04em] text-muted-foreground tabular-nums sm:row-span-1',
              showProject ? 'sm:col-start-4' : 'sm:col-start-3',
            )}
          >
            {formatRelativeTime(row.lastActivity)}
          </time>
        </a>
      ) : (
        <a
          href={`/session/${row.sessionId}`}
          draggable={false}
          title={project}
          className="flex min-h-[52px] min-w-0 flex-1 items-center gap-3 py-1 pr-1.5 focus-visible:outline focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-ring"
          onClick={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onSelect();
          }}
        >
          <SessionTile marks={marks} subagents={subagents} isAsleep={isAsleep} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span
              className={cn(
                'truncate text-sm leading-[18px] transition-transform [@media(hover:hover)]:translate-y-2 [@media(hover:hover)]:group-focus-within/row:translate-y-0 [@media(hover:hover)]:group-hover/row:translate-y-0',
                titleTone,
              )}
            >
              {row.sessionTitle}
            </span>
            <span
              data-board-words
              className={cn(
                'truncate font-mono text-[10px] uppercase leading-[14px] tracking-[0.04em] text-muted-foreground transition-opacity',
                '[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within/row:opacity-100 [@media(hover:hover)]:group-hover/row:opacity-100',
                isRemoveFailed && 'text-destructive !opacity-100',
              )}
            >
              {isRemoveFailed ? t('simpleList.removeFailed') : words}
            </span>
          </span>
        </a>
      )}

      {!isEditing && (
        <div className="flex-none transition-opacity focus-within:opacity-100 group-hover/row:opacity-100 [&:has([aria-expanded=true])]:opacity-100 [@media(hover:hover)]:opacity-0">
          <ActionMenu
            label="Chat options"
            ariaLabel={`Chat options for ${row.sessionTitle}`}
            icon={MoreHorizontal}
            iconOnly
            variant="ghost"
            size="icon"
            triggerClassName="h-7 w-7 shrink-0 text-muted-foreground finger:h-11 finger:w-11"
            items={[
              { key: 'board-chat-rename', label: t('simpleList.rename'), icon: Edit2, onSelect: startRename },
              { key: 'board-chat-pin', label: row.pinned ? t('simpleList.unpin') : t('simpleList.pin'), icon: row.pinned ? PinOff : Pin, onSelect: onTogglePin },
              { key: 'board-chat-highlight', label: t('simpleList.highlight', { defaultValue: 'Highlight' }), icon: Highlighter, onSelect: onChooseHighlight },
              ...(onMoveToFolder === null ? [] : [{ key: 'board-chat-move', label: t('simpleList.moveToFolder'), icon: FolderInput, onSelect: onMoveToFolder }]),
              // Two entries, as on the list: Close keeps the transcript and can be undone from the Closed list, Delete takes it off disk.
              { key: 'board-chat-close', label: t('simpleList.close', { defaultValue: 'Close' }), icon: DoorClosed, showDividerBefore: true, onSelect: onClose },
              { key: 'board-chat-delete', label: t('simpleList.delete', { defaultValue: 'Delete permanently' }), icon: Trash2, isDanger: true, onSelect: onDelete },
            ]}
          />
        </div>
      )}
    </li>
  );
}
