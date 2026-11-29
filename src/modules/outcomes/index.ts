// The outcomes module's public surface: what a finished thing cost, read from what the app already holds. It draws nothing: its
// two surfaces are the analytics module's Outcomes section and the debrief module's Today page.
export { useOutcomeCosts } from '@/modules/outcomes/useOutcomeCosts';
export type { OutcomeCosts } from '@/modules/outcomes/useOutcomeCosts';
export type { OutcomeCost, OutcomeCostRow } from '@/modules/outcomes/outcomeFigures';
