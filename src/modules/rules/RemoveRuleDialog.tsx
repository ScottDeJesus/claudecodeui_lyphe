import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { DocstoreRule, WrittenRule, WrittenRuleSource } from '@/shared/rules-types';
import { ConfirmDialog } from '@/shared/ui';

/** The rule a Remove was pressed on, and where it stands: a shelf's rule, or a DocStore row. */
export type RemoveAsk =
  | { kind: 'written'; source: WrittenRuleSource; rule: WrittenRule }
  | { kind: 'docstore'; rule: DocstoreRule };

/** A removal that did not happen: the rule it was asked of (a written rule's title, a DocStore row's token) and the door's own sentence, null when the door said none. */
export type RemoveFailure = { title: string; sentence: string | null };

type RemoveRuleDialogProps = {
  /** The rule asked about; null while no question is open. */
  ask: RemoveAsk | null;
  onRemove: () => void;
  /** Keep, Escape and a press on the backdrop all land here. */
  onKeep: () => void;
};

/**
 * The one question the Rules place asks before a rule goes, drawn by the kit's ConfirmDialog with two answers: Keep, which
 * backs out, and Remove, the only red on the screen.
 *
 * THE MESSAGE SAYS WHAT IS AT STAKE, in two sentences and one standing line. A written rule is named by its title, its file and
 * its line count, with the fact that sessions already open keep it until they end. A DocStore rule is named by its token and its
 * title, with the fact that the row's text stays in its history. Both end with the same line about hooks, one locale string
 * (rules.remove.hooks): no hook is named here.
 *
 * The rule last asked about stays drawn while the dialog closes, so the message never empties under the reader.
 */
export function RemoveRuleDialog({ ask, onRemove, onKeep }: RemoveRuleDialogProps) {
  const { t } = useTranslation();
  const [shown, setShown] = useState<RemoveAsk | null>(ask);
  if (ask !== null && ask !== shown) setShown(ask);

  return (
    <ConfirmDialog
      open={ask !== null}
      title={t('rules.remove.title')}
      message={shown !== null && (
        <div className="space-y-2.5 [overflow-wrap:anywhere]">
          {shown.kind === 'written' && (
            <p>
              {t('rules.remove.written', {
                title: shown.rule.title,
                file: shown.source.path,
                lines: t('rules.written.lines', { count: shown.rule.lines }),
              })}
            </p>
          )}
          {shown.kind === 'docstore' && <p>{t('rules.remove.docstore', { token: shown.rule.token, title: shown.rule.title })}</p>}
          <p>{t('rules.remove.hooks')}</p>
        </div>
      )}
      actions={[
        { label: t('rules.remove.keep'), variant: 'outline', onSelect: onKeep },
        { label: t('rules.remove.action'), variant: 'destructive', onSelect: onRemove },
      ]}
      onDismiss={onKeep}
    />
  );
}
