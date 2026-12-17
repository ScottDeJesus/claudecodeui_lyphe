/**
 * The app's one door to the Lean context service (`rust/lean-context`): `/health`, a chat's `/stats` and the `DELETE` of a chat's
 * store. Every answer is parsed here, once, into a typed value; a service that is down, slow or answers something else is `null`
 * (or `false`) and never throws, because a stopped service is a state the callers decide on, not a fault.
 */

const HEALTH_TIMEOUT_MS = 2_000;
const STATS_TIMEOUT_MS = 2_000;
const DELETE_TIMEOUT_MS = 5_000;
const SERVICE_NAME = 'lean-context';

export type LeanServiceHealth = { upstreams: string[] };
/** `freedChars` is null when the service does not count it. */
export type LeanChatStats = { keys: number; freedTokens: number; freedChars: number | null };
export type LeanDeleteOutcome = 'deleted' | 'refused' | 'unreachable';

export type LeanServiceClient = {
  /** The service's `/health` answer, or null when it did not answer within two seconds with its own shape. */
  health(): Promise<LeanServiceHealth | null>;
  /** One chat's store figures, or null when the service did not answer them. */
  stats(chatId: string): Promise<LeanChatStats | null>;
  /** `deleted`: a 200 (a chat with no store answers it too). `refused`: the service answered, with another status. `unreachable`: no answer in time. */
  deleteStore(chatId: string): Promise<LeanDeleteOutcome>;
};

export function createLeanServiceClient(serviceUrl: string): LeanServiceClient {
  const chatUrl = (chatId: string): string => `${serviceUrl}/c/${encodeURIComponent(chatId)}`;

  return {
    async health() {
      const body = await getJson(`${serviceUrl}/health`, HEALTH_TIMEOUT_MS);
      if (!isRecord(body) || body.service !== SERVICE_NAME || !isStringArray(body.upstreams)) return null;
      return { upstreams: body.upstreams };
    },

    async stats(chatId) {
      const body = await getJson(`${chatUrl(chatId)}/stats`, STATS_TIMEOUT_MS);
      if (!isRecord(body) || !isCount(body.keys) || !isCount(body.freed_tokens)) return null;
      return { keys: body.keys, freedTokens: body.freed_tokens, freedChars: isCount(body.freed_chars) ? body.freed_chars : null };
    },

    async deleteStore(chatId) {
      try {
        const response = await fetch(chatUrl(chatId), { method: 'DELETE', signal: AbortSignal.timeout(DELETE_TIMEOUT_MS) });
        await response.body?.cancel();
        return response.status === 200 ? 'deleted' : 'refused';
      } catch {
        // Down or slow: the caller keeps the chat on the ledger and the next drain tries again.
        return 'unreachable';
      }
    },
  };
}

async function getJson(url: string, timeoutMs: number): Promise<unknown> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (response.status !== 200) {
      await response.body?.cancel();
      return null;
    }
    return await response.json();
  } catch {
    // Connection refused, timed out or not JSON: all read as "no answer".
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}
