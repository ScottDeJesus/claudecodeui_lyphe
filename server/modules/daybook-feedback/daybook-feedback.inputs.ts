import { NAME_PATTERN, writeArgv } from '@/modules/roadmap/index.js';

/**
 * What a press's body becomes, or the sentence that says which field is wrong (the act's 422, nothing run and nothing
 * read upstream). Pure: no process is spawned and no request is made here.
 */
export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

/** The three urgencies `bug file --priority` takes. */
const BUG_PRIORITIES = ['low', 'medium', 'high'] as const;
export type BugPriority = (typeof BUG_PRIORITIES)[number];

export type BugInput = { title: string; priority: BugPriority; words: string };

/** What a Feature's add runs: the plan's name, the title the card shows, the body and argv the roadmap's own write path built. */
export type FeatureInput = { name: string; title: string; addBody: Record<string, unknown>; argv: string[] };

export type AsideInput = { note: string | null };

const BUG_TITLE_MAX = 200;
const BUG_WORDS_MAX = 8000;
const ASIDE_NOTE_MAX = 500;

function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

function readObject(body: unknown): Record<string, unknown> | null {
  return typeof body === 'object' && body !== null && !Array.isArray(body) ? Object.fromEntries(Object.entries(body)) : null;
}

/** Whether a value is real text of at most `max` characters (code points, as the dispatcher counts). A NUL is refused: an argv cannot carry one. */
function isText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim() !== '' && isStorable(value) && [...value].length <= max;
}

/**
 * Text the Daybook will store: no NUL (an argv cannot carry one) and no lone surrogate (its outcome check refuses one
 * after the verb has already run, leaving a note that can never be decided). Under the `u` flag a paired surrogate is one
 * astral character, so `\p{Surrogate}` matches only a lone one.
 */
function isStorable(value: string): boolean {
  return !value.includes('\0') && !/\p{Surrogate}/u.test(value);
}

/** A Bug press: a title of 1 to 200 characters, a priority, and the words the ticket is filed with (kept verbatim). */
// Consumer: `daybook-feedback.acts.ts`.
export function readBugInput(body: unknown): Parsed<BugInput> {
  const fields = readObject(body);
  if (fields === null) return fail('the body must be a JSON object');
  const { title, words } = fields;
  const priority = BUG_PRIORITIES.find((candidate) => candidate === fields.priority);
  if (!isText(title, BUG_TITLE_MAX)) return fail(`title must be 1 to ${BUG_TITLE_MAX} characters`);
  if (priority === undefined) return fail('priority must be low, medium or high');
  if (!isText(words, BUG_WORDS_MAX)) return fail(`words must be 1 to ${BUG_WORDS_MAX} characters`);
  return { ok: true, value: { title: title.trim(), priority, words } };
}

/**
 * A Feature press: the epic (`arc`, a roadmap name) and the title and goal, which the roadmap's own fences judge —
 * the argv is `writeArgv`'s, so nothing a request carries can become a flag. `name` is the plan the note owns
 * (`daybook-note-<id>`), so a second press finds the first one's plan instead of adding another.
 */
// Consumer: `daybook-feedback.acts.ts`.
export function readFeatureInput(body: unknown, name: string, folder: string): Parsed<FeatureInput> {
  const fields = readObject(body);
  if (fields === null) return fail('the body must be a JSON object');
  const { arc } = fields;
  for (const field of ['title', 'goal']) {
    const value = fields[field];
    if (typeof value === 'string' && !isStorable(value)) return fail(`${field} must be text`);
  }
  if (typeof arc !== 'string' || !NAME_PATTERN.test(arc)) {
    return fail('arc must be 1 to 100 lowercase letters, digits or hyphens, starting with a letter or a digit');
  }
  const addBody = { kind: 'plan', name, title: fields.title, goal: fields.goal, parent: arc, repo: folder };
  const argv = writeArgv('add', addBody);
  if (typeof argv === 'string') return fail(argv);
  return { ok: true, value: { name, title: String(fields.title), addBody, argv } };
}

/** A Set aside press: one optional line of at most 500 characters; a blank one is none. */
// Consumer: `daybook-feedback.acts.ts`.
export function readAsideInput(body: unknown): Parsed<AsideInput> {
  const fields = readObject(body ?? {});
  if (fields === null) return fail('the body must be a JSON object');
  const { note } = fields;
  if (note === undefined || note === null) return { ok: true, value: { note: null } };
  if (typeof note !== 'string' || !isStorable(note) || [...note].length > ASIDE_NOTE_MAX) {
    return fail(`note must be text of at most ${ASIDE_NOTE_MAX} characters`);
  }
  return { ok: true, value: { note: note.trim() === '' ? null : note.trim() } };
}
