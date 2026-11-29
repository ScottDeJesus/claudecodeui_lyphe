import type { DispatcherCard, DispatcherPlan } from '@/shared/types';

/** One landed outcome at its cost: paid dollars, tokens (0 where none are counted), running time and when, where known; a heal's rows closed. */
export type OutcomeCostRow = { key: string; title: string; usd: number; tokens: number; seconds: number | null; at: number | null; closed?: number };
/** One kind of outcome over a window: how many landed, every paid dollar on that kind of work (the lost included), dollars and tokens per landed one (null with none landed), what was lost and on how many, and the landed ones dearest first. */
export type OutcomeCost = { count: number; usd: number; each: number | null; tokensEach: number | null; lostUsd: number; lostCount: number; rows: OutcomeCostRow[] };

/** The fields of a heal the figures read (the heal module owns the whole shape, `HealCard`). */
export type OutcomeHeal = { id: string; kind: string; status: 'running' | 'done' | 'blocked'; ended_at: number | null; closed: number; cost_usd: number };

/** A day as the figures key it (`YYYY-MM-DD`), in the reader's own zone. */
export function outcomeDayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/**
 * ONE KIND OF OUTCOME, COSTED: every paid dollar that went on that kind of work, the lost included, over the outcomes that landed.
 * `rows` are the landed ones, dearest first; `lost` what was paid for work that did not land.
 */
function costOf(landed: OutcomeCostRow[], lostUsd: number, lostCount: number): OutcomeCost {
  const paid = landed.reduce((sum, row) => sum + row.usd, 0);
  const tokens = landed.reduce((sum, row) => sum + row.tokens, 0);
  return {
    count: landed.length,
    usd: paid + lostUsd,
    each: landed.length === 0 ? null : (paid + lostUsd) / landed.length,
    tokensEach: landed.length === 0 ? null : tokens / landed.length,
    lostUsd,
    lostCount,
    rows: [...landed].sort((a, b) => b.usd - a.usd || b.tokens - a.tokens),
  };
}

/** The roadmap's features: the plans that completed inside the window, each at its own paid dollars, tokens and running time. */
export function featureCost(plans: readonly DispatcherPlan[], since: number): OutcomeCost {
  const landed = plans
    .filter((plan) => plan.status === 'complete' && plan.completed_at !== null && Date.parse(plan.completed_at) >= since)
    .map((plan) => ({ key: plan.name, title: plan.delivers ?? plan.goal ?? plan.name, usd: plan.cost_usd, tokens: plan.tokens, seconds: plan.runtime_s, at: Date.parse(plan.completed_at ?? '') }));
  return costOf(landed, 0, 0);
}

/**
 * The bugs: the cards the dispatcher walked to `done`, each at the sum of its stages. The dispatcher's frame holds a walk for a
 * day after it ends, so this is the last day whatever the window; a walk stopped or handed back is the lost.
 */
export function bugCost(cards: readonly DispatcherCard[]): OutcomeCost {
  const paidOf = (card: DispatcherCard) => card.stages.reduce((sum, stage) => sum + stage.cost_usd, 0);
  const tokensOf = (card: DispatcherCard) => card.stages.reduce((sum, stage) => sum + stage.tokens_in + stage.tokens_out, 0);
  const landed = cards.filter((card) => card.state === 'done').map((card) => ({ key: `${card.board}/${card.card}`, title: card.title, usd: paidOf(card), tokens: tokensOf(card), seconds: null, at: null }));
  const lost = cards.filter((card) => card.state === 'stopped' || card.state === 'handed-back');
  return costOf(landed, lost.reduce((sum, card) => sum + paidOf(card), 0), lost.length);
}

/** The heals: those that ended `done` inside the window, each at its own cost; a blocked heal's cost is the lost. */
export function healCost(heals: readonly OutcomeHeal[], since: number): OutcomeCost {
  const ended = heals.filter((heal) => heal.ended_at !== null && heal.ended_at * 1000 >= since);
  const landed = ended.filter((heal) => heal.status === 'done').map((heal) => ({ key: heal.id, title: heal.kind, usd: heal.cost_usd, tokens: 0, seconds: null, at: (heal.ended_at ?? 0) * 1000, closed: heal.closed }));
  const blocked = ended.filter((heal) => heal.status === 'blocked');
  return costOf(landed, blocked.reduce((sum, heal) => sum + heal.cost_usd, 0), blocked.length);
}

/**
 * The heals' cost a day at a time, oldest first and ending today: what the day's heals cost, the blocked included, over the heals
 * that landed that day. A day with none landed is null (no reading), never a zero.
 */
export function healCostByDay(heals: readonly OutcomeHeal[], days: number, now = new Date()): { day: string; each: number | null; landed: number }[] {
  const keys = Array.from({ length: days }, (_, index) => {
    const day = new Date(now);
    day.setDate(day.getDate() - (days - 1 - index));
    return outcomeDayKey(day);
  });
  const byDay = new Map(keys.map((key) => [key, { paid: 0, landed: 0 }]));
  for (const heal of heals) {
    if (heal.ended_at === null || heal.status === 'running') continue;
    const day = byDay.get(outcomeDayKey(new Date(heal.ended_at * 1000)));
    if (day === undefined) continue;
    day.paid += heal.cost_usd;
    if (heal.status === 'done') day.landed += 1;
  }
  return keys.map((key) => {
    const day = byDay.get(key) ?? { paid: 0, landed: 0 };
    return { day: key, each: day.landed === 0 ? null : day.paid / day.landed, landed: day.landed };
  });
}
