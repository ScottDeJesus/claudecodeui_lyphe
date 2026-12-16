import { sessionsDb } from '@/modules/database/index.js';
import { leanModelAllowed } from '@/modules/providers/index.js';
import type { ChatLeanHooks, ChatLeanLaunch, LeanReading } from '@/shared/lean-context-types.js';

import type { LeanServiceClient } from './lean-context.client.js';
import { CHAT_ID_PATTERN } from './lean-context.config.js';
import type { LeanDeleteLedger } from './lean-context.ledger.js';
import { DOWN_LINE, MODEL_LINE, REMOTE_LINE, upstreamLineFor } from './lean-context.lines.js';

const LEAN_ON = 1;
const CLAUDE_PROVIDER = 'claude';

export type LeanContextService = ChatLeanHooks & {
  reading(input: { provider: string; model: string; sessionId: string | null }): Promise<LeanReading>;
};

/**
 * Lean context's answers: the two hooks the Claude runtime asks (`launchFor`, `ready`) and the reading the composer's chip draws.
 * The service itself decides nothing about a chat; this decides only what the app tells the runtime about it.
 */
export function createLeanContextService(options: {
  serviceUrl: string;
  client: LeanServiceClient;
  ledger: LeanDeleteLedger;
}): LeanContextService {
  const { serviceUrl, client, ledger } = options;

  return {
    async launchFor({ appSessionId, onNode }): Promise<ChatLeanLaunch> {
      const row = sessionsDb.getSessionById(appSessionId);
      if (row?.lean !== LEAN_ON) return { on: false };
      if (onNode) return { on: false, refusal: REMOTE_LINE };
      return { on: true, serviceUrl, dropThinking: row.lean_drop_thinking === 1 };
    },

    async ready({ upstream }) {
      const health = await client.health();
      if (!health) return { ok: false, line: DOWN_LINE };
      const origin = withoutTrailingSlash(upstream);
      if (!health.upstreams.some((accepted) => withoutTrailingSlash(accepted) === origin)) {
        return { ok: false, line: upstreamLineFor(origin) };
      }
      // The service is up, so any chat deleted while it was down can have its store removed now.
      void ledger.drain();
      return { ok: true };
    },

    async reading({ provider, model, sessionId }) {
      const available = provider === CLAUDE_PROVIDER && leanModelAllowed(model);
      const health = await client.health();
      const stats = health && sessionId && CHAT_ID_PATTERN.test(sessionId) ? await client.stats(sessionId) : null;
      return {
        available,
        why: available ? null : MODEL_LINE,
        running: health !== null,
        freedTokens: stats?.freedTokens ?? null,
        keys: stats?.keys ?? null,
      };
    },
  };
}

function withoutTrailingSlash(origin: string): string {
  return origin.replace(/\/+$/, '');
}
