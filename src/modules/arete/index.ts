import { lazy } from 'react';

/**
 * Arete's station, loaded the first time the R&D place turns to her face and never before. Its consumer is the rnd module's
 * RndPlace, which draws it above the place's foot.
 */
// Her one read and the count her face wears on the place's foot, held by RndPlace before her station's chunk is loaded and handed
// to the station, so the place reads GET /api/arete once.
export { useArete } from '@/modules/arete/hooks/useArete';
export type { AreteLiveRead } from '@/modules/arete/hooks/useArete';
export { suggestedOf } from '@/modules/arete/areteSuggested';

export const AreteStation = lazy(() => import('@/modules/arete/AreteStation').then((m) => ({ default: m.AreteStation })));

/**
 * Her Housekeeping line's station, loaded the first time its face is turned to. It makes its own read then, so the place's one
 * read of Arete stays one.
 */
export const HousekeepingStation = lazy(() => import('@/modules/arete/HousekeepingStation').then((m) => ({ default: m.HousekeepingStation })));
