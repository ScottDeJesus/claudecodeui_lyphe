import type { ProviderRuntimeContext, ProviderRuntimeWriter } from '@/shared/types.js';

type TurnContext = Pick<ProviderRuntimeContext, 'turns'>;

/**
 * Opens the run of a turn the CLI began with no message pending (a background task's wake-up, a missed steer's own
 * turn) through the context's `turns` hook, and answers its writer; null when there is no chat to open it for, the
 * chat already has a running run, or the hook throws. A throw is logged and the turn goes on, on the writer it had:
 * the run registry failing must never break the CLI's stream.
 * Consumed by `claude-runtime.provider.js` (`beginTurn`).
 */
export function openUnaskedTurnRun(
  context: TurnContext,
  input: { appSessionId: string | null | undefined; userId: string | number | null },
): ProviderRuntimeWriter | null {
  if (!input.appSessionId) return null;
  try {
    return context.turns.openUnaskedTurn({ appSessionId: input.appSessionId, provider: 'claude', userId: input.userId });
  } catch (error) {
    console.error('[Claude SDK] Could not open a run for a turn the CLI started on its own', {
      appSessionId: input.appSessionId,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}
