import { useTranslation } from 'react-i18next';

import type { NotSaved } from '@/modules/settings/hooks/notSaved';

/**
 * The words a Settings row says for a write that did not land: "Not saved:" and the server's own sentence, or with no sentence the
 * next step. The grammar of the Sort confidence field's own "Not saved: use 0.50 to 0.99.", so every refusal on the card reads alike.
 * The sentence is joined outside the translation, so the server's words are drawn exactly as it wrote them.
 *
 * Used by `NotSavedLine`, and by the rows whose control is a `Field`, which carries the words in its own error slot.
 */
export function useNotSavedWords(): (problem: NotSaved) => string {
  const { t } = useTranslation('settings');
  return (problem) => (problem.sentence === null
    ? t('agents.notSaved.bare', { defaultValue: 'Not saved. Try again.' })
    : `${t('agents.notSaved.lead', { defaultValue: 'Not saved:' })} ${problem.sentence}`);
}
