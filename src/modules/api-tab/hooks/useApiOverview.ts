import { useCallback, useEffect, useRef, useState } from 'react';

import { api, readApiJson } from '@/shared/api';
import type { DeepseekUsageSummary, JevSummary } from '@/shared/types';

/** The windows the overview can ask all three services for (each of them answers these three). */
export type ApiOverviewRange = 'today' | '7d' | '30d';

/** One of the three services the API tab holds, by its sub-tab's id. */
export type ApiProviderId = 'jev' | 'deepseek' | 'gemini';

/** What one service spent, as the overview compares it. */
export type ApiProviderSpend = {
  id: ApiProviderId;
  /** What it spent over the window, in dollars; null when its read failed or it carries no price. */
  usd: number | null;
  /** What it spent on each of its days, oldest first, keyed `YYYY-MM-DD`; empty when its read failed. */
  days: { day: string; usd: number }[];
  /** Whether its read failed: the row says so and compares nothing. */
  failed: boolean;
};

/** The fields of Gemini's two doors the overview reads (the gemini-spend module owns the whole shapes). */
type GeminiConnectorSpend = { total_usd: number; days: { date: string; production_usd: number; budgets_usd: number }[] };
type GeminiMeterSpend = { cost_usd: number | null; days: { date: string; cost_usd: number | null }[] };

async function readJev(range: ApiOverviewRange): Promise<ApiProviderSpend> {
  const summary = await readApiJson<JevSummary>(await api.jev.summary(range, 0));
  return { id: 'jev', usd: summary.totals.usd, days: summary.days.map((day) => ({ day: day.day, usd: day.usd ?? 0 })), failed: false };
}

async function readDeepseek(range: ApiOverviewRange): Promise<ApiProviderSpend> {
  const summary = await readApiJson<DeepseekUsageSummary>(await api.deepseek.usage(range, 0));
  return { id: 'deepseek', usd: summary.totals.usd, days: summary.days.map((day) => ({ day: day.day, usd: day.usd })), failed: false };
}

/** Gemini is two doors, the house's connector and this app's own meter: either answering is a reading, and their days add up. */
async function readGemini(range: ApiOverviewRange): Promise<ApiProviderSpend> {
  const [connector, meter] = await Promise.allSettled([
    api.geminiUsage.usage(range).then((response) => readApiJson<GeminiConnectorSpend>(response)),
    api.geminiMeter.usage(range).then((response) => readApiJson<GeminiMeterSpend>(response)),
  ]);
  if (connector.status === 'rejected' && meter.status === 'rejected') throw new Error('gemini');
  const byDay = new Map<string, number>();
  let usd = 0;
  if (connector.status === 'fulfilled') {
    usd += connector.value.total_usd;
    for (const day of connector.value.days) byDay.set(day.date, (byDay.get(day.date) ?? 0) + day.production_usd + day.budgets_usd);
  }
  if (meter.status === 'fulfilled') {
    usd += meter.value.cost_usd ?? 0;
    for (const day of meter.value.days) byDay.set(day.date, (byDay.get(day.date) ?? 0) + (day.cost_usd ?? 0));
  }
  const days = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, spent]) => ({ day, usd: spent }));
  return { id: 'gemini', usd, days, failed: false };
}

const READS: Record<ApiProviderId, (range: ApiOverviewRange) => Promise<ApiProviderSpend>> = { jev: readJev, deepseek: readDeepseek, gemini: readGemini };
const ORDER: ApiProviderId[] = ['jev', 'deepseek', 'gemini'];

/**
 * THE OVERVIEW'S READ: what each of the three services spent over the window, read once from the routes their own views read
 * (`api.jev.summary`, `api.deepseek.usage`, Gemini's two doors), on mount, on a change of window and on `refresh`. A service whose
 * read fails is marked failed and the others still answer. It holds no socket: the overview is a comparison to glance at, and each
 * service's own view is the live one.
 *
 * Used by `ApiOverview`.
 */
export function useApiOverview(range: ApiOverviewRange): { spends: ApiProviderSpend[] | null; refresh: () => void } {
  // What the three answered for the window on screen; null until the first read settles.
  const [spends, setSpends] = useState<ApiProviderSpend[] | null>(null);
  // Which read is the newest: an older one that settles later is dropped.
  const turnRef = useRef(0);

  const read = useCallback(() => {
    turnRef.current += 1;
    const turn = turnRef.current;
    void Promise.allSettled(ORDER.map((id) => READS[id](range))).then((answers) => {
      if (turn !== turnRef.current) return;
      setSpends(answers.map((answer, index) => (answer.status === 'fulfilled' ? answer.value : { id: ORDER[index], usd: null, days: [], failed: true })));
    });
  }, [range]);

  useEffect(() => {
    read();
    return () => {
      turnRef.current += 1;
    };
  }, [read]);

  return { spends, refresh: read };
}
