import type { AreteRead } from '@/modules/arete/areteModel';

/**
 * The count Arete's face wears on the R&D place's foot: her open suggestions (features and epics) and how many are high; undefined
 * while her picture is not read. Drawn from the place's one read (useArete, held by RndPlace), so the foot and the station never disagree.
 */
export function suggestedOf(read: AreteRead): { open: number; high: number } | undefined {
  if (read.status !== 'ready') return undefined;
  const all = [...read.picture.suggestions.features, ...read.picture.suggestions.epics];
  return { open: all.length, high: all.filter((each) => each.priority === 'high').length };
}
