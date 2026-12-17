import { useCallback, useMemo, useSyncExternalStore } from 'react';

import { COMPANION_MATERIALS, CORE_MODELS, DEFAULT_CORE_MATERIALS } from '@/shared/constants';
import { modelMaterialOf } from '@/shared/modelLabels';
import type { CompanionMaterial, CoreMaterials, CoreModel } from '@/shared/types';
import { readUserPreference, subscribeToUserPreferences, writeUserPreference } from '@/shared/userSettings';

/** The stored choice as the store holds it, unread: one object, the same until it is written again. */
const readStored = (): unknown => readUserPreference<unknown>('coreMaterials', null);

/** The whole table from what is stored: each family's own choice where it names one this build knows, else its default. */
function tableOf(stored: unknown): CoreMaterials {
  const kept = stored !== null && typeof stored === 'object' ? (stored as Partial<Record<CoreModel, unknown>>) : {};
  const table = { ...DEFAULT_CORE_MATERIALS };
  for (const family of CORE_MODELS) {
    const chosen = kept[family];
    if (typeof chosen === 'string' && (COMPANION_MATERIALS as readonly string[]).includes(chosen)) table[family] = chosen as CompanionMaterial;
  }
  return table;
}

/**
 * WHICH CORE EACH MODEL WEARS, AS THE READER SET IT (the `coreMaterials` preference, so every device follows it): the whole table,
 * `materialOf` for a model by any name it carries, and `setMaterial` to set one family's. Every core reads it, so they are all one kind
 * of thing: a chat's (chat's `ChatCore`, and its reply marks in `MessageComponent` and `WorkFold`), a helper's (`PinnedSubagents`,
 * `SubagentCore`, the sidebar's dots and the halo's beads through `SessionsBoard` and `SessionsHalo`), an agent's at work
 * (`AtWorkFloor`, `AtWorkList`, `AtWorkBench`), a chat on the station's panel (`ChatStage`) and the companion's (`CompanionFace`, by
 * the model the companion runs on). Set on the companion module's `CoreMaterialsSettings`.
 */
export function useCoreMaterials(): {
  materials: CoreMaterials;
  materialOf: (model: string) => CompanionMaterial;
  setMaterial: (family: CoreModel, material: CompanionMaterial) => void;
} {
  const stored = useSyncExternalStore(subscribeToUserPreferences, readStored);
  const materials = useMemo(() => tableOf(stored), [stored]);
  const materialOf = useCallback((model: string) => modelMaterialOf(model, materials), [materials]);
  // Written whole: the table is small, and a family left out of it would fall back to its default.
  const setMaterial = useCallback((family: CoreModel, material: CompanionMaterial) => {
    writeUserPreference('coreMaterials', { ...materials, [family]: material });
  }, [materials]);
  return { materials, materialOf, setMaterial };
}
