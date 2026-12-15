import { Check, ExternalLink, Key, Plus, ToggleLeft, ToggleRight, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { CredentialAct, CredentialListUnreadable, CredentialProblem } from '@/modules/settings/hooks/useCredentialsSettings';
import { RefusedLine, UnreadableList } from '@/modules/settings/tabs/api-settings/sections/CredentialNotices';
import { Button, Input } from '@/shared/ui';
import type { ApiKeyItem } from '@/shared/types';

type ApiKeysSectionProps = {
  apiKeys: ApiKeyItem[];
  /** Set when the key list could not be read: the section says so where its rows would be, never the empty state. */
  unreadable: CredentialListUnreadable | null;
  /** True while a retry of the list is on the wire. */
  retrying: boolean;
  /** The last create, toggle or delete that did not land: drawn in the form, or under the row it was pressed on. */
  problem: CredentialProblem | null;
  showNewKeyForm: boolean;
  newKeyName: string;
  onShowNewKeyFormChange: (value: boolean) => void;
  onNewKeyNameChange: (value: string) => void;
  onCreateApiKey: () => void;
  onCancelCreateApiKey: () => void;
  onToggleApiKey: (keyId: string, isActive: boolean) => void;
  onDeleteApiKey: (keyId: string) => void;
  onRetryLoad: () => void;
};

/**
 * Rendered by CredentialsSettingsTab to list, create and revoke CloudCLI API keys.
 *
 * A LIST THAT COULD NOT BE READ IS SAID, NEVER DRAWN EMPTY: `unreadable` puts the server's sentence and the retry where the rows would
 * be. A REFUSED PRESS IS SAID WHERE IT WAS MADE: a create's in the form over its buttons, a toggle's or a delete's under its own row,
 * each in the words of the state the key is left in.
 */
export default function ApiKeysSection({
  apiKeys,
  unreadable,
  retrying,
  problem,
  showNewKeyForm,
  newKeyName,
  onShowNewKeyFormChange,
  onNewKeyNameChange,
  onCreateApiKey,
  onCancelCreateApiKey,
  onToggleApiKey,
  onDeleteApiKey,
  onRetryLoad,
}: ApiKeysSectionProps) {
  const { t } = useTranslation('settings');
  const deleteLabel = t('buttons.delete', { ns: 'common', defaultValue: 'Delete' });
  // What did not happen, as the state the key is left in.
  const leads: Record<CredentialAct, string> = {
    create: t('apiKeys.refused.create', { defaultValue: 'This key was not created.' }),
    turnOn: t('apiKeys.refused.turnOn', { defaultValue: 'This key is still inactive.' }),
    turnOff: t('apiKeys.refused.turnOff', { defaultValue: 'This key is still active.' }),
    delete: t('apiKeys.refused.delete', { defaultValue: 'This key was not deleted.' }),
  };

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Key className="h-5 w-5" />
          <h3 className="text-lg font-semibold">{t('apiKeys.title')}</h3>
        </div>
        <Button
          size="sm"
          onClick={() => onShowNewKeyFormChange(!showNewKeyForm)}
          aria-label={t('apiKeys.newButton')}
          title={t('apiKeys.newButton')}
          className="finger:h-11 finger:w-11 finger:px-0"
        >
          <Plus className="mr-1 h-4 w-4 finger:mr-0" />
          <span className="finger:hidden">{t('apiKeys.newButton')}</span>
        </Button>
      </div>

      <div className="mb-4">
        <p className="mb-2 text-sm text-muted-foreground">{t('apiKeys.description')}</p>
        <a
          href="/api-docs.html"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-sm text-primary hover:underline finger:min-h-11"
        >
          {t('apiKeys.apiDocsLink')}
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>

      {showNewKeyForm && (
        <div className="mb-4 border-y border-border p-4">
          <Input
            placeholder={t('apiKeys.form.placeholder')}
            value={newKeyName}
            onChange={(event) => onNewKeyNameChange(event.target.value)}
            className="mb-2 finger:h-11"
          />
          {problem !== null && problem.rowId === null && (
            <div className="mb-2">
              <RefusedLine lead={leads[problem.act]} sentence={problem.sentence} />
            </div>
          )}
          <div className="flex gap-2">
            <Button
              onClick={onCreateApiKey}
              aria-label={t('apiKeys.form.createButton')}
              title={t('apiKeys.form.createButton')}
              className="finger:h-11 finger:w-11 finger:px-0"
            >
              <Check aria-hidden="true" />
              <span className="finger:hidden">{t('apiKeys.form.createButton')}</span>
            </Button>
            <Button
              variant="outline"
              onClick={onCancelCreateApiKey}
              aria-label={t('apiKeys.form.cancelButton')}
              title={t('apiKeys.form.cancelButton')}
              className="finger:h-11 finger:w-11 finger:px-0"
            >
              <X aria-hidden="true" />
              <span className="finger:hidden">{t('apiKeys.form.cancelButton')}</span>
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-2">
        {unreadable !== null ? (
          <UnreadableList
            lead={t('apiKeys.unreadable', { defaultValue: 'Your API keys could not be loaded. That does not mean you have none.' })}
            sentence={unreadable.sentence}
            retrying={retrying}
            onRetry={onRetryLoad}
          />
        ) : apiKeys.length === 0 ? (
          <p className="text-sm text-muted-foreground italic">{t('apiKeys.empty')}</p>
        ) : (
          apiKeys.map((key) => (
            <div key={key.id} className="border-b border-border py-3 last:border-b-0">
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <div className="font-medium">{key.key_name}</div>
                  <code className="text-xs text-muted-foreground">{key.api_key}</code>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {t('apiKeys.list.created')} {new Date(key.created_at).toLocaleDateString()}
                    {key.last_used
                      ? ` - ${t('apiKeys.list.lastUsed')} ${new Date(key.last_used).toLocaleDateString()}`
                      : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant={key.is_active ? 'outline' : 'secondary'}
                    onClick={() => onToggleApiKey(key.id, key.is_active)}
                    aria-label={key.is_active ? t('apiKeys.status.active') : t('apiKeys.status.inactive')}
                    title={key.is_active ? t('apiKeys.status.active') : t('apiKeys.status.inactive')}
                    className="finger:h-11 finger:w-11 finger:px-0"
                  >
                    {key.is_active ? <ToggleRight aria-hidden="true" /> : <ToggleLeft aria-hidden="true" />}
                    <span className="finger:hidden">{key.is_active ? t('apiKeys.status.active') : t('apiKeys.status.inactive')}</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onDeleteApiKey(key.id)}
                    aria-label={deleteLabel}
                    title={deleteLabel}
                    className="finger:h-11 finger:w-11 finger:px-0"
                  >
                    <Trash2 aria-hidden="true" className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              {problem !== null && problem.rowId === key.id && (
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
