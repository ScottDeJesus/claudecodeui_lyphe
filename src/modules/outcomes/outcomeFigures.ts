import type { DispatcherCard, DispatcherPlan } from '@/shared/types';

/** One landed outcome at its cost: paid dollars, tokens (0 where none are counted), running time and when, where known; a heal's rows closed. */
export type OutcomeCostRow = { key: string; title: string; usd: number; tokens: number; seconds: number | null; at: number | null; closed?: number; /** The tokens of its work that rode the subscription and so paid nothing; null where it had none, or they are not counted (a heal). */ sub: SubscriptionTokens | null };
/**
 * Tokens that rode the Claude subscription: the stages that billed no dollars. `tokensIn` is everything read (fresh input, cache
 * reads and cache writes together, as the dispatcher counts it), `cacheRead` the part of it served from the cache (0 where the
 * record does not say, which values that part at the full input rate).
 */
export type SubscriptionTokens = { tokensIn: number; tokensOut: number; cacheRead: number };
/** What a model's API charges for a million tokens, in dollars: fresh input, output, and input read from the cache. */
export type TokenRate = { label: string; input: number; output: number; cacheRead: number };
/** The models whose published rates subscription tokens can be valued at. */
export type OutcomeRateId = 'fable' | 'opus' | 'sonnet' | 'haiku';

/**
 * ANTHROPIC'S PUBLISHED API RATES, dollars per million tokens, as its pricing page stood on 2026-11-29
 * (platform.claude.com/docs/en/about-claude/pricing). Haiku 5.5 is its rate for a prompt over 100,000 tokens, which an agent's
 * sitting nearly always is. They are for VALUING tokens that rode the subscription, never for a bill: nothing here was charged.
 * A rate that moves is changed here.
 */
export const SUBSCRIPTION_RATES: Record<OutcomeRateId, TokenRate> = {
  fable: { label: 'Fable 5.2', input: 8, output: 40, cacheRead: 0.2 },
  opus: { label: 'Opus 5.5', input: 4, output: 20, cacheRead: 0.2 },
  sonnet: { label: 'Sonnet 5.5', input: 2, output: 10, cacheRead: 0.1 },
  haiku: { label: 'Haiku 5.5', input: 0.5, output: 2.5, cacheRead: 0.05 },
};
export const OUTCOME_RATE_IDS: readonly OutcomeRateId[] = ['fable', 'opus', 'sonnet', 'haiku'];

/**
 * What subscription tokens would have cost at a model's API rate: the cached part of the input at the cache-read rate, the rest of
 * it at the input rate, the output at the output rate. A cache write is in the input and is valued as plain input, a little under
 * what the API charges for one. Null for no tokens: nothing to value is not a value of $0.
 */
export function worthOf(sub: SubscriptionTokens | null, rate: TokenRate): number | null {
  if (sub === null || sub.tokensIn + sub.tokensOut <= 0) return null;
  const cached = Math.min(Math.max(sub.cacheRead, 0), sub.tokensIn);
  return ((sub.tokensIn - cached) * rate.input + cached * rate.cacheRead + sub.tokensOut * rate.output) / 1e6;
}

type StageTokens = { cost_usd: number; tokens_in: number; tokens_out: number; tokens_cache_read?: number | null };

/** The tokens of the stages that billed nothing; null when there were none. */
function subscriptionOf(stages: readonly StageTokens[]): SubscriptionTokens | null {
  const free = stages.filter((stage) => !(stage.cost_usd > 0));
  const sub = {
    tokensIn: free.reduce((sum, stage) => sum + (stage.tokens_in || 0), 0),
    tokensOut: free.reduce((sum, stage) => sum + (stage.tokens_out || 0), 0),
    cacheRead: free.reduce((sum, stage) => sum + (stage.tokens_cache_read ?? 0), 0),
  };
  return sub.tokensIn + sub.tokensOut > 0 ? sub : null;
}

function addSub(a: SubscriptionTokens | null, b: SubscriptionTokens | null): SubscriptionTokens | null {
  if (a === null) return b;
  if (b === null) return a;
  return { tokensIn: a.tokensIn + b.tokensIn, tokensOut: a.tokensOut + b.tokensOut, cacheRead: a.cacheRead + b.cacheRead };
}
/** One kind of outcome over a window: how many landed, every paid dollar on that kind of work (the lost included), dollars and tokens per landed one (null with none landed), what was lost and on how many, and the landed ones dearest first. */
export type OutcomeCost = { count: number; usd: number; each: number | null; tokensEach: number | null; lostUsd: number; lostCount: number; rows: OutcomeCostRow[]; /** The subscription tokens of that kind of work over the window, the lost included; null where none are counted. */ sub: SubscriptionTokens | null };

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
function costOf(landed: OutcomeCostRow[], lostUsd: number, lostCount: number, lostSub: SubscriptionTokens | null = null): OutcomeCost {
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
    sub: landed.reduce<SubscriptionTokens | null>((sum, row) => addSub(sum, row.sub), lostSub),
  };
}

/** The roadmap's features: the plans that completed inside the window, each at its own paid dollars, tokens and running time. */
export function featureCost(plans: readonly DispatcherPlan[], since: number): OutcomeCost {
  const landed = plans
    .filter((plan) => plan.status === 'complete' && plan.completed_at !== null && Date.parse(plan.completed_at) >= since)
    .map((plan) => {
      // Stage by stage where the plan carries its stages: a plan can pay a vendor for one stage and ride the subscription for the
      // next. A plan with none that paid nothing rode it whole.
      const stages = (plan.phases ?? []).flatMap((phase) => phase.stages ?? []);
      const sub = stages.length > 0 ? subscriptionOf(stages) : subscriptionOf([plan]);
      return { key: plan.name, title: plan.delivers ?? plan.goal ?? plan.name, usd: plan.cost_usd, tokens: plan.tokens, seconds: plan.runtime_s, at: Date.parse(plan.completed_at ?? ''), sub };
    });
  return costOf(landed, 0, 0);
}

/**
 * The bugs: the cards the dispatcher walked to `done`, each at the sum of its stages. The dispatcher's frame holds a walk for a
 * day after it ends, so this is the last day whatever the window; a walk stopped or handed back is the lost.
 */
export function bugCost(cards: readonly DispatcherCard[]): OutcomeCost {
  const paidOf = (card: DispatcherCard) => card.stages.reduce((sum, stage) => sum + stage.cost_usd, 0);
  const tokensOf = (card: DispatcherCard) => card.stages.reduce((sum, stage) => sum + stage.tokens_in + stage.tokens_out, 0);
  const landed = cards.filter((card) => card.state === 'done').map((card) => ({ key: `${card.board}/${card.card}`, title: card.title, usd: paidOf(card), tokens: tokensOf(card), seconds: null, at: null, sub: subscriptionOf(card.stages) }));
  const lost = cards.filter((card) => card.state === 'stopped' || card.state === 'handed-back');
  const lostSub = lost.reduce<SubscriptionTokens | null>((sum, card) => addSub(sum, subscriptionOf(card.stages)), null);
  return costOf(landed, lost.reduce((sum, card) => sum + paidOf(card), 0), lost.length, lostSub);
}

/** The heals: those that ended `done` inside the window, each at its own cost; a blocked heal's cost is the lost. */
export function healCost(heals: readonly OutcomeHeal[], since: number): OutcomeCost {
  const ended = heals.filter((heal) => heal.ended_at !== null && heal.ended_at * 1000 >= since);
  const landed = ended.filter((heal) => heal.status === 'done').map((heal) => ({ key: heal.id, title: heal.kind, usd: heal.cost_usd, tokens: 0, seconds: null, at: (heal.ended_at ?? 0) * 1000, closed: heal.closed, sub: null }));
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
