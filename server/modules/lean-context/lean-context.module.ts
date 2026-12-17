import type { Express } from 'express';

import { authenticateToken } from '@/modules/auth/index.js';
import { onSessionsDeleted } from '@/modules/database/index.js';
import { providerRuntimeService } from '@/modules/providers/index.js';

import { createLeanServiceClient } from './lean-context.client.js';
import { resolveServiceUrl } from './lean-context.config.js';
import { createLeanDeleteLedger } from './lean-context.ledger.js';
import { createLeanContextRouter } from './lean-context.routes.js';
import { createLeanContextService } from './lean-context.service.js';

/**
 * Lean context for chats, the app's side. Registers the runtime's two hooks (`useChatLean`), subscribes to chat deletions so a
 * deleted chat's store is removed from the service (now, or from the ledger once the service is back), works the ledger off once
 * for what was left from before this boot, and mounts the operator's reading route at `/api/lean-context`.
 */
export function createLeanContextModule(app: Express): void {
  const serviceUrl = resolveServiceUrl(process.env.LEAN_CONTEXT_ADDR);
  const client = createLeanServiceClient(serviceUrl);
  const ledger = createLeanDeleteLedger(client);
  const service = createLeanContextService({ serviceUrl, client, ledger });

  providerRuntimeService.useChatLean({ launchFor: service.launchFor, ready: service.ready });

  onSessionsDeleted((sessionIds) => {
    ledger.enqueue(sessionIds);
    void ledger.drain();
  });
  void ledger.drain();

  app.use('/api/lean-context', authenticateToken, createLeanContextRouter(service));
}
