//----------------- THE WORDS A BUG IS FILED WITH ------------
// The Bug form of Cerberus's Gina face prefills its words from here: her words, then where and when she sent them and
// from where on the screen, so the ticket reads whole to whoever picks it up. Pure and client-safe; it imports nothing
// from `server/`. The server never builds these words — the operator edits them in the form and the act files what was sent.

/** The context a note carries (the Daybook stores it as sent: strings, numbers, booleans or null, at most 16 keys). */
export type GinaNoteContext = Record<string, string | number | boolean | null>;

/** The facts of a note the words are made from; the Daybook's note, as the lane answers it. */
export type GinaNoteFacts = {
  id: number;
  sent_at: string;
  email: string;
  door: string;
  words: string;
  context: GinaNoteContext;
};

/** Gina is in California: the day, date and time are told as she lived them. */
const LOS_ANGELES_TIME_ZONE = 'America/Los_Angeles';

const WHEN_SENT_FORMAT = new Intl.DateTimeFormat('en-US', {
  timeZone: LOS_ANGELES_TIME_ZONE,
  weekday: 'long',
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
});

// A Map, not an object: the view is the browser's word and "constructor" must not read off Object.prototype.
const VIEW_WORDS = new Map<string, string>([
  ['all', 'looking at every visit'],
  ['gaps', 'looking at the gaps'],
  ['checks', 'looking at the checks'],
]);

function textOf(context: GinaNoteContext, key: string): string | null {
  const value = context[key];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

/** What the screen was showing when she sent the note, in a clause per fact the context holds; `not recorded` when it holds none. */
// Consumer: `buildBugWords` below, and the Gina face's sheet of one note (`Where she was`).
export function describeWhereSheWas(context: GinaNoteContext): string {
  const periodEnd = textOf(context, 'period_end');
  const month = textOf(context, 'ym');
  const view = textOf(context, 'view');
  const techs = textOf(context, 'techs');
  const visit = textOf(context, 'visit');
  const layout = textOf(context, 'layout');
  const width = typeof context.width === 'number' ? context.width : null;
  const clauses = [
    context.scope === 'period' && periodEnd !== null ? `the pay period ending ${periodEnd}` : null,
    context.scope === 'month' && month !== null ? `the month ${month}` : null,
    view === null ? null : (VIEW_WORDS.get(view) ?? `looking at ${view}`),
    techs === null ? null : `filtered to ${techs}`,
    visit === null ? null : `with the visit ${visit} open`,
    layout === null ? null : `on the ${layout} layout${width === null ? '' : `, ${width} px wide`}`,
  ];
  const told = clauses.filter((clause): clause is string => clause !== null);
  return told.length === 0 ? 'not recorded' : told.join(', ');
}

/** The day, date and time in Los Angeles, as `Friday, December 18, 2026 at 6:30 AM PST`; the text as it came when it is no date. */
function whenSent(sentAt: string): string {
  const sent = new Date(sentAt);
  return Number.isNaN(sent.getTime()) ? sentAt : WHEN_SENT_FORMAT.format(sent);
}

/** `Gina sent this from the Daybook on Friday, December 18, 2026 at 6:30 AM PST.`: the line that says a note was hers, under a Bug's words and a Feature's goal. */
export function ginaSentLine(sentAt: string): string {
  return `Gina sent this from the Daybook on ${whenSent(sentAt)}.`;
}

/**
 * The Bug's default words: her words verbatim, a blank line, then three lines saying when she sent it, where she was
 * and which note and door it came through.
 */
// Consumer: the Gina face's Bug form (`src/modules/daybook-feedback`), which prefills its words from it and leaves them his to edit.
export function buildBugWords(note: GinaNoteFacts): string {
  return [
    note.words,
    '',
    ginaSentLine(note.sent_at),
    `Where she was: ${describeWhereSheWas(note.context)}.`,
    `Note ${note.id}, sent by ${note.email} through ${note.door}.`,
  ].join('\n');
}
