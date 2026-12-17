import { leanStoreDeletesDb } from '@/modules/database/index.js';

import { CHAT_ID_PATTERN } from './lean-context.config.js';
import type { LeanServiceClient } from './lean-context.client.js';

/**
 * The delete ledger's two verbs: a deleted chat's id is written down (`enqueue`), and the ledger is worked off (`drain`) by asking
 * the service to delete each chat's store, a row leaving the ledger only when the service answered 200. A stopped service leaves its
 * rows where they are. There is no timer: a drain runs when a chat is deleted, once at boot and after every answered readiness check.
 */
export type LeanDeleteLedger = {
  enqueue(sessionIds: string[]): void;
  /** Resolves when the ledger has been worked off as far as the service allows; never rejects. */
  drain(): Promise<void>;
};

export function createLeanDeleteLedger(client: LeanServiceClient): LeanDeleteLedger {
  let running: Promise<void> | null = null;
  let askedAgain = false;

  async function workOffOnce(): Promise<void> {
    for (const sessionId of leanStoreDeletesDb.list()) {
      // The service only ever opens a store for an id of this shape, so any other id has none to delete.
      const outcome = CHAT_ID_PATTERN.test(sessionId) ? await client.deleteStore(sessionId) : 'deleted';
      if (outcome === 'deleted') {
        leanStoreDeletesDb.remove(sessionId);
        continue;
      }
      console.warn(`[lean-context] the service did not confirm the delete of chat ${sessionId}'s store (${outcome}); it stays on the ledger`);
      // A refusal is this chat's store alone; a service that did not answer will not answer the rest either.
      if (outcome === 'unreachable') return;
    }
  }

  async function workOff(): Promise<void> {
    do {
      askedAgain = false;
      try {
        await workOffOnce();
      } catch (error) {
        console.warn('[lean-context] could not work off the delete ledger:', error);
      }
    } while (askedAgain);
  }

  return {
    enqueue(sessionIds) {
      for (const sessionId of sessionIds) leanStoreDeletesDb.add(sessionId);
    },

    // One drain at a time: a call that lands while one runs asks it to go round once more, so a row added mid-drain is not missed.
    drain() {
      if (running) {
        askedAgain = true;
        return running;
      }
      running = workOff().finally(() => {
        running = null;
      });
      return running;
    },
  };
}
