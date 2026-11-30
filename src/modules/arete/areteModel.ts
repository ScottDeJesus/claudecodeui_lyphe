import type { AretePicture, AreteProject, AreteStanding } from '@/shared/arete-types';

/** The one read, as the station draws it: not read yet, not answering, or her picture (failure says why a later read did not land, and the page stays drawn under it). */
export type AreteRead =
  | { status: 'loading' }
  | { status: 'unreachable'; sentence: string }
  | { status: 'ready'; picture: AretePicture; failure: string | null };

/** Where a press was made, so its wait and its refusal are shown at that place and nowhere else. */
export type AreteWhere = 'head' | 'ticket' | 'schedule' | 'minutes' | 'tickets' | 'judges' | 'launch' | 'autonomy' | 'projects';
/** The press that is out. ticket names the row when where is ticket (a key, never shown). */
export type AreteBusy = { where: AreteWhere; ticket: number | null };
/** The dispatcher's own sentence for the press it refused. */
export type AreteRefusal = { where: AreteWhere; ticket: number | null; sentence: string };
export type AreteWrites = { busy: AreteBusy | null; refusal: AreteRefusal | null };

/** Her two launch rows: arete.scout and arete.judge. */
export type AreteLaunchKind = 'scout' | 'judge';
/** One slot of a launch row, as AgentLaunchChoice reads it. */
export type AreteLaunchSlot = { choices: string[]; current: string | null; pinned: boolean; defaultWord: string | null };
export type AreteLaunch = Record<AreteLaunchKind, { model: AreteLaunchSlot; effort: AreteLaunchSlot }>;

/** The row that is open: a ticket in the board's drawer, or a suggestion in the board's proposal. */
export type AreteOpen = { kind: 'ticket' | 'suggestion'; id: number };

/** Every ticket of hers, wherever it stands. */
export function totalOf(standing: Record<AreteStanding, number>): number {
  return standing.awaiting + standing.judging + standing.todo + standing.wont_do + standing.unjudged + standing.by_hand;
}

/** The first line of a reasoning that holds words, or null. */
export function firstLine(text: string | null): string | null {
  if (text === null) return null;
  const line = text.split('\n').map((each) => each.trim()).find((each) => each !== '');
  return line === undefined ? null : line;
}

/** The name of the project a folder belongs to: the listed project whose folder holds it, else the folder's own name. */
export function projectNameOf(path: string, projects: AreteProject[]): string {
  const holding = projects
    .filter((project) => path === project.path || path.startsWith(project.path + '/'))
    .sort((a, b) => b.path.length - a.path.length)[0];
  if (holding !== undefined) return holding.name;
  const parts = path.split('/').filter((part) => part !== '');
  return parts[parts.length - 1] ?? path;
}
