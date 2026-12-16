import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import type { ComposerLeanChipReading } from '@/modules/chat/composer/ComposerLeanChip';
import { api } from '@/shared/api';
import type { LLMProvider } from '@/shared/types';
import { readUserPreference, subscribeToUserPreferences, writeUserPreference } from '@/shared/userSettings';

/** A chat's Lean word: finished turns are kept short, and (second) lose their thinking blocks too. */
export type LeanWord = {
  lean: boolean;
  dropThinking: boolean;
};

/** What `GET /api/lean-context/reading` answers (the server's `LeanReading`), narrowed where it enters. */
type LeanReadingAnswer = {
  available: boolean;
  /** The plain line saying why `available` is false; null when it is true. */
  why: string | null;
  running: boolean;
  freedTokens: number | null;
};

type LeanContextInput = {
  provider: LLMProvider;
  model: string;
  /** The open chat's id, or null while it is a new chat that has not been sent. */
  chatId: string | null;
  /** The word the chat's row holds (the session selection's; off when the row holds none), or null while the selection has not answered. */
  sessionLean: LeanWord | null;
  /** Whether a turn of this chat is running. Its end asks for a fresh reading. */
  isLoading: boolean;
};

export type LeanContext = {
  /** What the chip draws; null for a chat that is not Claude's, which draws none. */
  chip: ComposerLeanChipReading | null;
  toggleLean: () => void;
  toggleDropThinking: () => void;
  /** A press on the chip while the model does not take Lean; the composer then says why, once. */
  refuse: () => void;
  /** True from that press until the chat, the model or a turn changes. */
  refusing: boolean;
  /** The reading's own words for why the model does not take Lean; null before an answer or when it does. */
  why: string | null;
  /** False only once a reading has answered that the model does not take Lean; true before any answer and when it cannot be read. */
  available: boolean;
  /** The remembered default a new chat opens on, and its setters (the new-chat screen's switches). */
  defaults: LeanWord;
  setDefaultLean: (next: boolean) => void;
  setDefaultDropThinking: (next: boolean) => void;
};

const NOT_SET: LeanWord = { lean: false, dropThinking: false };

/** The key a chat with no id yet is held under. */
const NEW_CHAT_KEY = '';

// ---- The picks: the word each chat was given from its composer since the page opened. One store, so the chip and
// the send of the same chat read the same word. A change replaces the map, so a reader's snapshot never mutates.
let picks: ReadonlyMap<string, LeanWord> = new Map();
const pickListeners = new Set<() => void>();

function subscribeToPicks(listener: () => void): () => void {
  pickListeners.add(listener);
  return () => {
    pickListeners.delete(listener);
  };
}

function readPicks(): ReadonlyMap<string, LeanWord> {
  return picks;
}

function changePicks(change: (next: Map<string, LeanWord>) => void): void {
  const next = new Map(picks);
  change(next);
  picks = next;
  pickListeners.forEach((listener) => listener());
}

/** A new chat was just sent and now has an id: the word it was sent with becomes that chat's own pick. */
export function adoptLeanChat(establishedId: string, sentWord: LeanWord): void {
  changePicks((next) => {
    next.set(establishedId, sentWord);
    next.delete(NEW_CHAT_KEY);
  });
}

// ---- The remembered default: one preference, both words false until set, written only from the new-chat screen.

/** The preference comes from the server and from other devices: anything that is not a pair of booleans reads as not set. */
function narrowDefaults(stored: unknown): LeanWord {
  if (typeof stored !== 'object' || stored === null) return NOT_SET;
  return {
    lean: 'lean' in stored && stored.lean === true,
    dropThinking: 'dropThinking' in stored && stored.dropThinking === true,
  };
}

function readStoredDefaults(): unknown {
  return readUserPreference<unknown>('leanContextDefaults', null);
}

function writeDefaults(next: LeanWord): void {
  writeUserPreference('leanContextDefaults', next);
  // A new chat that has not been sent follows the default, whatever its chip picked before.
  changePicks((picked) => {
    picked.delete(NEW_CHAT_KEY);
  });
}

// ---- The word.

/**
 * The chat's word, in the order it is looked for: the pick made since the chat was opened; else the word the chat's
 * row holds; else, for a new chat only (no id yet), the remembered default. A chat that has an id and whose row
 * holds no word reads off: the default is what a NEW chat starts with, never a word given to older chats.
 * `sendable` is false while a chat with an id has neither a pick nor an answered row, so a send then carries no word.
 */
function useLeanState(
  chatId: string | null,
  sessionLean: LeanWord | null,
): { word: LeanWord; defaults: LeanWord; sendable: boolean } {
  const stored = useSyncExternalStore(subscribeToUserPreferences, readStoredDefaults);
  const defaults = useMemo(() => narrowDefaults(stored), [stored]);
  const chatPicks = useSyncExternalStore(subscribeToPicks, readPicks);
  const pick = chatPicks.get(chatId ?? NEW_CHAT_KEY) ?? null;
  const word = chatPicks.get(chatId ?? NEW_CHAT_KEY) ?? sessionLean ?? (chatId === null ? defaults : NOT_SET);
  return { word, defaults, sendable: chatId === null || pick !== null || sessionLean !== null };
}

/**
 * Used by chat's useChatComposerState: the word a send carries, as the person set it, or null while the open chat's
 * row has not answered (the send then carries none and leaves the row as it is). Whether the model takes the word is
 * the service's reading to say, never this send's.
 */
export function useLeanWord(chatId: string | null, sessionLean: LeanWord | null): LeanWord | null {
  const { word, sendable } = useLeanState(chatId, sessionLean);
  return sendable ? word : null;
}

// ---- The reading.

function narrowReading(body: unknown): LeanReadingAnswer | null {
  if (typeof body !== 'object' || body === null) return null;
  if (!('available' in body) || typeof body.available !== 'boolean') return null;
  if (!('running' in body) || typeof body.running !== 'boolean') return null;
  return {
    available: body.available,
    running: body.running,
    why: 'why' in body && typeof body.why === 'string' ? body.why : null,
    freedTokens: 'freedTokens' in body && typeof body.freedTokens === 'number' && Number.isFinite(body.freedTokens) ? body.freedTokens : null,
  };
}

/**
 * The service's reading for the chat and model, asked when either changes and when a turn of the chat ends, never on
 * a clock. Null until an answer lands, for a chat that is not Claude's, and when the reading cannot be read: the
 * controls then draw from the chat's word alone. An answer belongs to the chat and model it was asked for.
 */
function useLeanReading(provider: LLMProvider, model: string, chatId: string | null, turnEnds: number): LeanReadingAnswer | null {
  const askedFor = `${provider}|${model}|${chatId ?? ''}`;
  const [held, setHeld] = useState<{ askedFor: string; answer: LeanReadingAnswer | null } | null>(null);

  useEffect(() => {
    if (provider !== 'claude' || !model) return undefined;
    let cancelled = false;

    const read = async () => {
      let answer: LeanReadingAnswer | null = null;
      try {
        const response = await api.leanContext.reading({ provider, model, sessionId: chatId });
        if (response.ok) answer = narrowReading(await response.json());
      } catch (error) {
        console.error(`Lean context: the reading for ${provider} ${model} could not be read:`, error);
      }
      if (!cancelled) setHeld({ askedFor, answer });
    };

    void read();
    return () => {
      cancelled = true;
    };
  }, [provider, model, chatId, turnEnds, askedFor]);

  return held !== null && held.askedFor === askedFor ? held.answer : null;
}

// ---- The hook.

/**
 * Used by chat's ChatComposer (the chip) and ProviderSelectionEmptyState (the new-chat switches): the chat's Lean
 * word, the service's reading for it and the setters. The chip's presses set the chat's pick and never the default;
 * the new-chat switches set the default and never a chat's pick.
 */
export function useLeanContext({ provider, model, chatId, sessionLean, isLoading }: LeanContextInput): LeanContext {
  const { word, defaults } = useLeanState(chatId, sessionLean);
  const [turnEnds, setTurnEnds] = useState(0);
  const [refusedFor, setRefusedFor] = useState<string | null>(null);
  const chatKey = chatId ?? NEW_CHAT_KEY;
  const refusalKey = `${chatKey}|${model}`;

  // A turn that ends asks for a fresh figure; a turn that starts takes the refusal down.
  const previousTurn = useRef({ chatId, isLoading });
  useEffect(() => {
    const before = previousTurn.current;
    previousTurn.current = { chatId, isLoading };
    if (before.chatId !== chatId) return;
    if (before.isLoading && !isLoading) setTurnEnds((count) => count + 1);
    if (!before.isLoading && isLoading) setRefusedFor(null);
  }, [chatId, isLoading]);

  const reading = useLeanReading(provider, model, chatId, turnEnds);

  const toggleLean = useCallback(() => {
    changePicks((next) => next.set(chatKey, { lean: !word.lean, dropThinking: word.dropThinking }));
  }, [chatKey, word]);
  const toggleDropThinking = useCallback(() => {
    changePicks((next) => next.set(chatKey, { lean: word.lean, dropThinking: !word.dropThinking }));
  }, [chatKey, word]);
  const refuse = useCallback(() => setRefusedFor(refusalKey), [refusalKey]);
  const setDefaultLean = useCallback((next: boolean) => writeDefaults({ ...defaults, lean: next }), [defaults]);
  const setDefaultDropThinking = useCallback((next: boolean) => writeDefaults({ ...defaults, dropThinking: next }), [defaults]);

  const available = reading?.available ?? true;
  const chip = useMemo<ComposerLeanChipReading | null>(() => {
    if (provider !== 'claude') return null;
    return {
      on: word.lean,
      available,
      running: reading?.running ?? true,
      freedTokens: reading?.freedTokens ?? null,
      dropThinking: word.dropThinking,
    };
  }, [provider, word, available, reading]);

  return {
    chip,
    toggleLean,
    toggleDropThinking,
    refuse,
    refusing: refusedFor === refusalKey && !available,
    why: reading?.why ?? null,
    available,
    defaults,
    setDefaultLean,
    setDefaultDropThinking,
  };
}
