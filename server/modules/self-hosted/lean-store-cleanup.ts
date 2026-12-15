import { onSessionsDeleted } from '@/modules/database/index.js';

import { deleteLeanStore } from './lean-context.js';

/**
 * A chat's lean store goes with the chat: when a chat row is deleted (the sidebar's delete, the synchronizer pruning a
 * transcript that vanished from disk, a project's delete), its store in the lean-context service is deleted too
 * (`deleteLeanStore`). It rides the table's own announcement (`database/repositories/session-deletion.ts`), as Kaylee's
 * deleted-chat feed does, so nothing sweeps the store directory and nothing here knows which door deleted the chat.
 *
 * The announcement is synchronous and runs inside the delete, so each store's delete runs on after it, unawaited; one that
 * fails is logged with its chat id and stops nothing else.
 *
 * Consumers: `server/index.ts`, once at boot, beside Kaylee's module. Returns the unsubscribe.
 */
export function startLeanStoreCleanup(): () => void {
  return onSessionsDeleted((sessionIds) => {
    for (const sessionId of sessionIds) {
      deleteLeanStore(sessionId).catch((error: unknown) => {
        console.error(`[lean-context] The lean store of deleted chat ${sessionId} could not be deleted:`, error);
      });
    }
  });
}
