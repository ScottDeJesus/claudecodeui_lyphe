import type { GinaAct, GinaMade, GinaNote, GinaNotesState, GinaOutcome } from '@/shared/daybook-feedback-types';
import type { RoadmapPicture } from '@/shared/roadmap-types';

/*
 * THE GINA FACE'S MODEL: the shapes its parts are handed (the read, an act's state, an epic) and the order the list
 * keeps. Pure: nothing here reads, holds or draws.
 */

/** Why the notes cannot be read, from the lane's 503: the Daybook does not answer, or its secret cannot be read. */
export type GinaTrouble = 'daybook' | 'secret';

/** The face's read of the notes. `held` turns true 150 ms into a read, so a fast one never flashes the loading line. */
export type GinaRead =
  | { phase: 'loading'; held: boolean }
  | { phase: 'trouble'; trouble: GinaTrouble; detail: string | null }
  | { phase: 'ready'; notes: GinaNote[]; waiting: number };

/** One act's press: running, refused with the house's words, or made but not recorded (502: pressing again records it). */
export type GinaActState =
  | { phase: 'idle' }
  | { phase: 'running'; act: GinaAct }
  | { phase: 'refused'; act: GinaAct; words: string }
  | { phase: 'unmade'; act: GinaAct; made: GinaMade };

/** One epic a feature can go under, as the roadmap's picture holds it. */
export type GinaEpic = {
  /** Its roadmap name: the feature's `arc`. */
  name: string;
  title: string;
  /** The roadmap and the milestone it stands in, by their titles. */
  roadmap: string;
  milestone: string;
};

/** The list's order: the waiting notes oldest first, so the longest waiting stands on top; under All the decided ones after them, newest first. */
export function orderNotes(notes: readonly GinaNote[], state: GinaNotesState): { waiting: GinaNote[]; decided: GinaNote[] } {
  const age = (a: GinaNote, b: GinaNote) => Date.parse(a.sent_at) - Date.parse(b.sent_at);
  return {
    waiting: notes.filter((note) => note.outcome === null).sort(age),
    decided: state === 'all' ? notes.filter((note) => note.outcome !== null).sort((a, b) => age(b, a)) : [],
  };
}

/** The epics grouped by roadmap, then by milestone, each group where its first epic stood in the picture. */
export function groupEpics(epics: readonly GinaEpic[]): GinaEpic[] {
  const roadmaps = new Map<string, Map<string, GinaEpic[]>>();
  for (const epic of epics) {
    const milestones = roadmaps.get(epic.roadmap) ?? new Map<string, GinaEpic[]>();
    milestones.set(epic.milestone, [...(milestones.get(epic.milestone) ?? []), epic]);
    roadmaps.set(epic.roadmap, milestones);
  }
  return [...roadmaps.values()].flatMap((milestones) => [...milestones.values()].flat());
}

/** A decision this press recorded: held beside the note that was open, so the sheet says what it became before the list is read again. */
export type GinaRecorded = { id: number; outcome: GinaOutcome };

/**
 * The note on the sheet: the listed one, else the one as it stood when it was opened (a decided note leaves the Waiting
 * list while his sheet is still on it), carrying the decision just recorded until the list holds it too.
 */
export function noteOnSheet(notes: readonly GinaNote[], opened: GinaNote | null, openId: number | null, recorded: GinaRecorded | null): GinaNote | null {
  if (openId === null) return null;
  const note = notes.find((candidate) => candidate.id === openId) ?? (opened?.id === openId ? opened : null);
  if (note === null) return null;
  return note.outcome === null && recorded?.id === note.id ? { ...note, outcome: recorded.outcome } : note;
}

/** Every epic of the roadmap's picture that is not complete, by the titles of its roadmap and milestone, in the picture's order. */
export function openEpicsOf(picture: RoadmapPicture): GinaEpic[] {
  return picture.roadmaps.flatMap((roadmap) => roadmap.milestones.flatMap((milestone) => milestone.epics
    .filter((epic) => epic.word !== 'complete')
    .map((epic) => ({ name: epic.name, title: epic.title, roadmap: roadmap.title, milestone: milestone.title }))));
}
