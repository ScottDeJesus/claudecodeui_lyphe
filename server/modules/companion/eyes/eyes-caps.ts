import { parseStamp, shortDate } from './panel-words.js';

/**
 * The caps and the small words every eyes list and read says its lines with: how many lines a list shows, how long an
 * answer may be and still go whole, a capped list and its closing line, a time as he would say it, and who pressed. Pure: numbers and
 * strings in, strings out, and nothing heavier than `panel-words.ts` imported, so `line-words.ts` and the pure
 * `*-lines.ts` renderers take them without loading the companion's tools (and, through them, the server graph).
 * `eyes-answer.ts` re-exports every export here for its readers.
 */

//----------------- THE CAPS ------------

/** The most lines a list answers before it says how many it left out. Consumed by every eyes list (runs pass 15, pages 10 as their own `max`). */
export const LIST_MAX = 20;

/** An answer of this many characters or fewer is handed over whole; a longer one is digested. About 300 words: his "few hundred words". Consumed by `wholeOrDigest` and by the reads that decide how to render before they call it. */
export const INLINE_MAX_CHARACTERS = 2_000;

// ---------------------------

//----------------- LISTS AND HIS CLOCK ------------

/**
 * `lines` as the answer of a list: the first `max` lines, one per line, then "And <k> more; give a phrase to narrow."
 * when any were cut. An empty list answers `''`, because "nothing here" is said in each tool's own sentence.
 * `max` is a whole number of 1 or more. Consumed by every eyes list.
 */
export function cappedLines(lines: string[], max: number = LIST_MAX): string {
  if (!Number.isInteger(max) || max < 1) throw new RangeError(`cappedLines shows a whole number of lines, 1 or more; got ${max}.`);
  const shown = lines.slice(0, max);
  const left = lines.length - shown.length;
  return left > 0 ? [...shown, moreLine(left)].join('\n') : shown.join('\n');
}

/**
 * The closing line of a capped list, "And <k> more; give a phrase to narrow.", for `left` lines not shown (1 or more).
 * Consumed by `cappedLines` here, and by a list whose total is known without every line being held (a Kanban lane is read
 * one page at a time and counted by the board), which writes the same line for the number the board counted.
 */
export function moreLine(left: number): string {
  return `And ${left} more; give a phrase to narrow.`;
}

/** The hour and minute of `moment` on the box's own clock, `14:02`. */
const clockOf = (moment: Date): string => `${String(moment.getHours()).padStart(2, '0')}:${String(moment.getMinutes()).padStart(2, '0')}`;

/** Whether two moments fall on the same calendar day of the box's own clock. */
const sameDay = (a: Date, b: Date): boolean => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/**
 * A time as he would say it, on the box's local clock (PDT here): "today 14:02", "yesterday 09:10", else the date as the
 * panels write it, "Oct 27" (with the year, "Oct 27, 2025", when it is not this year). A shipping stamp of 02:34 UTC on
 * the 28th is therefore Oct 27, as he calls it. A stamp that does not parse is "at an unknown time"; a caller holding
 * epoch seconds converts them first. `now` is the moment "today" is judged against (the clock unless a showing sets it).
 * Consumed by every eyes read that says when.
 */
export function whenWords(iso: string, now: Date = new Date()): string {
  const moment = parseStamp(iso);
  if (moment === null) return 'at an unknown time';
  // A bare calendar day has no clock to say: it is the date, as the panels write it.
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso.trim())) return shortDate(iso, now) ?? 'at an unknown time';
  if (sameDay(moment, now)) return `today ${clockOf(moment)}`;
  // Yesterday by calendar, not by 24 hours: a day with a clock change is 23 or 25 hours long.
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameDay(moment, yesterday)) return `yesterday ${clockOf(moment)}`;
  return shortDate(iso, now) ?? 'at an unknown time';
}

//----------------- HIS DOORS ------------

/** The card's door names: `app:card`, its older name `app:panel`, and the Accept-when-cut press (`app:card · Accept when cut, pressed <ISO>`). */
const CARD_DOOR = /^app:(?:card|panel)(?:\s|$)/;

/** A chat's session id, which is what an approval from a chat records. */
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Who pressed, by the door's own name (a Map, so a name like `constructor` finds nothing). */
const DOOR_WORDS: ReadonlyMap<string, string> = new Map([
  ['app:card', 'on the card'],
  ['app:phone', 'on your phone'],
  ['app:kaylee', 'through Kaylee on your word'],
  ['cli', 'at the terminal'],
]);

/**
 * Who pressed, in words: `app:card` "on the card", `app:phone` "on your phone", `app:kaylee` "through Kaylee on your word",
 * `cli` "at the terminal", a session id "in a chat". The card's other spellings (`app:panel`, `app:card · Accept when cut, pressed
 * …`) are "on the card". A value that is none of these (the arc's own `arc's Accept (judgment)`) is said as the dispatcher wrote
 * it, "by <as written>", never guessed to be a chat; a blank or missing one is "by an unknown door". Consumed by the roadmap and
 * run reads (an approval, a history line).
 */
export function doorWords(by: string): string {
  const door = typeof by === 'string' ? by.trim() : '';
  if (door === '') return 'by an unknown door';
  const named = DOOR_WORDS.get(door);
  if (named !== undefined) return named;
  if (CARD_DOOR.test(door)) return 'on the card';
  return SESSION_ID.test(door) ? 'in a chat' : `by ${door}`;
}
