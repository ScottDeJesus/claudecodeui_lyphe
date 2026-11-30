import { cerberusCatalogDb, cerberusFixActsDb, cerberusRedAlertsDb, cerberusRunsDb } from '@/modules/database/index.js';
import { readDispatcherState } from '@/modules/dispatcher/index.js';
import { detectorProposals, detectorTickets, type DetectorProposal, type DetectorTicket } from '@/modules/kanban-dispatch/index.js';
import { kanbanBoardsService } from '@/modules/kanban/index.js';
import { sessionlessEnv } from '@/shared/child-env.js';
import { dispatcherBin } from '@/shared/dispatcher-command.js';
import type { DispatcherCard } from '@/shared/types.js';

import { redStartAt, troubleDiagnoses } from '../check-trouble.js';
import { endedByRestart } from '../diagnosis/diagnosis-endings.js';
import { diagnosisViewById } from '../read-model/diagnosis-views.js';

import type { FixBoard, FixDiagnosis, FixFacts, FixTicket } from './fix-plan.js';

/**
 * What the fix pipeline knows of a red check's trouble, gathered for the plan (`fix-plan.ts`): the store's diagnoses,
 * runs, catalog entries and the pipeline's own last act, and the house's side — Cerberus's tickets and proposals
 * (`bug list` / `bug proposals` through the ticket door) and the cards the dispatcher walks (`dispatcher status` through
 * the dispatcher module's barrel). The house's side is read once per plan and never copied into the store.
 *
 * Consumers: `fix-pipeline.service.ts`, `fix-view.ts`, `fix-restart.ts`.
 */

/** A read of the dispatcher's document is tens of milliseconds; anything near this is a hang. */
const STATUS_TIMEOUT_MS = 20_000;
/** The trouble is read whole: no limit, as `check-trouble.ts` reads it. */
const WHOLE_TROUBLE = 2_147_483_647;
/** Leads every ticket key Cerberus files under: `check:<node>/<key>`. */
const TICKET_KEY_PREFIX = 'check:';
/** A time printed as bare digits is epoch seconds below this, milliseconds above. */
const EPOCH_MS_FLOOR = 1e12;

/** The statuses of a check that is not passing: what a sweep takes up. */
const NOT_PASSING: ReadonlySet<string> = new Set(['failing', 'warn']);
const WARN_STATUS = 'warn';

/** The house's side, read once per plan. */
export type FixWorld = { tickets: DetectorTicket[]; proposals: DetectorProposal[]; cards: DispatcherCard[] };
export type FixCheck = { node: string; key: string; label: string };
/** The red watch's open incident of a check: it has been red past its hour. */
export type FixRed = { node: string; key: string; redSince: number };

/** The ticket key of a check: `check:<node>/<key>`, the house's name for it. */
export function ticketKeyOf(node: string, key: string): string {
  return `${TICKET_KEY_PREFIX}${node}/${key}`;
}

/** The check a ticket key names, or null for a key that is not Cerberus's (a node never holds a `/`). */
export function checkOfTicketKey(ticketKey: string): { node: string; key: string } | null {
  if (!ticketKey.startsWith(TICKET_KEY_PREFIX)) return null;
  const rest = ticketKey.slice(TICKET_KEY_PREFIX.length);
  const slash = rest.indexOf('/');
  return slash <= 0 ? null : { node: rest.slice(0, slash), key: rest.slice(slash + 1) };
}

/** Every check the red watch holds an open incident for: the red checks it counts, each past its hour. */
export function redChecks(): FixRed[] {
  return cerberusRedAlertsDb.listOpen().map((alert) => ({ node: alert.node, key: alert.key, redSince: alert.red_since }));
}

/** The check's open incident, or null when it is not red past its hour. */
export function redCheckOf(node: string, key: string): FixRed | null {
  return redChecks().find((red) => red.node === node && red.key === key) ?? null;
}

/** A check's trouble as the plan weighs it: when it began, whether the pipeline may act on it, and whether it is amber. */
export type FixTrouble = { redSince: number; pastHour: boolean; isWarning: boolean };

/** Whether a check of this status is not passing: failing or warn. */
export function isNotPassing(status: string): boolean {
  return NOT_PASSING.has(status);
}

/**
 * The trouble of a check, or null when it is passing (or no row follows its last ok). A red the watch holds open is past
 * its hour. Any other not-passing check — a warning, or a red under its hour — may be acted on only once a press asked: a
 * diagnosis by `you` in this trouble (a sweep's, or Start again's). The red watch's own hour rule is untouched.
 */
export function troubleOf(node: string, key: string, status: string): FixTrouble | null {
  const red = redCheckOf(node, key);
  if (red !== null) return { redSince: red.redSince, pastHour: true, isWarning: false };
  if (!isNotPassing(status)) return null;
  const since = redStartAt(node, key);
  if (since === null) return null;
  const asked = troubleDiagnoses(node, key).some((row) => row.by === 'you');
  return { redSince: since, pastHour: asked, isWarning: status === WARN_STATUS };
}

/** Reads the house's side, or answers why it could not be read: a plan made without it could file twice. */
export async function readWorld(): Promise<FixWorld | string> {
  const [tickets, proposals] = await Promise.all([detectorTickets('cerberus'), detectorProposals('cerberus')]);
  if (!tickets.ok) return tickets.why;
  if (!proposals.ok) return proposals.why;
  try {
    const picture = await readDispatcherState({ bin: dispatcherBin(), timeoutMs: STATUS_TIMEOUT_MS, env: sessionlessEnv() });
    return { tickets: tickets.tickets, proposals: proposals.proposals, cards: picture.cards };
  } catch (error) {
    return `dispatcher status could not be read: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/** The open ticket holding the check's key, or null. */
export function openTicketOf(world: FixWorld, node: string, key: string): DetectorTicket | null {
  const ticketKey = ticketKeyOf(node, key);
  return world.tickets.find((ticket) => ticket.endedAt === null && ticket.keys.includes(ticketKey)) ?? null;
}

/** A ticket's card in the dispatcher's document, or null when the dispatcher holds no row for it. */
export function cardOf(world: FixWorld, ticket: DetectorTicket): DispatcherCard | null {
  return world.cards.find((card) => card.board === ticket.board && card.card === ticket.card) ?? null;
}

/** A board as the plan weighs it, or null when no board carries the id. */
export function boardOf(boardId: string | null): FixBoard | null {
  if (boardId === null) return null;
  const board = kanbanBoardsService.getBoard(boardId);
  if (board === null) return null;
  return { id: board.id, name: board.name, autonomy: board.autonomy, isCerberus: board.detector === 'cerberus' };
}

/** Everything the plan weighs for one red check. */
export function factsOf(check: FixCheck, trouble: FixTrouble, world: FixWorld): FixFacts {
  const { node, key } = check;
  const ticketKey = ticketKeyOf(node, key);
  const held = world.tickets.filter((ticket) => ticket.keys.includes(ticketKey));
  const open = openTicketOf(world, node, key);
  const endedTickets = held
    .filter((ticket) => ticket.endedAt !== null)
    .map(fixTicketOf)
    .filter((ticket) => ticket.endedAt !== null && ticket.endedAt >= trouble.redSince);
  const proposal = world.proposals.find((candidate) => candidate.units.includes(ticketKey)) ?? null;
  const lastAct = cerberusFixActsDb.forTrouble(node, key, trouble.redSince)[0] ?? null;
  return {
    check,
    redSince: trouble.redSince,
    pastHour: trouble.pastHour,
    isWarning: trouble.isWarning,
    diagnoses: diagnosesOf(node, key),
    openTicket: open === null ? null : fixTicketOf(open),
    endedTickets,
    card: open === null ? null : cardOf(world, open),
    cardBoard: open === null ? null : boardOf(open.board),
    openProposal: proposal === null ? null : { id: proposal.id, title: proposal.title },
    entries: cerberusCatalogDb.forCheck(node, key).map((entry) => ({ id: entry.id, name: entry.name, auto: entry.auto === 1, capped: entry.capped })),
    runs: cerberusRunsDb
      .requestedSince({ node, check: key, since: trouble.redSince }, WHOLE_TROUBLE)
      .map((run) => ({ entry: run.entry, requestedAt: run.requested_at, endedAt: run.ended_at })),
    lastAct: lastAct === null ? null : { act: lastAct.act, at: lastAct.at, said: lastAct.said },
  };
}

/**
 * The trouble's diagnoses, newest first, each with its size read back as the sheet reads it. A stored size this center no
 * longer reads (the retired "by you") counts as never sized, so the trouble is diagnosed again under today's rule; a
 * stored JSON null is a diagnosis that named no cause.
 */
function diagnosesOf(node: string, key: string): FixDiagnosis[] {
  return troubleDiagnoses(node, key).map((row) => {
    const sizing = row.sizing === null ? null : (diagnosisViewById(row.id)?.sizing ?? null);
    return {
      id: row.id,
      status: row.status,
      by: row.by,
      startedAt: row.started_at,
      error: row.error,
      endedByRestart: endedByRestart(row),
      sized: row.sizing !== null && (sizing !== null || row.sizing.trim() === 'null'),
      sizing,
      summary: row.summary,
      evidence: evidenceOf(row.evidence),
    };
  });
}

/** The stored evidence list; an unreadable one reads as none, so a ticket says no more than was found. */
function evidenceOf(stored: string | null): string[] {
  if (stored === null) return [];
  try {
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed.filter((line): line is string => typeof line === 'string') : [];
  } catch (error) {
    console.warn(`[fix] a diagnosis's evidence could not be read: ${error instanceof Error ? error.message : String(error)}`);
    return [];
  }
}

function fixTicketOf(ticket: DetectorTicket): FixTicket {
  return {
    id: ticket.id,
    state: ticket.state,
    word: ticket.word,
    endedAt: ticket.endedAt === null ? null : timeOf(ticket.endedAt),
    boardId: ticket.board,
    cardId: ticket.card,
  };
}

/** A time the dispatcher printed — epoch digits or a date — as epoch milliseconds, or null when it is neither. */
function timeOf(printed: string): number | null {
  if (/^\d+(\.\d+)?$/.test(printed)) {
    const value = Number(printed);
    return Math.round(value < EPOCH_MS_FLOOR ? value * 1000 : value);
  }
  const parsed = Date.parse(printed);
  return Number.isNaN(parsed) ? null : parsed;
}
