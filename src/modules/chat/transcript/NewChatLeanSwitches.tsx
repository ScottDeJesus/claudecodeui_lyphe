import { useTranslation } from 'react-i18next';

import { SettingRow, Switch } from '@/shared/ui';

/**
 * What the new-chat switches draw: the remembered default, and whether the picked model takes Lean.
 *
 * UNTIL THE READING ANSWERS, AND WHEN IT CANNOT BE READ, the switches draw from the default alone, enabled
 * (`available` true): they are disabled, and the model line drawn, only on an answer that the model does not
 * take Lean, never for want of one.
 */
export type NewChatLeanDefaults = {
  /** The remembered default: a new chat starts Lean. */
  lean: boolean;
  /** The remembered default of the second word. Drawn only while `lean` is on. */
  dropThinking: boolean;
  /** False only once a reading has answered that the picked model does not take Lean (Opus and Fable); true before any answer and when the reading fails. */
  available: boolean;
};

type Props = NewChatLeanDefaults & {
  onLean: (next: boolean) => void;
  onDropThinking: (next: boolean) => void;
};

/**
 * Rendered by chat's ProviderSelectionEmptyState on the new-chat screen, under the model, for Claude: what a
 * new chat starts with. The two switches hold the remembered default, so they stand where they were left the
 * last time, whatever the model.
 *
 * Quiet on purpose: no card, no rule. The screen's one answer is the model and the line under it; these are
 * the two things about a chat that are set once and forgotten.
 *
 * Drop thinking is drawn only while Lean is on: off, it has nothing to drop from. On a model that does not
 * take Lean every switch drawn is disabled where it stands (a default is not this model's to change) and the
 * model line under them says why.
 */
export default function NewChatLeanSwitches({ lean, dropThinking, available, onLean, onDropThinking }: Props) {
  const { t } = useTranslation('chat');

  const leanName = t('input.leanContext', { defaultValue: 'Lean context' });
  const dropName = t('input.leanDropThinking', { defaultValue: 'Drop thinking' });

  return (
    <div data-new-chat-lean="" className="mx-auto mt-2 max-w-xs">
      <SettingRow
        className="px-3 py-2"
        label={leanName}
        description={t('input.leanTooltip', {
          defaultValue: "Finished turns are kept short in what the model is sent; the originals stay in this chat's store.",
        })}
      >
        <Switch checked={lean} onChange={onLean} label={leanName} disabled={!available} />
      </SettingRow>

      {lean && (
        <SettingRow
          className="px-3 py-2"
          label={dropName}
          description={t('input.leanDropThinkingTooltip', {
            defaultValue: 'Removes thinking blocks from finished turns in what the model is sent.',
          })}
        >
          <Switch checked={dropThinking} onChange={onDropThinking} label={dropName} disabled={!available} />
        </SettingRow>
      )}

      {!available && (
        <p data-new-chat-lean-why="" className="px-3 py-1 text-xs text-muted-foreground">
          {t('input.leanModelLine', { defaultValue: 'Lean context works on Opus and Fable chats only.' })}
        </p>
      )}
    </div>
  );
}
