import { rulesAnswer, useRulesRead } from '@/modules/rules/hooks/useRulesRead';
import { api } from '@/shared/api';
import type { HookEvent } from '@/shared/rules-types';

async function readEvents(): Promise<HookEvent[]> {
  return (await rulesAnswer<{ events: HookEvent[] }>(await api.rules.hooks())).events;
}

/** The Hooks face's data: the manifest, read once each time the tab is opened. Nothing announces a manifest change, and nothing here writes one. */
export function useHookRows(): { events: HookEvent[] | null; loading: boolean; error: string | null } {
  const { value: events, loading, error } = useRulesRead(readEvents);
  return { events, loading, error };
}
