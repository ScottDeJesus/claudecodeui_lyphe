import { RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/shared/ui';

type RefusedLineProps = {
  /** What did not happen, in the person's words: "This key was not created." */
  lead: string;
  /** The server's own sentence for it, or `null` when it sent none. */
  sentence: string | null;
};

/**
 * THE LINE A REFUSED PRESS LEAVES, where the press was made: what did not happen, then the server's own sentence for it. With no
 * sentence (no answer at all, or a refusal with no words) it says the next step instead. Amber with its mark, the house's tone for
 * "this did not take", and `role="alert"` so it is spoken when it arrives.
 *
 * Used by `ApiKeysSection` and `GithubCredentialsSection`, in the new-item form over its buttons and under the row a press was made on.
 */
export function RefusedLine({ lead, sentence }: RefusedLineProps) {
  const { t } = useTranslation('settings');
  return (
    <p role="alert" data-tone="warn" data-credential-refused="" className="text-xs font-medium break-words text-tone-ink">
      <span aria-hidden="true">▲ </span>
      {lead}
      {' '}
      {sentence ?? t('apiKeys.refused.tryAgain', { defaultValue: 'Try again.' })}
    </p>
  );
}

type UnreadableListProps = {
  /** What it means for the person: the list could not be loaded, which is not the same as holding nothing. */
  lead: string;
  /** The server's own sentence for the failed read, or `null` when it sent none. */
  sentence: string | null;
  /** True while the retry is on the wire. */
  retrying: boolean;
  onRetry: () => void;
};

/**
 * A LIST THAT COULD NOT BE READ, drawn where its rows would be. Unknown is a state of its own: the empty state would tell the person
 * their keys are gone, or invite a duplicate. It says what it means first, the server's own sentence under it, and holds the one act
 * that can be honoured, ask again, beside the words: a square 44 px press under a finger, as the Agents rows' retry is.
 *
 * Used by `ApiKeysSection` and `GithubCredentialsSection`.
 */
export function UnreadableList({ lead, sentence, retrying, onRetry }: UnreadableListProps) {
  const { t } = useTranslation('settings');
  const retry = t('buttons.retry', { ns: 'common', defaultValue: 'Try again' });
  return (
    <div data-credential-list-unreadable="" aria-busy={retrying} className="flex items-start justify-between gap-3">
      <div role="alert" data-tone="warn" className="min-w-0 flex-1 text-sm text-tone-ink">
        <p className="font-medium">
          <span aria-hidden="true">▲ </span>
          {lead}
        </p>
        {sentence !== null && <p className="mt-1 text-xs break-words">{sentence}</p>}
      </div>
      <Button
        variant="outline"
        size="sm"
        onClick={onRetry}
        aria-label={retry}
        title={retry}
        className="shrink-0 finger:h-11 finger:w-11 finger:px-0"
      >
        <RefreshCw aria-hidden="true" className={retrying ? 'motion-safe:animate-spin' : undefined} />
        <span className="finger:hidden">{retry}</span>
      </Button>
    </div>
  );
}
