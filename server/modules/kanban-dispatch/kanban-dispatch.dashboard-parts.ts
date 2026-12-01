/**
 * The Bugs route's tickets part, `dispatcher bug stats`, is printed by another program, so it is read
 * once here, field by field, into the types the screen draws (its cases part is read by
 * `@/shared/cases-stats.js`). A body this build cannot read is refused by name: the refusal is one
 * sentence naming the field, the route hands it to the screen as that part's `error`, and only that
 * part's section goes blank. A body that does not match is another build of the producer, not a torn
 * file, so no field is coerced to a default to hide the difference.
 */

import { each, field, isCount, isRecord, isText, need } from '@/shared/document-fields.js';

/** One ticket source's counts, as `dispatcher bug stats --days N --json` prints it in `by_source`. */
export type TicketSourceStats = {
  source: string;
  filed: number;
  open: number;
  fixed: number;
  cleared: number;
  closed: number;
};

/** A ticket in `unplaced`, as `dispatcher bug stats --days N --json` prints it. */
export type UnplacedTicket = { id: number; title: string; path: string; filed_at: string };

/** What `dispatcher bug stats --days N --json` prints: the sources, the unplaced tickets, and the ones that came back. */
export type TicketStats = {
  days: number;
  by_source: TicketSourceStats[];
  unplaced: UnplacedTicket[];
  came_back: { reopened: number; regressions: number };
};


export function readTicketStats(body: unknown, document: string): TicketStats {
  const top = need(body, isRecord, 'body', document);
  const days = need(field(top, 'days'), isCount, 'days', document);
  let sourceIndex = 0;
  const bySource = each(
    field(top, 'by_source'),
    'by_source',
    (entry) => readSource(entry, `by_source[${sourceIndex++}]`, document),
    document,
  );
  let unplacedIndex = 0;
  const unplaced = each(
    field(top, 'unplaced'),
    'unplaced',
    (entry) => readUnplaced(entry, `unplaced[${unplacedIndex++}]`, document),
    document,
  );
  const cameBack = need(field(top, 'came_back'), isRecord, 'came_back', document);
  const reopened = need(field(cameBack, 'reopened'), isCount, 'came_back.reopened', document);
  const regressions = need(field(cameBack, 'regressions'), isCount, 'came_back.regressions', document);
  return { days, by_source: bySource, unplaced, came_back: { reopened, regressions } };
}

function readSource(raw: unknown, at: string, document: string): TicketSourceStats {
  const row = need(raw, isRecord, at, document);
  return {
    source: need(field(row, 'source'), isText, `${at}.source`, document),
    filed: need(field(row, 'filed'), isCount, `${at}.filed`, document),
    open: need(field(row, 'open'), isCount, `${at}.open`, document),
    fixed: need(field(row, 'fixed'), isCount, `${at}.fixed`, document),
    cleared: need(field(row, 'cleared'), isCount, `${at}.cleared`, document),
    closed: need(field(row, 'closed'), isCount, `${at}.closed`, document),
  };
}

function readUnplaced(raw: unknown, at: string, document: string): UnplacedTicket {
  const row = need(raw, isRecord, at, document);
  return {
    id: need(field(row, 'id'), isCount, `${at}.id`, document),
    title: need(field(row, 'title'), isText, `${at}.title`, document),
    path: need(field(row, 'path'), isText, `${at}.path`, document),
    filed_at: need(field(row, 'filed_at'), isText, `${at}.filed_at`, document),
  };
}
