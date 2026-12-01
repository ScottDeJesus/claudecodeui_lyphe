import { AreteStation } from '@/modules/arete/AreteStation';
import { useArete } from '@/modules/arete/hooks/useArete';

/**
 * THE HOUSEKEEPING STATION, Arete's second line on the R&D place: the same station, drawn with the Housekeeping line's own
 * picture and in its words. It holds its own read, made when its face is first turned to, so the place's one read of Arete
 * (RndPlace's) stays one.
 *
 * Loaded lazily through the arete barrel.
 */
export function HousekeepingStation() {
  // The line's one read: GET /api/housekeeping, then the housekeeping_state frame.
  const live = useArete('housekeeping');
  return <AreteStation live={live} line="housekeeping" />;
}
