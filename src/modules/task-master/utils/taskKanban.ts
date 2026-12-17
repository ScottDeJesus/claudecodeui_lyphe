import type { TFunction } from 'i18next';

import type { TaskKanbanColumn, TaskMasterTask, Tone } from '@/shared/types';

/**
 * The board's columns, in the order a task moves through them.
 *
 * `titleKey` is the ONLY place a status is given words, so the column heading and the badge on
 * a card in it always read the same. The tone is what the heading and the badge are painted
 * with; there is no colour here, because a screen does not choose colours — it names a state
 * and the `[data-tone]` block in tokens.css decides what that looks like.
 */
const KANBAN_COLUMN_CONFIG = [
  { id: 'pending', titleKey: 'kanban.pending', status: 'pending' },
  { id: 'in-progress', titleKey: 'kanban.inProgress', status: 'in-progress' },
  { id: 'review', titleKey: 'kanban.review', status: 'review' },
  { id: 'done', titleKey: 'kanban.done', status: 'done' },
  { id: 'blocked', titleKey: 'kanban.blocked', status: 'blocked' },
  { id: 'deferred', titleKey: 'kanban.deferred', status: 'deferred' },
  { id: 'cancelled', titleKey: 'kanban.cancelled', status: 'cancelled' },
] as const;

/** Always shown, even with nothing in them, because they are the workflow the board is for. */
const CORE_WORKFLOW_STATUSES = new Set(['pending', 'in-progress', 'done']);

/**
 * What each task status means in the app's five-tone vocabulary.
 *
 * Read by TaskBoardContent for the column headings and by TaskCard for the badge on a tile —
 * one map, so the two can never disagree about what a status is. `blocked` is warn rather
 * than danger: it is work waiting, not something destroyed or refused, and red is kept for
 * those (doctrine §5).
 */
const TASK_STATUS_TONE = new Map<string, Tone>([
  ['pending', 'neutral'],
  ['in-progress', 'info'],
  ['review', 'warn'],
  ['done', 'positive'],
  ['blocked', 'warn'],
  ['deferred', 'neutral'],
  ['cancelled', 'neutral'],
]);

/**
 * The status a task is filed under: its own as tasks.json spells it, less any padding, or
 * `pending` when it has none (missing or blank).
 *
 * A status is an open string. tasks.json can hold one outside the seven (`completed`,
 * `in_progress`, a typo, one a newer TaskMaster invented), and it is kept as written, never
 * folded into a known one: its column heading and its badge show what the file says. The
 * tone, the badge and the columns all read a status through here, so they cannot disagree.
 */
export function taskStatusKey(status: unknown): string {
  const written = String(status ?? '').trim();
  return written === '' ? 'pending' : written;
}

/**
 * The priority a task is filed under: its own as tasks.json spells it, less any padding, or
 * `medium` when it has none (missing or blank). The filter, the sorter, the card and the
 * detail modal all read a priority through here, so a task with none is the same "medium"
 * to every one of them.
 */
export function taskPriorityKey(priority: unknown): string {
  const written = String(priority ?? '').trim();
  return written === '' ? 'medium' : written;
}

/** The tone of a task status: neutral for one outside the seven. */
export function taskStatusTone(status?: string): Tone {
  return TASK_STATUS_TONE.get(taskStatusKey(status)) ?? 'neutral';
}

/**
 * The mark that goes beside a tone, so a state survives with the colour drained out
 * (doctrine §6). These are the `--tone-glyph` values from tokens.css: Badge paints the tone
 * but does not draw the glyph, so a caller that needs one spells it.
 */
const TONE_MARK: Record<Tone, string> = {
  neutral: '·',
  info: '●',
  positive: '✓',
  warn: '▲',
  danger: '✕',
};

/**
 * The words a status is shown with, on its column heading and on a card's badge alike: a known
 * status's own words, any other status as written. A written status that spells a known
 * heading's words (`Done`, `Not started`) keeps the quotes tasks.json gives it, so two columns
 * never read the same.
 */
function taskStatusWords(key: string, t: TFunction<'tasks'>): string {
  const known = KANBAN_COLUMN_CONFIG.find((column) => column.status === key);
  if (known) {
    return t(known.titleKey);
  }
  return KANBAN_COLUMN_CONFIG.some((column) => t(column.titleKey) === key) ? `"${key}"` : key;
}

/** A status as a card should show it: its mark and the same words its column heading uses. */
export function taskStatusLabel(status: string | undefined, t: TFunction<'tasks'>): string {
  const key = taskStatusKey(status);
  return `${TONE_MARK[taskStatusTone(key)]} ${taskStatusWords(key, t)}`;
}

/**
 * The board's columns for these tasks, every task in exactly one of them.
 *
 * The seven known columns come first, in workflow order: the core three always, the others
 * only while they hold a task. After them comes one column for each status outside the seven,
 * headed with the status as written and painted neutral, so the board shows every task the
 * list shows. Those columns stand in name order, not in the order the tasks arrive: the tasks
 * arrive sorted by whatever the toolbar says, and a column must not move when the sort does.
 */
export function buildKanbanColumns(tasks: TaskMasterTask[], t: TFunction<'tasks'>): TaskKanbanColumn[] {
  // A Map, not an object: a status is whatever tasks.json says, `constructor` included.
  const tasksByStatus = new Map<string, TaskMasterTask[]>();
  for (const task of tasks) {
    const status = taskStatusKey(task.status);
    const group = tasksByStatus.get(status);
    if (group) {
      group.push(task);
    } else {
      tasksByStatus.set(status, [task]);
    }
  }

  const known: TaskKanbanColumn[] = KANBAN_COLUMN_CONFIG.filter(
    (column) => tasksByStatus.has(column.status) || CORE_WORKFLOW_STATUSES.has(column.status),
  ).map((column) => ({
    id: column.id,
    title: t(column.titleKey),
    status: column.status,
    tasks: tasksByStatus.get(column.status) ?? [],
  }));

  const unknown: TaskKanbanColumn[] = Array.from(tasksByStatus)
    .filter(([status]) => !KANBAN_COLUMN_CONFIG.some((column) => column.status === status))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([status, group]) => ({ id: status, title: taskStatusWords(status, t), status, tasks: group }));

  return [...known, ...unknown];
}
