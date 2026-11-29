// The outcomes module's public surface: what a finished thing cost, read from what the app already holds. It draws nothing: its
// two surfaces are the analytics module's Outcomes section and the debrief module's Today page.
export { useOutcomeCosts } from '@/modules/outcomes/useOutcomeCosts';
export type { OutcomeCosts, OutcomeWorthCost } from '@/modules/outcomes/useOutcomeCosts';
export { OUTCOME_RATE_IDS, SUBSCRIPTION_RATES } from '@/modules/outcomes/outcomeFigures';
export type { OutcomeCost, OutcomeCostRow, OutcomeRateId } from '@/modules/outcomes/outcomeFigures';
