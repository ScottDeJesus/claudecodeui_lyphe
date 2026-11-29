import { useMemo } from 'react';

import { useHeal } from '@/modules/heal';
import { DISPATCHER_ALL_TOPIC, useLiveTopic } from '@/modules/live-bus';
import { bugCost, featureCost, healCost, healCostByDay } from '@/modules/outcomes/outcomeFigures';
import type { OutcomeCost } from '@/modules/outcomes/outcomeFigures';
import type { DispatcherLanePicture } from '@/shared/types';

/** How many days the heals' chart shows at most, today included. */
const CHART_DAYS_MOST = 30;

/** What each kind of outcome cost over the window: `null` where its source has not answered. */
export type OutcomeCosts = {
  features: OutcomeCost | null;
  bugs: OutcomeCost | null;
  heals: OutcomeCost | null;
  /** The heals' cost per landed heal, a day at a time; empty where Heal has not answered. */
  healDays: { day: string; each: number | null; landed: number }[];
};

/**
 * WHAT AN OUTCOME COST, over the last `days` days, from what the app already holds: the dispatcher's frame on the live bus (the
 * plans with their paid dollars, tokens and running time; the cards it walked, with each stage's) and Heal's one reading (each
 * heal's cost). No request of its own, so it is as fresh as those two are.
 *
 * Used, through this module's barrel, by the analytics module's Outcomes section and the debrief module's Today page.
 */
export function useOutcomeCosts(days: number): OutcomeCosts {
  const lane = useLiveTopic<DispatcherLanePicture>(DISPATCHER_ALL_TOPIC)?.payload ?? null;
  const { summary } = useHeal();
  const plans = Array.isArray(lane?.plans) ? lane.plans : null;
  const cards = Array.isArray(lane?.cards) ? lane.cards : null;
  const heals = summary?.heals ?? null;

  return useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (days - 1));
    const since = start.getTime();
    return {
      features: plans === null ? null : featureCost(plans, since),
      bugs: cards === null ? null : bugCost(cards),
      heals: heals === null ? null : healCost(heals, since),
      healDays: heals === null ? [] : healCostByDay(heals, Math.min(days, CHART_DAYS_MOST)),
    };
  }, [plans, cards, heals, days]);
}
