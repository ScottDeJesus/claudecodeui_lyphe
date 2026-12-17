import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { CompanionAvatar } from '@/modules/companion/CompanionAvatar';
import { useCompanion } from '@/modules/companion/context/CompanionContext';
import { useCompanionPresence } from '@/modules/companion/hooks/useCompanionPresence';
import { useFaceSentences } from '@/modules/companion/hooks/useFaceInputs';
import { useCoreMaterials } from '@/shared/hooks/useCoreMaterials';
import type { AstrolabeGauge, CompanionFaceLook } from '@/shared/types';

type CompanionFaceProps = {
  /** The square she fills, in px: the disc's inside for the button, the station's own for her head and portrait. */
  size: number;
  /** Where the anchor she looks at lies from her, or null for none. The button gives it while she looks at something; the station gives none, for on the station she faces him. */
  look?: CompanionFaceLook | null;
  /** The body alone, with no loop of its own (`CompanionAvatar`'s `bare`): for her core wearing its two rings (`CompanionCore`). */
  bare?: boolean;
  /** With `bare`: the measures worn as rings in orbit round the body, the inner first (her conversation's context, the account's week). */
  gauges?: readonly AstrolabeGauge[];
};

/**
 * Her face bound to this page's provider. Consumed by this module's `CompanionCore` (her core with its two rings, which the sessions home
 * and the station draw), looking at no anchor. The floating button that also drew it is gone.
 *
 * It reads what the face needs from the provider and from `useCompanionPresence`, the same presence the status line and the button's
 * label read (MAN-9089): her state, the page player's `analyser`, `level` and `progress` (stable functions, so a frame sixty times a
 * second redraws nothing in React), the sentences she says (`useFaceSentences`), the core of the model the companion runs on (the shared
 * `useCoreMaterials`, as every core's: the companion's core is no different from a chat's on that model)
 * and her name as he set it, the default while the page has not read it. The drawing is `CompanionAvatar`'s: the Astrolabe instrument.
 */
export function CompanionFace({ size, look = null, bare = false, gauges }: CompanionFaceProps) {
  const { t } = useTranslation();
  const { picture, voice, clientId, level, progress, mouth, analyser } = useCompanion();
  const presence = useCompanionPresence();
  const sentences = useFaceSentences({ picture, voice, clientId });
  const { materialOf } = useCoreMaterials();
  // Before the picture is read the model is not known: Fable's core stands until then.
  const material = materialOf(picture?.settings.model ?? 'fable');
  const faceVoice = useMemo(() => ({ level, progress, mouth, analyser }), [level, progress, mouth, analyser]);
  const name = picture?.settings.name ?? t('companion.defaultName', { defaultValue: 'Kaylee' });

  return <CompanionAvatar presence={presence} voice={faceVoice} sentences={sentences} look={look} material={material} size={size} name={name} bare={bare} gauges={gauges} />;
}
