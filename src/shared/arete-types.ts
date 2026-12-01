import type { KanbanPriority } from '@/shared/kanban-types';
import type { RndSchedule } from '@/shared/rnd-types';
import type { BugProposal } from '@/shared/types';

/**
 * ARETE'S PICTURE, as GET /api/arete answers it and the arete_state frame carries it: the dispatcher's arete show --json key for
 * key, plus the board the server adds. Every number in it was counted at the read; nothing here is stored.
 * Read by the arete module's station (src/modules/arete) and by the R&D place's foot, for the count the Arete face wears.
 */

/** One project hunts.toml lists: hers first, in the order she scouts them, then the rest with scouts false. */
export type AreteProject = { name: string; path: string; scouts: boolean };

/** Her two lines, by the name the dispatcher's record gives each: arete is Optimizations, housekeeping is Housekeeping. Each has its own picture, read at /api/<name> and carried by the <name>_state frame. */
export type AreteLineName = 'arete' | 'housekeeping';

/** Her settings as charters/arete.toml holds them. The schedule's three words are the R&D scout's own (one home for both). */
export type AreteSettings = {
  schedule: RndSchedule;
  /** A run's limit, 15 to 600. */
  minutes: number;
  /** The tickets one run may file, 1 to 50. */
  tickets: number;
  /** Athena's judgments at once, 1 to 4. */
  judges: number;
  /** The files a sweep takes and the files it leaves, as patterns: carried by a line whose run is the file sweep. */
  include?: string[];
  exclude?: string[];
  projects: AreteProject[];
  path: string;
  crontab: string | null;
};

/** Her sitting inside a run: the project she is in. */
export type AreteSitting = { project: string; state: string; outcome: string | null; cause: string | null; started_at: string; deadline: string };

/** One run. key is a key for React, never shown (INV-76): a run is said by when it opened. */
export type AreteRun = {
  key: string;
  opened_by: 'schedule' | 'go';
  opened_at: string;
  minutes: number;
  minutes_left: number;
  state: string;
  closed_at: string | null;
  /** Why it closed, in the dispatcher's own words; null while it is out. */
  why: string | null;
  filed: number;
  suggested: number;
  /** The files this run removed without a card, on a line that removes any. */
  removed?: number;
  sitting: AreteSitting | null;
};

/** The file sweep in one project: the pass it is on and how far through it is. Drawn on a line whose run is the sweep, as Where she left off. */
export type AreteGround = {
  project: string;
  path: string;
  /** null, as is state, on a project she has not mapped yet. */
  pass: number | null;
  state: string | null;
  total: number;
  covered: number;
  skipped: number;
  open: number;
  last_unit: string | null;
  last_marked_at: string | null;
  /** The files of this pass a finder flagged that are still open: leads for her to check, never proof. */
  flagged?: number;
};

/** Where an entry of her expense list stands: studied and sound, studied into a ticket, still hers to study, or in a repo she does not scout. */
export type AreteExpenseStanding = 'sound' | 'ticket' | 'owed' | 'outside';

/** One entry of the expense list: what costs this machine CPU, measured from its own records. how_often, source and system are the dispatcher's words. */
export type AreteExpenseEntry = {
  place: number;
  key: string;
  title: string;
  /** The project whose folder holds it, or null where none does. */
  repo: string | null;
  /** CPU seconds over the list's window. */
  cost_s: number;
  runs: number;
  how_often: string;
  source: string;
  system: string;
  standing: AreteExpenseStanding;
  studied_at: string | null;
  /** The first line of what she recorded once she studied it, else null. */
  why: string | null;
};

/** The list her newest run worked, ranked when it opened. night is a key, never shown. entries are its top, most expensive first. */
export type AreteExpense = { night: string; measured_at: string; window_days: number; total: number; owed: number; studied: number; entries: AreteExpenseEntry[] };

/** Where a ticket of hers stands: with Athena (awaiting, judging), decided (todo, wont_do), not judged after her tries, or moved by hand. */
export type AreteStanding = 'awaiting' | 'judging' | 'todo' | 'wont_do' | 'unjudged' | 'by_hand';

/** One ticket she filed. id is a key, never shown; board and card are null until her board has taken it. why is Athena's reasoning, or the cause of a judgment that failed. */
export type AreteTicket = {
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
  /** On a batch ticket: the lines it holds, and how many of them Athena struck. */
  lines?: number;
  struck?: number;
};

/** An open proposal of hers as the dispatcher prints it: a feature too big for one card, or an epic. */
export type AreteSuggestion = Omit<BugProposal, 'kind' | 'boardName'> & { kind: BugProposal['kind'] | 'epic' };

/** Her board, added by the server (kanbanBoardsService.detectorBoard('arete'), made on its first read): today never null; null is kept so a
 *  server that stops making it on read breaks no reader. */
export type AreteBoard = { id: string; name: string; autonomy: boolean };

/** One file a run removed without a card: empty or leftover, tracked and committed, so git still holds it. id is a key and run its run's key, never shown; reason is the dispatcher's words; restored_at is when it was brought back, else null. */
export type AreteRemoval = { id: number; run: string; project: string; unit: string; reason: string; removed_at: string; restored_at: string | null };

export type AretePicture = {
  generated_at: string;
  settings: AreteSettings;
  run: { out: AreteRun | null; last: AreteRun | null };
  /** The file sweep, one row a project she scouts, in her order. */
  ground: AreteGround[];
  /** The expense list her newest run worked; null before any run ranked one. */
  expense: AreteExpense | null;
  /** What her runs removed without a card, newest first, at most 50: carried by a line that removes. */
  removed?: AreteRemoval[];
  /** items is newest first, at most 50; standing counts every ticket of hers. */
  tickets: { standing: Record<AreteStanding, number>; items: AreteTicket[] };
  suggestions: { features: AreteSuggestion[]; epics: AreteSuggestion[] };
  board: AreteBoard | null;
};

/** The lane's frame: the picture whole, under its kind, with the moment it was sent. */
export type AreteStateEvent = { kind: 'arete_state' | 'housekeeping_state'; at: number } & AretePicture;

/** A change from her settings sheet, as PUT /api/arete/settings takes it: at least one field; projects is the whole order she scouts. */
export type AreteSettingsChange = {
  frequency?: AreteSettings['schedule']['frequency'];
  day?: string | number;
  time?: string;
  minutes?: number;
  tickets?: number;
  judges?: number;
  projects?: string[];
  include?: string[];
  exclude?: string[];
};
