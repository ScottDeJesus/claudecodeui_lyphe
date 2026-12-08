import type { BoardAnswer, BoardDoneCard, BoardOpenCard } from './kanban-dispatch.cards.js';

/**
 * The most characters "dispatcher card applied <id> --result -" reads on stdin: STDIN_MAX in
 * ~/.claude/hooks/dispatcher/cmd/card.py, counted as Python characters (code points). The two are one
 * limit said in two languages: change both together.
 */
export const DISPATCHER_STDIN_CHARS_MAX = 1_000_000;

/**
 * The most a board answer may serialize to. Below the dispatcher's limit with room to spare, so a
 * board note is always stamped: on 2026-12-07 a board past the limit left note 31517 unstamped on
 * every pass and its card held.
 */
const BOARD_ANSWER_CHARS_MAX = 900_000;

/** How much of each long text a card keeps once the whole board no longer fits the budget. */
const TIGHT_TEXT_CHARS_MAX = 500;

/** Each card a JSON array holds costs its own text plus at most one separating comma. */
const ARRAY_SEPARATOR_CHARS = 1;

/**
 * The board answer, made to fit BOARD_ANSWER_CHARS_MAX. A board that fits is answered whole. Past the
 * budget, in order, until it fits: Done cards' descriptions and closing remarks are cut short, the
 * oldest Done cards are left out, open cards' descriptions are cut short, and as a last resort the open
 * cards at the end of the roster are left out. Kept cards keep the roster's order.
 */
export function fitBoardAnswer(answer: BoardAnswer): BoardAnswer {
  if (answerChars(answer) <= BOARD_ANSWER_CHARS_MAX) return answer;

  const tightDone = answer.done.map(tightenDoneCard);
  const doneRoom = BOARD_ANSWER_CHARS_MAX - answerChars({ open: answer.open, done: [] });
  if (doneRoom >= 0) {
    return { open: answer.open, done: keepWithin(tightDone, doneRoom, newestDoneFirst) };
  }

  const tightOpen = answer.open.map(tightenOpenCard);
  const openRoom = BOARD_ANSWER_CHARS_MAX - answerChars({ open: [], done: [] });
  return { open: keepWithin(tightOpen, openRoom, rosterOrder), done: [] };
}

/** The length of a text as the dispatcher counts it: code points, so a surrogate pair is one. */
export function codePointLength(text: string): number {
  let count = text.length;
  for (let index = 1; index < text.length; index++) {
    if (isLowSurrogate(text.charCodeAt(index)) && isHighSurrogate(text.charCodeAt(index - 1))) count--;
  }
  return count;
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

function answerChars(answer: BoardAnswer): number {
  return codePointLength(JSON.stringify(answer));
}

/** An order over cards by position: which of two goes first when room runs out. */
type Priority<Card> = (a: { card: Card; index: number }, b: { card: Card; index: number }) => number;

/**
 * The cards that fit in room characters, taken in priority order; a card too large for the room
 * left is skipped, so one oversized card never crowds out the smaller ones ranked after it. The kept
 * cards are returned in their original order.
 */
function keepWithin<Card>(cards: readonly Card[], room: number, priority: Priority<Card>): Card[] {
  const ranked = cards.map((card, index) => ({ card, index })).sort(priority);
  const kept = new Set<number>();
  let used = 0;
  for (const entry of ranked) {
    const cost = codePointLength(JSON.stringify(entry.card)) + ARRAY_SEPARATOR_CHARS;
    if (used + cost > room) continue;
    used += cost;
    kept.add(entry.index);
  }
  return cards.filter((_card, index) => kept.has(index));
}

/** The newest Done card first; on the same stamp, the later one on the roster. */
function newestDoneFirst(
  a: { card: BoardDoneCard; index: number },
  b: { card: BoardDoneCard; index: number }
): number {
  if (a.card.done_at !== b.card.done_at) return a.card.done_at < b.card.done_at ? 1 : -1;
  return b.index - a.index;
}

function rosterOrder<Card>(a: { card: Card; index: number }, b: { card: Card; index: number }): number {
  return a.index - b.index;
}

function cutTight(text: string): string {
  return Array.from(text).slice(0, TIGHT_TEXT_CHARS_MAX).join('');
}

function tightenDoneCard(card: BoardDoneCard): BoardDoneCard {
  return { ...card, description: cutTight(card.description), closing_remarks: cutTight(card.closing_remarks) };
}

function tightenOpenCard(card: BoardOpenCard): BoardOpenCard {
  return { ...card, description: cutTight(card.description) };
}
