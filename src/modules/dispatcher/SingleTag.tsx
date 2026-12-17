import { useTranslation } from 'react-i18next';

import type { DispatcherPick } from '@/shared/types';
import { Badge } from '@/shared/ui';

/** A model's word as a name: the launch table spells it lower case. */
function modelName(model: string): string {
  return model.length === 0 ? model : model.charAt(0).toUpperCase() + model.slice(1);
}

/**
 * THE TAG OF WORK ONE SESSION DOES WHOLE: a neutral badge of two words, `Single session`, and beside it how its model was picked,
 * in words. Neutral because it states a way of working and not a state: it never changes while the work runs, so it takes no tone.
 *
 * THE PICK HAS FOUR FORMS, and the tag says the one that is so:
 * - picked automatically, a large design: `Fable · 41 files, 38 or more`;
 * - picked automatically, a small one: `Opus · 12 files, under 38`;
 * - the Single session row's own model: `Opus · set in Agent Chains`, which is also where to change it;
 * - before the session has launched there is no pick yet, and the tag says what is known: `3 files`.
 * A number is never alone: the file count stands beside the threshold it was measured against.
 *
 * `data-single-tag` is the browser harness's handle, and `data-single-pick` says which form is drawn (`auto`, `row` or `none`).
 *
 * Used by `PlanFace`, over the gates of a plan one session builds, and through this module's barrel by the kanban module's card
 * drawer, over the checklist of a card one session walks.
 */
export function SingleTag({ files, pick }: { files: number; pick: DispatcherPick | null }) {
  const { t } = useTranslation();
  // Each form is one whole sentence of its locale, plural on the sentence: none is assembled from another key's word.
  const words = pick === null
    ? t('dispatcher.single.files', { count: files })
    : pick.by === 'row'
      ? t('dispatcher.single.row', { model: modelName(pick.model) })
      : t(pick.files >= pick.at ? 'dispatcher.single.auto.atOrMore' : 'dispatcher.single.auto.under', { model: modelName(pick.model), count: pick.files, at: pick.at });

  return (
    <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1" data-single-tag data-single-pick={pick === null ? 'none' : pick.by}>
      <Badge as="span" tone="neutral" className="flex-none">{t('dispatcher.single.tag')}</Badge>
      <span className="min-w-0 text-xs break-words text-muted-foreground">{words}</span>
    </p>
  );
}
