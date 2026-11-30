import { spanText, type CerberusRedItem } from '@/modules/notifications/index.js';
import type { CerberusFixStanding, CerberusSizing } from '@/shared/cerberus-types.js';
import type { DispatcherCardState } from '@/shared/types.js';

import type { FixBoard, FixDiagnosis } from './fix-plan.js';

/**
 * Every word the fix pipeline writes: a ticket's words, a suggested feature's words, and every standing's sentence.
 * Pure: no store, and no clock but the times handed in.
 *
 * Consumers: `fix-plan.ts` (the standings), `fix-pipeline.service.ts` (what it files and suggests), `fix-view.ts`.
 */

/** The bug line's title bound: a longer title would be refused and the red never filed. */
const TITLE_MAX = 200;
/** The bug line's words bound: longer words would be refused and the red never filed. */
const WORDS_MAX = 8_000;
/** The status of an amber check: its ticket says warning, not red. */
const WARN_STATUS = 'warn';
/** The standing of a check whose suggested feature was promoted or dismissed: an ending, which a sweep leaves alone. */
export const PROPOSAL_ENDED_WORDS = 'Its suggested feature was promoted or dismissed.';
/** What a ticket says when the diagnosis could not name a cause: the work is to find it, and the check may be the fault. */
const CAUSE_UNFOUND_LINES = [
  'Root cause: not established — the diagnosis could not name one.',
  'Fix: find the cause and cure it at its source. If the system is healthy and the check itself is wrong, retune or retire the check so it stops raising this for nothing.',
];

/** What a run act answers when `runOnItsOwn` said no; the next plan reads it and offers the automation instead. */
export const NOT_RUN_SAID = 'not run on its own: the auto-run rule did not allow it now';

/** The note the restart closes a ticket on another board with; a ticket ended with it is filed again on Cerberus's board. */
export const TAKEN_UP_NOTE = "taken up again by Cerberus's fix pipeline";

type ChangeSizing = Extract<CerberusSizing, { by: 'change' }>;
type FeatureSizing = Extract<CerberusSizing, { size: 'feature' }>;

/** The service a check belongs to: the part of its key before the first `/`, or the whole key when it has none. */
export function serviceOf(key: string): string {
  const slash = key.indexOf('/');
  return slash === -1 ? key : key.slice(0, slash);
}

/** A ticket's title: the label and the node, cut to the bug line's bound. */
export function ticketTitle(item: CerberusRedItem): string {
  return `${item.label} on ${item.node} is ${item.status === WARN_STATUS ? 'warning' : 'red'}`.slice(0, TITLE_MAX);
}

/** A suggested feature's title, as Asclepius named it, cut to the same bound. */
export function proposalTitle(sizing: FeatureSizing): string {
  return sizing.title.slice(0, TITLE_MAX);
}

/**
 * A ticket's words: the watch's three lines, then the diagnosis with its root cause, what the builder establishes first and
 * the fix — or, for a diagnosis that named no cause (`sizing` null), the work of finding it — cut to the bound.
 */
export function ticketWords(item: CerberusRedItem, diagnosis: FixDiagnosis, sizing: ChangeSizing | null): string {
  const lines = [...watchLines(item), '', ...diagnosisBlock(diagnosis, sizing === null ? CAUSE_UNFOUND_LINES : changeLines(sizing))];
  return lines.join('\n').slice(0, WORDS_MAX);
}

/** A change's lines: the root cause as far as it was found, what to establish first when anything is left, and the fix. */
function changeLines(sizing: ChangeSizing): string[] {
  const establish = sizing.establish === undefined ? [] : [`Establish first: ${sizing.establish}`];
  return [`Root cause: ${sizing.rootCause}`, ...establish, `Fix: ${sizing.fix}`];
}

/** A suggested feature's words: what would be built and why a fix is not enough, then the check and the diagnosis. */
export function proposalWords(item: CerberusRedItem, diagnosis: FixDiagnosis, sizing: FeatureSizing): string {
  const lines = [sizing.words, '', `Check: ${item.node}/${item.key}`, '', ...diagnosisBlock(diagnosis, [])];
  return lines.join('\n').slice(0, WORDS_MAX);
}

/** The three lines the red watch always wrote: how long, the reason, and the check. */
function watchLines(item: CerberusRedItem): string[] {
  return [
    `${item.label} on ${item.node} has been ${item.status === WARN_STATUS ? 'close to the limit' : item.status} for ${spanText(item.minutes)}.`,
    item.reason.trim() !== '' ? `Reason: ${item.reason}` : 'Cerberus gave no reason.',
    `Check: ${item.node}/${item.key}`,
  ];
}

/** The diagnosis as a ticket or a feature carries it: when, the summary, the lines between, then each piece of evidence. */
function diagnosisBlock(diagnosis: FixDiagnosis, between: string[]): string[] {
  return [
    `Diagnosis (Cerberus, read-only, ${new Date(diagnosis.startedAt).toLocaleString()}):`,
    (diagnosis.summary ?? '').trim(),
    ...between,
    'Evidence:',
    ...diagnosis.evidence.map((line) => `- ${line}`),
  ];
}

function standing(
  kind: CerberusFixStanding['kind'],
  words: string,
  why: string | null = null,
  can: CerberusFixStanding['can'] = null
): CerberusFixStanding {
  return { kind, words, why, can };
}

/** Every standing's sentence, by what the plan found. */
export const STANDING = {
  watching: (minutes: number) =>
    standing('watching', `Red for ${spanText(minutes)}: Cerberus acts once it has been red for an hour, or when you sweep.`, null, 'restart'),
  warning: () => standing('not_worked', 'A warning: Cerberus takes it up when you sweep or start it.', null, 'restart'),
  diagnosing: () => standing('diagnosing', 'Asclepius is diagnosing it.'),
  diagnosisFailed: (count: number, why: string | null) =>
    standing('not_worked', `The diagnosis failed ${count} times.`, why, 'restart'),
  twoCures: () => standing('not_worked', 'Two cures did not turn it green.', null, 'restart'),
  running: (entry: string) => standing('fixing', `Running "${entry}" on its own.`),
  offeredAutomation: (entry: string, why: string) => standing('offered', `"${entry}" cures it. Run it, or let it run on its own.`, why),
  entryGone: (entryId: string) =>
    standing('not_worked', `The automation its diagnosis named (${entryId}) is not in the check's catalog.`, null, 'restart'),
  offeredCommand: (node: string, why: string) => standing('offered', `One command run once on ${node} cures it.`, why),
  filing: () => standing('queued', "Being filed as a ticket on Cerberus's board."),
  filingFailed: (said: string) => standing('not_worked', 'Its ticket could not be filed.', said),
  suggesting: (title: string) => standing('suggested', `Being suggested as a feature: ${title}`),
  suggested: (title: string) => standing('suggested', `Suggested as a feature: ${title}`),
  proposingFailed: (said: string) => standing('not_worked', 'Its feature could not be suggested.', said),
  proposalEnded: () => standing('not_worked', PROPOSAL_ENDED_WORDS),
  ticketWithdrawn: (why: string | null) =>
    standing('not_worked', 'Its ticket was closed while the check is still not passing.', why, 'restart'),
  unplaced: () => standing('queued', 'Filed as a ticket; not on a board yet.'),
  waiting: (board: string, hold: string | null) => standing('queued', `Waiting its turn on ${board}.`, hold),
  fixing: (board: string) => standing('fixing', `Being fixed on ${board}.`),
  asking: (board: string) => standing('asking', `The fix on ${board} is waiting on your answer.`),
  notWorked: (why: string) => standing('not_worked', 'Its ticket is not being worked.', why, 'restart'),
  staleTicket: () => standing('not_worked', 'Its check is passing again and its ticket is still open.', null, 'close'),
  fixed: (minutes: number) => standing('fixed', `Green again after ${spanText(minutes)}.`),
};

/** Why an open ticket is not being worked: where its card sits, what became of its walk, and the ticket's own last word. */
export function cardWhy(input: { cardState: DispatcherCardState | null; board: FixBoard; ticketWord: string | null }): string {
  const { cardState, board, ticketWord } = input;
  const parts = [
    board.isCerberus ? '' : `filed before Cerberus had a board: it sits on ${board.name}`,
    cardStateWords(cardState, board),
    ticketWord ?? '',
  ];
  return parts.filter((part) => part.trim() !== '').join('; ');
}

function cardStateWords(state: DispatcherCardState | null, board: FixBoard): string {
  const off = `${board.name} does not walk its cards on its own`;
  switch (state) {
    case null:
      return board.autonomy ? 'no card walk was started for it' : off;
    case 'withdrawn':
      return board.autonomy ? 'its card walk was withdrawn' : off;
    case 'handed-back':
      return 'its card walk was handed back';
    case 'stopped':
      return 'its card walk was stopped';
    case 'done':
      return 'its card walk ended and its ticket is still open';
    default:
      return '';
  }
}
