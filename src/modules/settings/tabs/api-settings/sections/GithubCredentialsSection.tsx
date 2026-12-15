import { Check, Eye, EyeOff, Github, Plus, ToggleLeft, ToggleRight, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { CredentialAct, CredentialListUnreadable, CredentialProblem } from '@/modules/settings/hooks/useCredentialsSettings';
import { RefusedLine, UnreadableList } from '@/modules/settings/tabs/api-settings/sections/CredentialNotices';
import { Button, Input } from '@/shared/ui';
import type { GithubCredentialItem } from '@/shared/types';

type GithubCredentialsSectionProps = {
  githubCredentials: GithubCredentialItem[];
  /** Set when the token list could not be read: the section says so where its rows would be, never the empty state. */
  unreadable: CredentialListUnreadable | null;
  /** True while a retry of the list is on the wire. */
  retrying: boolean;
  /** The last add, toggle or delete that did not land: drawn in the form, or under the row it was pressed on. */
  problem: CredentialProblem | null;
  showNewGithubForm: boolean;
  showNewTokenPlainText: boolean;
  newGithubName: string;
  newGithubToken: string;
  newGithubDescription: string;
  onShowNewGithubFormChange: (value: boolean) => void;
  onNewGithubNameChange: (value: string) => void;
  onNewGithubTokenChange: (value: string) => void;
  onNewGithubDescriptionChange: (value: string) => void;
  onToggleNewTokenVisibility: () => void;
  onCreateGithubCredential: () => void;
  onCancelCreateGithubCredential: () => void;
  onToggleGithubCredential: (credentialId: string, isActive: boolean) => void;
  onDeleteGithubCredential: (credentialId: string) => void;
  onRetryLoad: () => void;
};

/**
 * Rendered by CredentialsSettingsTab to list, create and delete stored GitHub credentials.
 *
 * A LIST THAT COULD NOT BE READ IS SAID, NEVER DRAWN EMPTY: `unreadable` puts the server's sentence and the retry where the rows would
 * be. A REFUSED PRESS IS SAID WHERE IT WAS MADE: an add's in the form over its buttons, a toggle's or a delete's under its own row,
 * each in the words of the state the token is left in.
 */
export default function GithubCredentialsSection({
  githubCredentials,
  unreadable,
  retrying,
  problem,
  showNewGithubForm,
  showNewTokenPlainText,
  newGithubName,
  newGithubToken,
  newGithubDescription,
  onShowNewGithubFormChange,
  onNewGithubNameChange,
  onNewGithubTokenChange,
  onNewGithubDescriptionChange,
  onToggleNewTokenVisibility,
  onCreateGithubCredential,
  onCancelCreateGithubCredential,
  onToggleGithubCredential,
  onDeleteGithubCredential,
  onRetryLoad,
}: GithubCredentialsSectionProps) {
  const { t } = useTranslation('settings');
  const deleteLabel = t('buttons.delete', { ns: 'common', defaultValue: 'Delete' });
  // What did not happen, as the state the token is left in.
  const leads: Record<CredentialAct, string> = {
    create: t('apiKeys.github.refused.create', { defaultValue: 'This token was not added.' }),
    turnOn: t('apiKeys.github.refused.turnOn', { defaultValue: 'This token is still inactive.' }),
    turnOff: t('apiKeys.github.refused.turnOff', { defaultValue: 'This token is still active.' }),
    delete: t('apiKeys.github.refused.delete', { defaultValue: 'This token was not deleted.' }),
  };

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Github className="h-5 w-5" />
          <h3 className="text-lg font-semibold">{t('apiKeys.github.title')}</h3>
        </div>
        <Button
          size="sm"
          onClick={() => onShowNewGithubFormChange(!showNewGithubForm)}
          aria-label={t('apiKeys.github.addButton')}
          title={t('apiKeys.github.addButton')}
          className="finger:h-11 finger:w-11 finger:px-0"
        >
          <Plus className="mr-1 h-4 w-4 finger:mr-0" />
          <span className="finger:hidden">{t('apiKeys.github.addButton')}</span>
        </Button>
      </div>

      <p className="mb-4 text-sm text-muted-foreground">{t('apiKeys.github.descriptionAlt')}</p>

      {showNewGithubForm && (
        <div className="mb-4 space-y-3 border-y border-border p-4">
          <Input
            placeholder={t('apiKeys.github.form.namePlaceholder')}
            value={newGithubName}
            onChange={(event) => onNewGithubNameChange(event.target.value)}
            className="finger:h-11"
          />

          <div className="relative">
            <Input
              type={showNewTokenPlainText ? 'text' : 'password'}
              placeholder={t('apiKeys.github.form.tokenPlaceholder')}
              value={newGithubToken}
              onChange={(event) => onNewGithubTokenChange(event.target.value)}
              className="pr-10 finger:h-11 finger:pr-12"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onToggleNewTokenVisibility}
              aria-label={showNewTokenPlainText ? 'Hide token' : 'Show token'}
              className="absolute top-1/2 right-0.5 size-8 -translate-y-1/2 finger:right-0 finger:size-11"
            >
              {showNewTokenPlainText ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            </Button>
          </div>

          <Input
            placeholder={t('apiKeys.github.form.descriptionPlaceholder')}
            value={newGithubDescription}
            onChange={(event) => onNewGithubDescriptionChange(event.target.value)}
            className="finger:h-11"
          />

          {problem !== null && problem.rowId === null && (
            <RefusedLine lead={leads[problem.act]} sentence={problem.sentence} />
          )}

          <div className="flex gap-2">
            <Button
              onClick={onCreateGithubCredential}
              aria-label={t('apiKeys.github.form.addButton')}
              title={t('apiKeys.github.form.addButton')}
              className="finger:h-11 finger:w-11 finger:px-0"
            >
              <Check aria-hidden="true" />
              <span className="finger:hidden">{t('apiKeys.github.form.addButton')}</span>
            </Button>
            <Button
              variant="outline"
              onClick={onCancelCreateGithubCredential}
              aria-label={t('apiKeys.github.form.cancelButton')}
              title={t('apiKeys.github.form.cancelButton')}
              className="finger:h-11 finger:w-11 finger:px-0"
            >
              <X aria-hidden="true" />
              <span className="finger:hidden">{t('apiKeys.github.form.cancelButton')}</span>
            </Button>
          </div>

          <a
            href="https://github.com/settings/tokens"
            target="_blank"
            rel="noopener noreferrer"
            className="block text-xs text-primary hover:underline finger:flex finger:min-h-11 finger:items-center"
          >
            {t('apiKeys.github.form.howToCreate')}
          </a>
        </div>
      )}

      <div className="space-y-2">
        {unreadable !== null ? (
          <UnreadableList
            lead={t('apiKeys.github.unreadable', { defaultValue: 'Your GitHub tokens could not be loaded. That does not mean you have none.' })}
            sentence={unreadable.sentence}
            retrying={retrying}
            onRetry={onRetryLoad}
          />
        ) : githubCredentials.length === 0 ? (
          <p className="text-sm text-muted-foreground italic">{t('apiKeys.github.empty')}</p>
        ) : (
          githubCredentials.map((credential) => (
            <div key={credential.id} className="border-b border-border py-3 last:border-b-0">
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <div className="font-medium">{credential.credential_name}</div>
                  {credential.description && (
                    <div className="text-xs text-muted-foreground">{credential.description}</div>
                  )}
                  <div className="mt-1 text-xs text-muted-foreground">
                    {t('apiKeys.github.added')} {new Date(credential.created_at).toLocaleDateString()}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant={credential.is_active ? 'outline' : 'secondary'}
                    onClick={() => onToggleGithubCredential(credential.id, credential.is_active)}
                    aria-label={credential.is_active ? t('apiKeys.status.active') : t('apiKeys.status.inactive')}
                    title={credential.is_active ? t('apiKeys.status.active') : t('apiKeys.status.inactive')}
                    className="finger:h-11 finger:w-11 finger:px-0"
                  >
                    {credential.is_active ? <ToggleRight aria-hidden="true" /> : <ToggleLeft aria-hidden="true" />}
                    <span className="finger:hidden">{credential.is_active ? t('apiKeys.status.active') : t('apiKeys.status.inactive')}</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onDeleteGithubCredential(credential.id)}
                    aria-label={deleteLabel}
                    title={deleteLabel}
                    className="finger:h-11 finger:w-11 finger:px-0"
                  >
                    <Trash2 aria-hidden="true" className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              {problem !== null && problem.rowId === credential.id && (
                <div className="mt-2">
                  <RefusedLine lead={leads[problem.act]} sentence={problem.sentence} />
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
