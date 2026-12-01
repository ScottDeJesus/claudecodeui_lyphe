import { readProposals } from '@/modules/kanban-dispatch/index.js';
import { kanbanBoardsService } from '@/modules/kanban/index.js';
import { readDispatcherJson, type DispatcherCommandDependencies } from '@/shared/dispatcher-command.js';
import type { BugProposalRecord } from '@/shared/hunt-types.js';
import { KANBAN_PRIORITIES, type KanbanPriority } from '@/shared/kanban-types.js';

/**
 * Arete's picture: `dispatcher arete show --json` read and checked field by field at this edge, so everything past it
 * trusts the type. The dispatcher owns every word and count in it (each counted at its read); this side decides none and
 * keeps only the keys the contract (`dispatcher shapes arete`) names. The one thing added here is `board`: her own
 * kanban board, which this server owns. A field it cannot read throws a sentence naming its path, and the lane keeps
 * its last good picture.
 */

/** The ceiling on one document: at most 50 tickets and her open proposals, well inside it. */
const ARETE_MAX_BUFFER = 4 * 1024 * 1024;

const DOCUMENT = 'dispatcher arete show --json';

/** The exits on which a `dispatcher arete` verb's first line is its refusal: the hunt verbs' form, 2 alone. */
export const ARETE_REFUSAL_EXITS: readonly number[] = [2];

const FREQUENCIES = ['off', 'daily', 'weekly', 'monthly'] as const;
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const OPENERS = ['schedule', 'go'] as const;
const RUN_STATES = ['open', 'closed'] as const;
/** Where one of her tickets stands; the same words key the standing's counts. */
const STANDINGS = ['awaiting', 'judging', 'todo', 'wont_do', 'unjudged', 'by_hand'] as const;
type AreteStanding = (typeof STANDINGS)[number];

/** How often she goes out by herself: a day only where one applies, and the crontab expression derived from it (none when off). */
type AreteSchedule =
  | { frequency: 'off'; day: null; time: string; cron: null }
  | { frequency: 'daily'; day: null; time: string; cron: string }
  | { frequency: 'weekly'; day: (typeof WEEKDAYS)[number]; time: string; cron: string }
  | { frequency: 'monthly'; day: number; time: string; cron: string };
type AreteSitting = {
  project: string;
  state: string;
  outcome: string | null;
  cause: string | null;
  started_at: string;
  deadline: string;
};
type AreteRun = {
  key: string;
  opened_by: (typeof OPENERS)[number];
  opened_at: string;
  minutes: number;
  minutes_left: number;
  state: (typeof RUN_STATES)[number];
  closed_at: string | null;
  why: string | null;
  filed: number;
  suggested: number;
  sitting: AreteSitting | null;
};
type AreteExpenseStanding = 'sound' | 'ticket' | 'owed' | 'outside';
const EXPENSE_STANDINGS: readonly AreteExpenseStanding[] = ['sound', 'ticket', 'owed', 'outside'];

type AreteExpenseEntry = {
  place: number;
  key: string;
  title: string;
  repo: string | null;
  cost_s: number;
  runs: number;
  how_often: string;
  source: string;
  system: string;
  standing: AreteExpenseStanding;
  studied_at: string | null;
  why: string | null;
};

type AreteExpense = { night: string; measured_at: string; window_days: number; total: number; owed: number; studied: number; entries: AreteExpenseEntry[] };

type AreteGround = {
  project: string;
  path: string;
  pass: number | null;
  state: string | null;
  total: number;
  covered: number;
  skipped: number;
  open: number;
  last_unit: string | null;
  last_marked_at: string | null;
};
type AreteTicket = {
  id: number;
  title: string;
  priority: KanbanPriority;
  project: string;
  filed_at: string;
  standing: AreteStanding;
  why: string | null;
  judged_at: string | null;
  card_state: string | null;
  board: string | null;
  card: string | null;
};

export type AretePicture = {
  generated_at: string;
  settings: {
    schedule: AreteSchedule;
    minutes: number;
    tickets: number;
    judges: number;
    include: string[];
    projects: Array<{ name: string; path: string; scouts: boolean }>;
    path: string;
    crontab: string | null;
  };
  run: { out: AreteRun | null; last: AreteRun | null };
  ground: AreteGround[];
  expense: AreteExpense | null;
  tickets: { standing: Record<AreteStanding, number>; items: AreteTicket[] };
  suggestions: { features: BugProposalRecord[]; epics: BugProposalRecord[] };
  /** Her board (`kanbanBoardsService.detectorBoard('arete')`, made on first use): Open Arete's board and Work on its own read it. */
  board: { id: string; name: string; autonomy: boolean };
};
/** The lane's frame: the picture whole, under its kind, with the moment it was sent. */
export type AreteStateEvent = { kind: 'arete_state'; at: number } & AretePicture;

/** One `dispatcher arete show --json`, read and checked, with her board added. Throws a sentence naming the field or the failure. */
export async function readAreteState(dependencies: DispatcherCommandDependencies): Promise<AretePicture> {
  const document = await readDispatcherJson(['arete', 'show', '--json'], dependencies, ARETE_MAX_BUFFER);
  // Checked first: a document that fails its check makes no board.
  const picture = readPicture(document);
  const board = kanbanBoardsService.detectorBoard('arete');
  return { ...picture, board: { id: board.id, name: board.name, autonomy: board.autonomy } };
}

function readPicture(value: unknown): Omit<AretePicture, 'board'> {
  const document = record(value, 'the document');
  const settings = record(document['settings'], 'settings');
  const run = record(document['run'], 'run');
  const tickets = record(document['tickets'], 'tickets');
  const standing = record(tickets['standing'], 'tickets.standing');
  const suggestions = record(document['suggestions'], 'suggestions');
  return {
    generated_at: text(document['generated_at'], 'generated_at'),
    settings: {
      schedule: readSchedule(settings['schedule'], 'settings.schedule'),
      minutes: count(settings['minutes'], 'settings.minutes'),
      tickets: count(settings['tickets'], 'settings.tickets'),
      judges: count(settings['judges'], 'settings.judges'),
      include: list(settings['include'], 'settings.include').map((glob, at) => text(glob, `settings.include[${at}]`)),
      projects: list(settings['projects'], 'settings.projects').map((entry, at) => {
        const where = `settings.projects[${at}]`;
        const project = record(entry, where);
        return { name: text(project['name'], `${where}.name`), path: text(project['path'], `${where}.path`), scouts: flag(project['scouts'], `${where}.scouts`) };
      }),
      path: text(settings['path'], 'settings.path'),
      crontab: textOrNull(settings['crontab'], 'settings.crontab'),
    },
    run: { out: orNull(run['out'], 'run.out', readRun), last: orNull(run['last'], 'run.last', readRun) },
    ground: list(document['ground'], 'ground').map((entry, at) => readGround(entry, `ground[${at}]`)),
    expense: orNull(document['expense'], 'expense', readExpense),
    tickets: {
      standing: {
        awaiting: count(standing['awaiting'], 'tickets.standing.awaiting'),
        judging: count(standing['judging'], 'tickets.standing.judging'),
        todo: count(standing['todo'], 'tickets.standing.todo'),
        wont_do: count(standing['wont_do'], 'tickets.standing.wont_do'),
        unjudged: count(standing['unjudged'], 'tickets.standing.unjudged'),
        by_hand: count(standing['by_hand'], 'tickets.standing.by_hand'),
      },
      items: list(tickets['items'], 'tickets.items').map((entry, at) => readTicket(entry, `tickets.items[${at}]`)),
    },
    // Her proposals are store_proposals.answer's rows, the same `bug proposals --json` prints: read by that listing's own reader.
    suggestions: {
      features: readProposals({ proposals: list(suggestions['features'], 'suggestions.features') }, `${DOCUMENT} suggestions.features`),
      epics: readProposals({ proposals: list(suggestions['epics'], 'suggestions.epics') }, `${DOCUMENT} suggestions.epics`),
    },
  };
}

function readSchedule(value: unknown, path: string): AreteSchedule {
  const schedule = record(value, path);
  const frequency = oneOf(schedule['frequency'], FREQUENCIES, `${path}.frequency`);
  const time = text(schedule['time'], `${path}.time`);
  switch (frequency) {
    case 'off':
      return { frequency, day: nothing(schedule['day'], `${path}.day`), time, cron: nothing(schedule['cron'], `${path}.cron`) };
    case 'daily':
      return { frequency, day: nothing(schedule['day'], `${path}.day`), time, cron: text(schedule['cron'], `${path}.cron`) };
    case 'weekly':
      return { frequency, day: oneOf(schedule['day'], WEEKDAYS, `${path}.day`), time, cron: text(schedule['cron'], `${path}.cron`) };
    case 'monthly':
      return { frequency, day: count(schedule['day'], `${path}.day`), time, cron: text(schedule['cron'], `${path}.cron`) };
    default: {
      const unreachable: never = frequency;
      return unreachable;
    }
  }
}

function readRun(value: unknown, path: string): AreteRun {
  const run = record(value, path);
  const at = (key: string): string => `${path}.${key}`;
  return {
    key: text(run['key'], at('key')),
    opened_by: oneOf(run['opened_by'], OPENERS, at('opened_by')),
    opened_at: text(run['opened_at'], at('opened_at')),
    minutes: count(run['minutes'], at('minutes')),
    minutes_left: count(run['minutes_left'], at('minutes_left')),
    state: oneOf(run['state'], RUN_STATES, at('state')),
    closed_at: textOrNull(run['closed_at'], at('closed_at')),
    why: textOrNull(run['why'], at('why')),
    filed: count(run['filed'], at('filed')),
    suggested: count(run['suggested'], at('suggested')),
    sitting: orNull(run['sitting'], at('sitting'), (sitting, where) => {
      const fields = record(sitting, where);
      return {
        project: text(fields['project'], `${where}.project`),
        state: text(fields['state'], `${where}.state`),
        outcome: textOrNull(fields['outcome'], `${where}.outcome`),
        cause: textOrNull(fields['cause'], `${where}.cause`),
        started_at: text(fields['started_at'], `${where}.started_at`),
        deadline: text(fields['deadline'], `${where}.deadline`),
      };
    }),
  };
}

function readGround(value: unknown, path: string): AreteGround {
  const ground = record(value, path);
  const at = (key: string): string => `${path}.${key}`;
  return {
    project: text(ground['project'], at('project')),
    path: text(ground['path'], at('path')),
    pass: orNull(ground['pass'], at('pass'), count),
    state: textOrNull(ground['state'], at('state')),
    total: count(ground['total'], at('total')),
    covered: count(ground['covered'], at('covered')),
    skipped: count(ground['skipped'], at('skipped')),
    open: count(ground['open'], at('open')),
    last_unit: textOrNull(ground['last_unit'], at('last_unit')),
    last_marked_at: textOrNull(ground['last_marked_at'], at('last_marked_at')),
  };
}

function readExpense(value: unknown, path: string): AreteExpense {
  const expense = record(value, path);
  const at = (key: string): string => `${path}.${key}`;
  return {
    night: text(expense['night'], at('night')),
    measured_at: text(expense['measured_at'], at('measured_at')),
    window_days: count(expense['window_days'], at('window_days')),
    total: count(expense['total'], at('total')),
    owed: count(expense['owed'], at('owed')),
    studied: count(expense['studied'], at('studied')),
    entries: list(expense['entries'], at('entries')).map((entry, index) => readExpenseEntry(entry, `${path}.entries[${index}]`)),
  };
}

function readExpenseEntry(value: unknown, path: string): AreteExpenseEntry {
  const entry = record(value, path);
  const at = (key: string): string => `${path}.${key}`;
  return {
    place: count(entry['place'], at('place')),
    key: text(entry['key'], at('key')),
    title: text(entry['title'], at('title')),
    repo: textOrNull(entry['repo'], at('repo')),
    cost_s: count(entry['cost_s'], at('cost_s')),
    runs: count(entry['runs'], at('runs')),
    how_often: text(entry['how_often'], at('how_often')),
    source: text(entry['source'], at('source')),
    system: text(entry['system'], at('system')),
    standing: oneOf(entry['standing'], EXPENSE_STANDINGS, at('standing')),
    studied_at: textOrNull(entry['studied_at'], at('studied_at')),
    why: textOrNull(entry['why'], at('why')),
  };
}

function readTicket(value: unknown, path: string): AreteTicket {
  const ticket = record(value, path);
  const at = (key: string): string => `${path}.${key}`;
  return {
    id: count(ticket['id'], at('id')),
    title: text(ticket['title'], at('title')),
    priority: oneOf(ticket['priority'], KANBAN_PRIORITIES, at('priority')),
    project: text(ticket['project'], at('project')),
    filed_at: text(ticket['filed_at'], at('filed_at')),
    standing: oneOf(ticket['standing'], STANDINGS, at('standing')),
    why: textOrNull(ticket['why'], at('why')),
    judged_at: textOrNull(ticket['judged_at'], at('judged_at')),
    card_state: textOrNull(ticket['card_state'], at('card_state')),
    board: textOrNull(ticket['board'], at('board')),
    card: textOrNull(ticket['card'], at('card')),
  };
}

type Fields = Record<string, unknown>;

function refuse(path: string, expected: string): never {
  throw new Error(`${DOCUMENT}: ${path} is not ${expected}`);
}

function record(value: unknown, path: string): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) refuse(path, 'an object');
  return value as Fields;
}

function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) refuse(path, 'a list');
  return value;
}

function text(value: unknown, path: string): string {
  if (typeof value !== 'string') refuse(path, 'text');
  return value;
}

function textOrNull(value: unknown, path: string): string | null {
  return value === null ? null : text(value, path);
}

function nothing(value: unknown, path: string): null {
  if (value !== null) refuse(path, 'null');
  return null;
}

function flag(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') refuse(path, 'true or false');
  return value;
}

function count(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) refuse(path, 'a whole count');
  return value;
}

function oneOf<T extends string>(value: unknown, words: readonly T[], path: string): T {
  const word = words.find((candidate) => candidate === value);
  if (word === undefined) refuse(path, `one of ${words.join(', ')}`);
  return word;
}

function orNull<T>(value: unknown, path: string, read: (value: unknown, path: string) => T): T | null {
  return value === null ? null : read(value, path);
}
