import type { sessionsDb } from '@/modules/database/index.js';
import { QWEN_COLAB_MODEL_VALUE } from '@/modules/self-hosted/index.js';

/** The row facts the namer decides on (`sessionsDb.nameFactsOf`). */
export type NameFacts = NonNullable<ReturnType<typeof sessionsDb.nameFactsOf>>;

/**
 * Whether a chat's row lets a naming pass run at all: an app chat, not archived, with no name a person gave, and not a Qwen4 chat.
 *
 * WHY A QWEN4 CHAT IS LEFT OUT. The picker's Qwen4 row runs the chat on this box's own llama.cpp so that nothing of it goes to Anthropic
 * (operator, 2026-12-08: "fully private"), and a naming pass sends its first and latest exchanges to Haiku. Such a chat keeps the label it
 * has, the opening words of its first message (`buildCloudCliSessionName`) unless a person renamed it. It is told apart by the model the
 * chat stores (`QWEN_COLAB_MODEL_VALUE`), written on every send: a chat moved to Claude is named again, a chat moved to Qwen4 no longer.
 *
 * Kept in a leaf of its own so it can be run without the websocket and provider modules the namer itself loads.
 *
 * Consumers: `chat-namer.service.ts` (`considerChat`).
 */
export function isNamingCandidate(facts: NameFacts): boolean {
  if (!facts.appCreated || facts.isArchived) return false;
  if (facts.nameGiven) return false;
  return facts.model !== QWEN_COLAB_MODEL_VALUE;
}
