import { ChevronsUpDown, Plus } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type { KanbanBoard } from '@/shared/kanban-types';
import { Button, Rule } from '@/shared/ui';
import { OWNS_ESCAPE } from '@/shared/ui/overlayEscape';
import { cn } from '@/shared/utils';

type BugBoardPickerProps = {
  boards: KanbanBoard[];
  /** The board on screen, or null while there is none. */
  currentId: string | null;
  onChoose: (boardId: string) => void;
  /** Opens the dialog that makes a board. */
  onNew: () => void;
};

/**
 * WHICH BOARD THE BUGS SCREEN SHOWS, and the way to another: the board's name behind a small caption, as a button, and under it
 * the boards as a list to choose from.
 * - THE PRESS says "Board" in the caption's capitals and the board's name in the ink, with the two-way chevron of a thing that is
 *   one of several. It is the kit's outlined Button, so it stands with the screen's other presses.
 * - THE LIST is headed by a Rule with how many boards there are. Each board is a row: a small light that is lit while the board is
 *   on and a bare ring while it is off, its name, and a quiet line of what it is
 *   (on or off, its repositories, whose board it is when a detector owns it). The board on screen is in the strong ink with the
 *   mark at its row's start, as the place you are on is marked everywhere else. No wash and no tick: the accent stays for a word
 *   that is owed.
 * - NEW BOARD is a real button at the list's foot, behind a hairline: it makes a thing, it is not one of the choices.
 *
 * It behaves as the picker it replaces did: a press outside or Escape closes it (Escape hands focus back to the press), the list
 * opens on the board on screen, the arrows, Home and End walk the rows, Enter or Space chooses, Tab closes it. Choosing writes
 * the one global `current_board` setting through `onChoose`; nothing here is scoped to a project.
 *
 * Used by `KanbanPanel`, under the place's strip.
 */
export function BugBoardPicker({ boards, currentId, onChoose, onNew }: BugBoardPickerProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const current = boards.find((board) => board.id === currentId) ?? null;
  const label = t('kanban.board.switcher');

  // Opened, the list stands on the board on screen: scrolled to it and focused, so the arrows start from where the reader is.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!open || list === null) return;
    const chosen = list.querySelector<HTMLElement>('[aria-selected="true"]') ?? list.querySelector<HTMLElement>('[role="option"]');
    if (chosen !== null) list.scrollTop = chosen.offsetTop - (list.clientHeight - chosen.offsetHeight) / 2;
    chosen?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event: PointerEvent) => {
      // Any press off the picker closes it, the hoop's included: the scene under it keeps its own Openings up through a
      // press, and a list left standing over a turning hoop is in the way.
      if (rootRef.current !== null && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    // Heard on the way down: the hoop under the list keeps its own presses to itself, and a press on it is a press outside.
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const choose = (boardId: string) => {
    setOpen(false);
    triggerRef.current?.focus();
    if (boardId !== currentId) onChoose(boardId);
  };

  const walk = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Tab') {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : null;
    if (step === null && event.key !== 'Home' && event.key !== 'End') return;
    const rows = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="option"]'));
    const at = rows.indexOf(document.activeElement as HTMLElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1 : Math.max(0, Math.min(rows.length - 1, at + (step ?? 0)));
    event.preventDefault();
    rows[next]?.focus();
  };

  // What a board is, in a few quiet words: on or off, then its repositories, or whose board it is.
  const wordsOf = (board: KanbanBoard) => {
    const parts = [board.autonomy ? t('kanban.board.picker.on', { defaultValue: 'On' }) : t('kanban.board.picker.off', { defaultValue: 'Off' })];
    if (board.detector !== null) parts.push(t('kanban.board.picker.detector', { defaultValue: "{{name}}'s board", name: board.detector === 'cerberus' ? 'Cerberus' : 'Arete' }));
    else if (board.repos.length > 0) parts.push(t('kanban.board.picker.repos', { defaultValue_one: '{{count}} repository', defaultValue_other: '{{count}} repositories', count: board.repos.length }));
    return parts.join(' · ');
  };

  return (
    <div ref={rootRef} className="relative inline-block max-w-full" data-bug-board-picker="">
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        className="h-9 max-w-full gap-2.5 px-3 finger:h-11"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={current === null ? label : `${label}: ${current.name}`}
        onClick={() => setOpen((was) => !was)}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' || open) return;
          event.preventDefault();
          setOpen(true);
        }}
      >
        <span className="flex-none font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground" aria-hidden="true">{label}</span>
        <span className={cn('min-w-0 truncate text-sm font-medium', current === null ? 'text-muted-foreground' : 'text-foreground')}>
          {current?.name ?? t('kanban.board.noBoard')}
        </span>
        <ChevronsUpDown className="size-3.5 flex-none text-muted-foreground" aria-hidden="true" />
      </Button>

      {open && (
        <div
          className="absolute left-0 top-full z-50 mt-1.5 flex max-h-[min(30rem,70dvh)] w-[min(20rem,calc(100vw-1.5rem))] flex-col rounded-lg border border-border bg-background px-3 pb-3 pt-2.5 shadow-xl"
          onKeyDown={walk}
          data-bug-board-list=""
          {...OWNS_ESCAPE}
        >
          <Rule end={boards.length.toLocaleString()}>{t('kanban.board.picker.title', { defaultValue: 'Boards' })}</Rule>
          <ul ref={listRef} id={listId} role="listbox" aria-label={label} className="relative -mx-1 mt-1.5 min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {boards.map((board) => {
              const here = board.id === currentId;
              return (
                <li
                  key={board.id}
                  role="option"
                  aria-selected={here}
                  tabIndex={0}
                  data-bug-board-row={board.id}
                  className={cn(
                    'relative grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 rounded-md py-2 pl-3 pr-2 outline-none finger:min-h-11',
                    'hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-1 focus-visible:ring-ring',
                  )}
                  onClick={() => choose(board.id)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return;
                    event.preventDefault();
                    choose(board.id);
                  }}
                >
                  {/* The place you are on: the mark at the row's start, as on the rail. */}
                  {here && <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-primary" data-bug-board-here="" aria-hidden="true" />}
                  {/* Lit while the board is on, a bare ring while it is off. A round light, so it is never read as a box to tick. */}
                  <span
                    className={cn('size-2 flex-none rounded-full', board.autonomy ? 'bg-foreground shadow-[0_0_0_3px_color-mix(in_oklab,var(--ink)_14%,transparent)]' : 'border border-muted-foreground/70')}
                    data-bug-board-tile={board.autonomy ? 'on' : 'off'}
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <span className={cn('block truncate text-sm', here ? 'font-semibold text-foreground' : 'font-medium text-foreground/90')}>{board.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{wordsOf(board)}</span>
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="mt-2 border-t border-border pt-2.5">
            <Button
              type="button"
              variant="outline"
              className="h-9 w-full justify-start gap-2 finger:h-11"
              onClick={() => {
                setOpen(false);
                onNew();
              }}
            >
              <Plus className="size-4" aria-hidden="true" />
              {t('kanban.board.newBoard')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
