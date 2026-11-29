import { useDeskRoom } from '@/shared/hooks/useDeskRoom';

/**
 * Whether the R&D place has a desk's room: the window is wide enough for the list and the open candidate side by side (the shared
 * `useDeskRoom`).
 *
 * Used by `RndPanel`, to choose between its two layouts.
 */
export function useRndDesk(): boolean {
  return useDeskRoom();
}
