import { useMemo } from 'react';

import { useHeal } from '@/modules/heal';
import { DISPATCHER_ALL_TOPIC, useLiveTopic } from '@/modules/live-bus';
import { bugCost, featureCost, healCost, healCostByDay, SUBSCRIPTION_RATES, worthOf } from '@/modules/outcomes/outcomeFigures';
import type { OutcomeCost, OutcomeRateId, TokenRate } from '@/modules/outcomes/outcomeFigures';
import { useOutcomeRate } from '@/modules/outcomes/useOutcomeRate';
import type { DispatcherLanePicture } from '@/shared/types';

/** How many days the heals' chart shows at most, today included. */
const CHART_DAYS_MOST = 30;

/** What each kind of outcome cost over the window: `null` where its source has not answered. */
/**
 * A kind's cost with its subscription tokens VALUED: `worth` what they would have cost at the chosen model's API rate over the
 * window, `worthEach` that per landed outcome, and each row's own. A worth is never a spend: nothing was charged for it. Null
 * where the kind has no subscription tokens to value.
 */
export type OutcomeWorthCost = Omit<OutcomeCost, 'rows'> & { worth: number | null; worthEach: number | null; rows: (OutcomeCost['rows'][number] & { worth: number | null })[] };

function valued(cost: OutcomeCost, rate: TokenRate): OutcomeWorthCost {
  const worth = worthOf(cost.sub, rate);
  return { ...cost, worth, worthEach: worth === null || cost.count === 0 ? null : worth / cost.count, rows: cost.rows.map((row) => ({ ...row, worth: worthOf(row.sub, rate) })) };
}

export type OutcomeCosts = {
  features: OutcomeWorthCost | null;
  bugs: OutcomeWorthCost | null;
  heals: OutcomeWorthCost | null;
  /** The model whose API rate the worths are at, its name, and the press that changes it. */
  rate: OutcomeRateId;
  rateLabel: string;
  setRate: (id: OutcomeRateId) => void;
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
  const [rateId, setRate] = useOutcomeRate();

  return useMemo(() => {
    const rate = SUBSCRIPTION_RATES[rateId];
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (days - 1));
    const since = start.getTime();
    return {
      features: plans === null ? null : valued(featureCost(plans, since), rate),
      bugs: cards === null ? null : valued(bugCost(cards), rate),
      heals: heals === null ? null : valued(healCost(heals, since), rate),
      rate: rateId,
      rateLabel: rate.label,
      setRate,
      healDays: heals === null ? [] : healCostByDay(heals, Math.min(days, CHART_DAYS_MOST)),
    };
  }, [plans, cards, heals, days, rateId, setRate]);
}
