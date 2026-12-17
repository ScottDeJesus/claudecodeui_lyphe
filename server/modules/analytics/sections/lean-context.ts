import path from 'node:path';

import { leanChatsDb } from '@/modules/database/index.js';
import type { LeanChatRecord } from '@/modules/database/index.js';
import type { LeanServiceClient } from '@/modules/lean-context/index.js';
import { leanModelAllowed } from '@/modules/providers/index.js';
import type { LeanArm, LeanChatRow, LeanContextAnalytics, LeanModelRow, LeanTotals, LeanTurnFigures } from '@/shared/lean-analytics-types.js';

import { answerReader, isRecord } from './answer.js';
import type { Answer } from './answer.js';
import { runVerbForJson } from './verb.js';
import type { VerbWords } from './verb.js';

const LEAN_TURNS_WORDS: VerbWords = { verb: 'lean-turns', command: 'lean-turns' };
const read = answerReader(LEAN_TURNS_WORDS.command);
const DAY_MS = 86_400_000;
/**
 * How many of the newest ordinary chats on each model word the comparison reads: enough for a steady median, few enough to read
 * at once (74 transcripts, 81.5 MB, read in 0.38 s, measured 2026-12-16).
 */
const ORDINARY_PER_WORD = 40;
const UNTITLED = 'Untitled chat';
/** The service's chat ids; any other id is never put in a service path. */
const CHAT_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

/** What the reader is handed: the lean-turns verb, and the app's one client of the Lean service. */
export type LeanContextSources = { bin: string; client: LeanServiceClient };

/** One Lean chat's row as lean-turns prints it. */
type TurnsChat = { id: string; model: string; turns: number; per_turn: { cost_usd: number | null }; fetches: number; returned_chars: number };

/** One chat's store as the service counts it. */
type StoreCount = { keys: number; freedTokens: number; freedChars: number | null };

/**
 * The Lean context section's reader. The app's own sessions table says which chats are Lean; their transcripts and those of the
 * newest ordinary chats on the same model words go to `lean-turns` (~/.claude/scripts/lean-turns, which reads only those files
 * and calls no model) for the per-turn comparison. The Lean service is asked what it set aside for each Lean chat; when it does
 * not answer, the comparison still stands and every count of the service's reads null.
 */
export function createLeanContextReader({ bin, client }: LeanContextSources): (days: number) => Promise<LeanContextAnalytics> {
  return async (days) => {
    const sinceIso = new Date(Date.now() - days * DAY_MS).toISOString();
    const leanChats = readable(leanChatsDb.listChatsSince(sinceIso, true));
    const ordinaryChats = newestPerWord(readable(leanChatsDb.listChatsSince(sinceIso, false)), wordsToCompare(leanChats));
    const args = ['--days', String(days), ...chatArgs('--lean', leanChats), ...chatArgs('--ordinary', ordinaryChats)];
    const [turns, health] = await Promise.all([runVerbForJson(bin, args, LEAN_TURNS_WORDS), client.health()]);
    if (!isRecord(turns)) throw new Error('lean-turns answered something other than one JSON object');
    // A model Lean does not serve can never have a Lean arm, so turns a chat ran on one (a model switched mid-chat) sit in neither arm.
    const turnsChats = read.rowsAt<TurnsChat>(turns, 'chats').filter((chat) => leanModelAllowed(chat.model));
    const stores = health === null ? null : await storeCounts(client, turnsChats);
    const titles = new Map(leanChats.map((chat) => [chat.sessionId, chat.title ?? UNTITLED]));
    const chats = turnsChats.map((chat) => chatRow(chat, titles.get(chat.id) ?? UNTITLED, stores));
    return {
      days: read.numberAt(turns, 'days'),
      generated_at: read.numberAt(turns, 'generated_at'),
      since: read.numberAt(turns, 'since'),
      service: health === null ? 'down' : 'up',
      ordinary_chats: ordinaryChats.length,
      unread: read.numberAt(turns, 'unread'),
      models: read.rowsAt<Answer>(turns, 'models').map(modelRow).filter((row) => leanModelAllowed(row.model)),
      chats,
      totals: stores === null ? null : totalsOf(turnsChats, stores),
    };
  };
}

/** Only a transcript at an absolute path is handed to the verb, which refuses any other. */
function readable(chats: LeanChatRecord[]): LeanChatRecord[] {
  return chats.filter((chat) => path.isAbsolute(chat.transcriptPath));
}

/** The model words to compare on: those Lean chats used, or, before any Lean chat, every word Lean serves (its baseline). */
function wordsToCompare(leanChats: LeanChatRecord[]): (word: string) => boolean {
  if (leanChats.length === 0) return leanModelAllowed;
  const used = new Set(leanChats.map((chat) => chat.modelWord));
  return (word) => used.has(word);
}

/** The newest ordinary chats on each compared word, `ORDINARY_PER_WORD` at most; the rows come newest first. */
function newestPerWord(chats: LeanChatRecord[], compared: (word: string) => boolean): LeanChatRecord[] {
  const taken = new Map<string, number>();
  return chats.filter((chat) => {
    if (!compared(chat.modelWord)) return false;
    const count = taken.get(chat.modelWord) ?? 0;
    if (count >= ORDINARY_PER_WORD) return false;
    taken.set(chat.modelWord, count + 1);
    return true;
  });
}

function chatArgs(flag: string, chats: LeanChatRecord[]): string[] {
  return chats.flatMap((chat) => [flag, `${chat.sessionId}=${chat.transcriptPath}`]);
}

/** Each Lean chat's store, asked once per chat; a chat the service did not answer for is left out of the map. */
async function storeCounts(client: LeanServiceClient, chats: TurnsChat[]): Promise<Map<string, StoreCount>> {
  const ids = [...new Set(chats.map((chat) => chat.id))].filter((id) => CHAT_ID_PATTERN.test(id));
  const answers = await Promise.all(ids.map(async (id) => [id, await client.stats(id)] as const));
  const counts = new Map<string, StoreCount>();
  for (const [id, stats] of answers) if (stats !== null) counts.set(id, stats);
  return counts;
}

function chatRow(chat: TurnsChat, title: string, stores: Map<string, StoreCount> | null): LeanChatRow {
  const store = stores?.get(chat.id) ?? null;
  return {
    chat: chat.id,
    title,
    model: chat.model,
    turns: chat.turns,
    cost_usd: chat.per_turn.cost_usd,
    freed_tokens: store?.freedTokens ?? null,
    items_stored: store?.keys ?? null,
    fetches: chat.fetches,
    returned_share: shareOf(chat.returned_chars, store?.freedChars ?? null),
  };
}

/** The chats together, each chat's store counted once however many models it used. */
function totalsOf(chats: TurnsChat[], stores: Map<string, StoreCount>): LeanTotals {
  const ids = [...new Set(chats.map((chat) => chat.id))];
  const answered = ids.flatMap((id) => {
    const store = stores.get(id);
    return store === undefined ? [] : [store];
  });
  const returned = chats.filter((chat) => stores.get(chat.id)?.freedChars != null).reduce((sum, chat) => sum + chat.returned_chars, 0);
  const freedChars = answered.reduce((sum, store) => sum + (store.freedChars ?? 0), 0);
  return {
    chats: ids.length,
    freed_tokens: answered.length === 0 ? null : answered.reduce((sum, store) => sum + store.freedTokens, 0),
    items_stored: answered.length === 0 ? null : answered.reduce((sum, store) => sum + store.keys, 0),
    fetches: chats.reduce((sum, chat) => sum + chat.fetches, 0),
    returned_share: shareOf(returned, answered.some((store) => store.freedChars !== null) ? freedChars : null),
  };
}

/** What came back of what was set aside, 0 to 1: a fetch can return a stored item more than once, so it is capped at all of it. */
function shareOf(returnedChars: number, freedChars: number | null): number | null {
  if (freedChars === null || freedChars <= 0) return null;
  return Math.min(1, returnedChars / freedChars);
}

function modelRow(row: Answer): LeanModelRow {
  return {
    model: typeof row.model === 'string' ? row.model : '',
    lean: armOf(read.recordAt(row, 'lean')),
    ordinary: armOf(read.recordAt(row, 'ordinary')),
    change: figuresOf(read.recordAt(row, 'change')),
  };
}

function armOf(arm: Answer): LeanArm {
  return { chats: read.numberAt(arm, 'chats'), turns: read.numberAt(arm, 'turns'), ...figuresOf(arm) };
}

function figuresOf(figures: Answer): LeanTurnFigures {
  return {
    re_reading: read.numberOrNullAt(figures, 're_reading'),
    fresh_reading: read.numberOrNullAt(figures, 'fresh_reading'),
    written: read.numberOrNullAt(figures, 'written'),
    cost_usd: read.numberOrNullAt(figures, 'cost_usd'),
  };
}

