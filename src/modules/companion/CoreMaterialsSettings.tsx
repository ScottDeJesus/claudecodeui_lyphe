import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { CompanionAvatar } from '@/modules/companion/CompanionAvatar';
import { COMPANION_MATERIALS, CORE_MODELS } from '@/shared/constants';
import { useCoreMaterials } from '@/shared/hooks/useCoreMaterials';
import type { CompanionMaterial, CompanionPresence, CoreModel } from '@/shared/types';
import { SegmentedControl, SettingsCard } from '@/shared/ui';

/** The preview's presence: idle, so the core breathes and the loop drifts, and nothing is read or said. */
const IDLE_PRESENCE: CompanionPresence = { state: 'idle', session: null, files: null, walk: null };
/** The preview's square: large enough for the raymarched core with its loop. */
const PREVIEW_SIZE_PX = 136;
/** Each family's name, where the locale has none. */
const FAMILY_WORDS: Record<CoreModel, string> = { fable: 'Fable', opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku', other: 'Other models' };
/** Each material's name and its line, where the locale has none. */
const MATERIAL_WORDS: Record<CompanionMaterial, { label: string; detail: string }> = {
  mercury: { label: 'Mercury', detail: 'Polished chrome.' },
  tube: { label: 'Tube', detail: 'Amber vacuum-tube glass with a glowing filament.' },
  wire: { label: 'Wire', detail: 'A cyan wireframe.' },
  plasma: { label: 'Plasma', detail: 'A violet charge held in dark glass.' },
  homemade: { label: 'Homemade', detail: 'Kraft paper and masking tape round a lamp, made at the kitchen table.' },
  pixel: { label: 'Pixel', detail: 'An 8-bit sprite, drawn a pixel at a time.' },
  // Worn by a model served from this box, never offered: it is not in COMPANION_MATERIALS.
  solder: { label: 'Solder', detail: 'A green circuit board.' },
};

/**
 * THE CORES CARD: which of the six materials each model's cores wear (the operator, 2026-12-16: they are all cores, and any model can
 * be any of them). A row for each family (Fable, Opus, Sonnet, Haiku, every other model), each a switch of the six; beside them one live
 * core, the family last changed in what it now wears, its name under it and its material's line under the rows. Two families may
 * wear the same one. The choice is the `coreMaterials` preference (the shared `useCoreMaterials`), so every device follows it and every
 * core changes at once, the companion's included: it wears the core of the model it runs on.
 *
 * Used by the settings module's `AppearanceSettingsTab`, through this module's barrel.
 */
export function CoreMaterialsSettings() {
  const { t } = useTranslation('settings');
  const { materials, setMaterial } = useCoreMaterials();
  // The family the live core shows: the one last changed, Fable until then. Local: it only says where the reader's eye is.
  const [shown, setShown] = useState<CoreModel>('fable');
  const familyName = (family: CoreModel) => t(`appearance.cores.family.${family}`, { defaultValue: FAMILY_WORDS[family] });
  const options = COMPANION_MATERIALS.map((material) => ({
    value: material,
    label: t(`appearance.cores.material.${material}`, { defaultValue: MATERIAL_WORDS[material].label }),
  }));
  const shownMaterial = materials[shown];

  return (
    <div data-core-materials="">
      <SettingsCard className="[container-type:inline-size]">
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 p-4 [@container(min-width:34rem)]:grid-cols-[8.5rem_minmax(0,1fr)]">
        <figure className="m-0 grid justify-items-center gap-2" data-core-preview={shown} data-core-material={shownMaterial}>
          <div className="size-[8.5rem] rounded-full bg-background">
            <CompanionAvatar presence={IDLE_PRESENCE} voice={null} sentences={null} look={null} material={shownMaterial} name={familyName(shown)} size={PREVIEW_SIZE_PX} />
          </div>
          <figcaption className="font-mono text-[10px] tracking-[0.24em] text-muted-foreground uppercase">{familyName(shown)}</figcaption>
        </figure>
        <div className="min-w-0 space-y-3">
          {CORE_MODELS.map((family) => (
            <div
              key={family}
              className="grid grid-cols-[minmax(0,1fr)] items-center gap-1.5 [@container(min-width:34rem)]:grid-cols-[6.5rem_minmax(0,1fr)]"
              data-core-family={family}
              data-core-material={materials[family]}
            >
              <span className="text-sm text-foreground">{familyName(family)}</span>
              <SegmentedControl
                label={familyName(family)}
                options={options}
                value={materials[family]}
                onChange={(material) => {
                  setShown(family);
                  setMaterial(family, material);
                }}
              />
            </div>
          ))}
          <p role="status" className="text-xs leading-relaxed text-pretty text-muted-foreground">
            {t(`appearance.cores.material.${shownMaterial}Detail`, { defaultValue: MATERIAL_WORDS[shownMaterial].detail })}
          </p>
        </div>
      </div>
      </SettingsCard>
    </div>
  );
}
