/*
 * THE DAYBOOK FEEDBACK LANE'S WIRE, as CloudCLI's lane relays the Daybook's /api/internal/feedback
 * (server/modules/daybook-feedback): a note Gina sent, the one decision it can hold, and the bodies of the three acts.
 * Read by src/modules/daybook-feedback, and by api.daybookFeedback in src/shared/api.ts.
 */

/** The door her note came through: the Cloudflare tunnel or the tailnet. */
export type GinaDoor = 'cloudflare' | 'tailnet';

/** What a note became: a bug on Gina's board, a feature on the roadmap, or set aside. */
export type GinaAct = 'bug' | 'feature' | 'aside';

/** One value of where she was: the page sends strings, numbers, booleans or null, 16 keys at most. */
export type GinaContextValue = string | number | boolean | null;

/** The decision a note holds: one per note, a row, never changed. */
export type GinaOutcome = {
  act: GinaAct;
  /** The ticket's number for a bug, the roadmap name for a feature, null set aside. Never drawn: the face names the title (INV-76). */
  ref: string | null;
  /** What he named it; null set aside. */
  title: string | null;
  /** His line on a note set aside; null otherwise. */
  note: string | null;
  /** Who decided it: the operator's login. */
  by: string;
  /** When, ISO 8601. */
  at: string;
};

/** One note, as the house reads it. */
export type GinaNote = {
  id: number;
  /** When she sent it, ISO 8601. */
  sent_at: string;
  /** Who sent it, as her door named her. */
  email: string;
  door: GinaDoor;
  /** Her words, whole: 1 to 4,000 characters. */
  words: string;
  /** Where she was when she sent it (the Daybook page's context). */
  context: Record<string, GinaContextValue>;
  /** Null while it waits. */
  outcome: GinaOutcome | null;
};

/** Which notes a read asks for: the waiting ones, or all of them. */
export type GinaNotesState = 'waiting' | 'all';

/** GET /api/daybook-feedback/notes: newest first, 200 at most, and how many wait in all. */
export type GinaNotesAnswer = { notes: GinaNote[]; waiting: number };

export type GinaPriority = 'low' | 'medium' | 'high';

/** POST /notes/:id/bug. */
export type GinaBugBody = { title: string; priority: GinaPriority; words: string };

/** POST /notes/:id/feature: `arc` is the epic's roadmap name. */
export type GinaFeatureBody = { arc: string; title: string; goal: string };

/** POST /notes/:id/aside: his line, when he wrote one. */
export type GinaAsideBody = { note?: string };

/** What a verb made when its record did not land (the act's 502): the same press then records it. */
export type GinaMade = { act: GinaAct; ref: string | null; title: string | null };
