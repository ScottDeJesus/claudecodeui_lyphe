/**
 * What the ticket door reads back from the dispatcher, parsed once here at the edge: the open proposals' findings
 * (`bug proposals --json`), to tell whether a unit already has a proposal to join, and one detector's tickets
 * (`bug list --source <source> --all --json`). Each reader answers its typed value, or a sentence naming what it
 * could not read, never a half-read list.
 */

/** One ticket a detector filed, as `bug list --json` prints it, in the server's spelling. */
export type DetectorTicket = {
  id: number;
  state: string;
  title: string;
  keys: string[];
  board: string | null;
  card: string | null;
  filedAt: string;
  endedAt: string | null;
  word: string | null;
};

type Row = Record<string, unknown>;

function isRow(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The listing's rows: the dispatcher prints a bare list, or an object holding it under `key`. */
function rowsOf(printed: string, key: string): unknown[] | string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(printed);
  } catch (error) {
    return `the listing was not JSON: ${error instanceof Error ? error.message : String(error)}`;
  }
  if (Array.isArray(parsed)) return parsed;
  if (isRow(parsed) && Array.isArray(parsed[key])) return parsed[key] as unknown[];
  return `the listing holds no list of ${key}`;
}

function textOrNull(value: unknown): string | null | undefined {
  if (value === null) return null;
  return typeof value === 'string' ? value : undefined;
}

/** The id of the open proposal holding a finding on `unit`, null when none does, or why the listing could not be read. */
export function openProposalHolding(printed: string, unit: string): number | null | string {
  const rows = rowsOf(printed, 'proposals');
  if (typeof rows === 'string') return `bug proposals: ${rows}`;
  for (const [index, row] of rows.entries()) {
    if (!isRow(row) || typeof row.id !== 'number' || !Array.isArray(row.findings)) {
      return `bug proposals: proposal ${index} has no id or findings`;
    }
    if (row.state !== 'open') continue;
    if (row.findings.some((finding) => isRow(finding) && finding.unit === unit)) return row.id;
  }
  return null;
}

/** One open proposal a detector put, as the fix view reads it: its id, its title and the units its findings name. */
export type DetectorProposal = { id: number; title: string; units: string[] };

/** The open proposals whose source is `source`, or why the listing could not be read. */
export function readOpenProposals(printed: string, source: string): DetectorProposal[] | string {
  const rows = rowsOf(printed, 'proposals');
  if (typeof rows === 'string') return `bug proposals: ${rows}`;
  const open: DetectorProposal[] = [];
  for (const [index, row] of rows.entries()) {
    if (!isRow(row) || typeof row.id !== 'number' || !Array.isArray(row.findings)) {
      return `bug proposals: proposal ${index} has no id or findings`;
    }
    if (row.state !== 'open' || row.source !== source) continue;
    const units = row.findings.flatMap((finding) => (isRow(finding) && typeof finding.unit === 'string' ? [finding.unit] : []));
    open.push({ id: row.id, title: typeof row.title === 'string' ? row.title : '', units });
  }
  return open;
}

/** One printed ticket in the server's spelling, or the name of the first field it could not read. */
function ticketOf(row: unknown, at: string): DetectorTicket | string {
  if (!isRow(row)) return `${at} is not an object`;
  const { id, state, title } = row;
  if (typeof id !== 'number' || !Number.isInteger(id)) return `${at}.id`;
  if (typeof state !== 'string') return `${at}.state`;
  if (typeof title !== 'string') return `${at}.title`;
  const keys = Array.isArray(row.keys) ? row.keys : typeof row.key === 'string' ? [row.key] : row.key === null ? [] : undefined;
  if (keys === undefined || !keys.every((key): key is string => typeof key === 'string')) return `${at}.keys`;
  const board = textOrNull(row.board);
  const card = textOrNull(row.card);
  const filedAt = row.filed_at;
  const endedAt = textOrNull(row.ended_at);
  const word = textOrNull(row.word);
  if (board === undefined) return `${at}.board`;
  if (card === undefined) return `${at}.card`;
  if (typeof filedAt !== 'string') return `${at}.filed_at`;
  if (endedAt === undefined) return `${at}.ended_at`;
  if (word === undefined) return `${at}.word`;
  return { id, state, title, keys, board, card, filedAt, endedAt, word };
}

/** Every ticket of the listing, or a sentence naming the first field that could not be read. */
export function readDetectorTickets(printed: string): DetectorTicket[] | string {
  const rows = rowsOf(printed, 'tickets');
  if (typeof rows === 'string') return `bug list: ${rows}`;
  const tickets: DetectorTicket[] = [];
  for (const [index, row] of rows.entries()) {
    const ticket = ticketOf(row, `tickets[${index}]`);
    if (typeof ticket === 'string') return `bug list: could not read ${ticket}`;
    tickets.push(ticket);
  }
  return tickets;
}
