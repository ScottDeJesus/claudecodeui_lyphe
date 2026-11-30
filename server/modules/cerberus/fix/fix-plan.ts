import type { CerberusDiagnosisStatus, CerberusFixActKind } from '@/modules/database/index.js';
import type { CerberusFixStanding, CerberusSizing } from '@/shared/cerberus-types.js';
import type { DispatcherCard, DispatcherCardState } from '@/shared/types.js';

import { AUTO_DIAGNOSIS_FAILURES_PER_TROUBLE } from '../auto-diagnosis-plan.js';

import { NOT_RUN_SAID, STANDING, TAKEN_UP_NOTE, cardWhy } from './fix-words.js';

/**
 * The fix pipeline's one decision, pure: given what is known of a red check's trouble, the act to take now (or none) and
 * where the problem stands. The first rule that holds decides:
 *
 * 1. an open ticket or an open proposal holds it — no act; the standing is its card's, or "suggested";
 * 2. not past its hour and not asked by a press (a warning, or a red under its hour, until a sweep or Start again asks)
 *    — no act: a warning is not worked, a red is watching, and both offer Start again;
 * 3. a cure applied in this trouble that did not turn it green (a ticket ended fixed, a run that ended) with no
 *    diagnosis started since — the first such: diagnose; the second: not worked, "two cures did not turn it green";
 * 4. no sized diagnosis since the red began, or since that cure — one running: no act; the auto-diagnosis's own count of
 *    failures reached: not worked with the last failure's sentence; else diagnose;
 * 5. sized — an automation: run it while the entry is switched on and uncapped, asking `runOnItsOwn` at every plan (the
 *    auto-run rule decides each time; its last no is worded as offered), offered with no act while it is switched off or
 *    capped; a command: offered; a change, or no cause named (a ticket whose work is to find the cause and cure it):
 *    file, unless its ticket was withdrawn (ended not fixed, not by the restart) after the newest sized diagnosis;
 *    feature-size: propose. Every sized diagnosis ends in a fix or a feature.
 *
 * A diagnosis is started only for a trouble that holds no sized one, and once more after a cure that did not turn the
 * check green — a new fact about the trouble, never a second look at the same one ("A TROUBLE IS READ ONCE").
 */

export type FixAct = { kind: 'diagnose' } | { kind: 'run'; entryId: string } | { kind: 'file' } | { kind: 'propose' };
export type FixPlan = { act: FixAct | null; standing: CerberusFixStanding };

/** One diagnosis of the trouble: `sized` is false for one never sized (failed, running, or ended before sizes); `sizing` null beside `sized` means no cause was found. */
export type FixDiagnosis = {
  id: string;
  status: CerberusDiagnosisStatus;
  by: 'auto' | 'you';
  startedAt: number;
  error: string | null;
  endedByRestart: boolean;
  sized: boolean;
  sizing: CerberusSizing | null;
  summary: string | null;
  evidence: string[];
};
export type FixTicket = { id: number; state: string; word: string | null; endedAt: number | null; boardId: string | null; cardId: string | null };
export type FixBoard = { id: string; name: string; autonomy: boolean; isCerberus: boolean };
export type FixEntry = { id: string; name: string; auto: boolean; capped: string | null };
export type FixRun = { entry: string | null; requestedAt: number; endedAt: number | null };
export type FixLastAct = { act: CerberusFixActKind; at: number; said: string };

export type FixFacts = {
  check: { node: string; key: string; label: string };
  /** When the red began, on center's clock. */
  redSince: number;
  /** Past its hour on the red watch, or asked by a press (a diagnosis by `you` in this trouble): the pipeline may act. */
  pastHour: boolean;
  /** The check is amber, not red: only a press takes it up, never the red watch's hour. */
  isWarning: boolean;
  /** The trouble's diagnoses, newest first. */
  diagnoses: FixDiagnosis[];
  openTicket: FixTicket | null;
  /** The tickets holding its key that ended since the red began. */
  endedTickets: FixTicket[];
  /** The open ticket's card as the dispatcher reads it, and that card's board. */
  card: DispatcherCard | null;
  cardBoard: FixBoard | null;
  openProposal: { id: number; title: string } | null;
  /** The check's live catalog entries. */
  entries: FixEntry[];
  /** The runs of the check asked for since the red began. */
  runs: FixRun[];
  /** The pipeline's last act on this trouble. */
  lastAct: FixLastAct | null;
};

const MINUTE_MS = 60_000;
/** The state a ticket ends in when its card walk fixed it: a cure applied. */
const FIXED_TICKET_STATE = 'fixed';
/** A card is at work while it waits its turn, is walked, or waits on his answer. */
const AT_WORK: ReadonlySet<DispatcherCardState> = new Set(['told', 'queued', 'walking', 'asking']);
/** An answer that says the act did not land: the dispatcher's refusal, or a door that could not run it. */
const NOT_LANDED = /^REFUSED|did not (run|answer)|exited|could not|not JSON|holds no/;
const DIAGNOSE: FixAct = { kind: 'diagnose' };

const none = (standing: CerberusFixStanding): FixPlan => ({ act: null, standing });

/** Whether a card in this state is at work: waiting its turn, walked, or asking. */
export function isAtWork(state: DispatcherCardState): boolean {
  return AT_WORK.has(state);
}

/** The standing of a card at work on `boardName` — walked, asking, or waiting its turn — or null for a card that is not at work. */
export function atWorkStanding(card: DispatcherCard, boardName: string): CerberusFixStanding | null {
  if (card.state === 'walking') return STANDING.fixing(boardName);
  if (card.state === 'asking') return STANDING.asking(boardName);
  return isAtWork(card.state) ? STANDING.waiting(boardName, card.hold) : null;
}

/** The newest diagnosis of the trouble that was sized (a cause, or none found), or null. */
export function newestSized(facts: FixFacts): FixDiagnosis | null {
  return facts.diagnoses.find((diagnosis) => diagnosis.status === 'done' && diagnosis.sized) ?? null;
}

export function planFix(facts: FixFacts, now: number): FixPlan {
  const held = heldStanding(facts);
  if (held !== null) return none(held);
  if (!facts.pastHour) return none(facts.isWarning ? STANDING.warning() : STANDING.watching((now - facts.redSince) / MINUTE_MS));

  const cures = curesOf(facts);
  const lastCure = cures.length > 0 ? cures[cures.length - 1] : null;
  const bound = lastCure ?? facts.redSince;
  const sinceBound = facts.diagnoses.filter((diagnosis) => diagnosis.startedAt >= bound);
  if (lastCure !== null && sinceBound.length === 0) {
    return cures.length >= 2 ? none(STANDING.twoCures()) : { act: DIAGNOSE, standing: STANDING.diagnosing() };
  }
  if (sinceBound.some((diagnosis) => diagnosis.status === 'running')) return none(STANDING.diagnosing());
  const sized = sinceBound.find((diagnosis) => diagnosis.status === 'done' && diagnosis.sized);
  if (sized === undefined) return unsizedPlan(sinceBound);
  return sizedPlan(facts, sized, bound);
}

/** Rule 1: what an open ticket or an open proposal says of the problem; null when neither holds it. */
function heldStanding(facts: FixFacts): CerberusFixStanding | null {
  if (facts.openTicket !== null) return ticketStanding(facts.openTicket, facts.card, facts.cardBoard);
  if (facts.openProposal !== null) return STANDING.suggested(facts.openProposal.title);
  return null;
}

/** An open ticket's standing, read from its card: at work, or not worked with the card's own outcome as why. */
function ticketStanding(ticket: FixTicket, card: DispatcherCard | null, board: FixBoard | null): CerberusFixStanding {
  if (ticket.boardId === null || board === null) return STANDING.unplaced();
  const atWork = card === null ? null : atWorkStanding(card, board.name);
  if (atWork !== null) return atWork;
  // A ticket just placed on Cerberus's running board, before the dispatcher has its row, is waiting, not stranded.
  if (card === null && board.isCerberus && board.autonomy) return STANDING.waiting(board.name, null);
  return STANDING.notWorked(cardWhy({ cardState: card?.state ?? null, board, ticketWord: ticket.word }));
}

/** The moments cures ended in this trouble, oldest first: tickets ended fixed and runs that ended. */
function curesOf(facts: FixFacts): number[] {
  const fixed = facts.endedTickets
    .filter((ticket) => ticket.state === FIXED_TICKET_STATE && ticket.endedAt !== null)
    .map((ticket) => ticket.endedAt ?? 0);
  const ran = facts.runs.flatMap((run) => (run.endedAt === null ? [] : [run.endedAt]));
  return [...fixed, ...ran].filter((at) => at >= facts.redSince).sort((a, b) => a - b);
}

/** Rule 4 with no sized diagnosis: wait out the auto-diagnosis's own count of failures, else diagnose. */
function unsizedPlan(sinceBound: FixDiagnosis[]): FixPlan {
  const failures = sinceBound.filter((d) => d.by === 'auto' && d.status === 'failed' && !d.endedByRestart);
  if (failures.length >= AUTO_DIAGNOSIS_FAILURES_PER_TROUBLE) {
    return none(STANDING.diagnosisFailed(failures.length, failures[0]?.error ?? null));
  }
  return { act: DIAGNOSE, standing: STANDING.diagnosing() };
}

/** The last act, when it is of this kind and was taken on this trouble since `bound`. */
function actSince(facts: FixFacts, act: CerberusFixActKind, bound: number): FixLastAct | null {
  const last = facts.lastAct;
  return last !== null && last.act === act && last.at >= bound ? last : null;
}

/** Rule 5: what the size says to do. */
function sizedPlan(facts: FixFacts, sized: FixDiagnosis, bound: number): FixPlan {
  const { sizing } = sized;
  if (sizing === null) return filePlan(facts, sized, bound);
  if (sizing.size === 'feature') {
    const proposed = actSince(facts, 'propose', bound);
    if (proposed === null) return { act: { kind: 'propose' }, standing: STANDING.suggesting(sizing.title) };
    if (NOT_LANDED.test(proposed.said)) return { act: { kind: 'propose' }, standing: STANDING.proposingFailed(proposed.said) };
    return none(STANDING.proposalEnded());
  }
  switch (sizing.by) {
    case 'automation':
      return automationPlan(facts, sizing.entry, bound);
    case 'command':
      return none(STANDING.offeredCommand(facts.check.node, sizing.why));
    case 'change':
      return filePlan(facts, sized, bound);
    default:
      return assertNever(sizing);
  }
}

/** A ticket on Cerberus's board: a change's fix, or — no cause named — the work of finding the cause and curing it. */
function filePlan(facts: FixFacts, sized: FixDiagnosis, bound: number): FixPlan {
  const withdrawn = withdrawnSince(facts, sized.startedAt);
  if (withdrawn !== null) return none(STANDING.ticketWithdrawn(withdrawn.word));
  const filed = actSince(facts, 'file', bound);
  const standing = filed !== null && NOT_LANDED.test(filed.said) ? STANDING.filingFailed(filed.said) : STANDING.filing();
  return { act: { kind: 'file' }, standing };
}

/**
 * A ticket of this trouble that ended neither fixed nor by the restart's own close, after the diagnosis that sized it: a
 * person withdrew it, so it is not filed again until a fresh diagnosis (Start again) says so.
 */
function withdrawnSince(facts: FixFacts, sizedAt: number): FixTicket | null {
  return (
    facts.endedTickets.find(
      (ticket) =>
        ticket.state !== FIXED_TICKET_STATE && ticket.word !== TAKEN_UP_NOTE && ticket.endedAt !== null && ticket.endedAt >= sizedAt
    ) ?? null
  );
}

/**
 * An automation: running already; offered with no act while its entry is switched off or capped; else run, the auto-run
 * rule asked again at every plan — a limit window passes and a run of the check ends without any event — and worded as
 * offered when its last ask said no.
 */
function automationPlan(facts: FixFacts, entryId: string, bound: number): FixPlan {
  const entry = facts.entries.find((candidate) => candidate.id === entryId);
  if (entry === undefined) return none(STANDING.entryGone(entryId));
  if (facts.runs.some((run) => run.entry === entryId && run.endedAt === null)) return none(STANDING.running(entry.name));
  if (entry.capped !== null) return none(STANDING.offeredAutomation(entry.name, entry.capped));
  if (!entry.auto) return none(STANDING.offeredAutomation(entry.name, '"Run it on its own" is off.'));
  const ran = actSince(facts, 'run', bound);
  const refused = ran !== null && ran.said === NOT_RUN_SAID;
  const standing = refused
    ? STANDING.offeredAutomation(entry.name, 'The auto-run rule did not run it at its last ask: a run of its check was going, or its limit was reached.')
    : STANDING.running(entry.name);
  return { act: { kind: 'run', entryId }, standing };
}

function assertNever(value: never): never {
  throw new Error(`an unknown size reached the fix plan: ${JSON.stringify(value)}`);
}
