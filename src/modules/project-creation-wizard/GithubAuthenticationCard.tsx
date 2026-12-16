import { useId } from 'react';
import { Key, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button, Input, SegmentedControl } from '@/shared/ui';
import type { GithubTokenCredential, TokenMode } from '@/shared/types';

type GithubAuthenticationCardProps = {
  tokenMode: TokenMode;
  selectedGithubToken: string;
  newGithubToken: string;
  availableTokens: GithubTokenCredential[];
  loadingTokens: boolean;
  tokenLoadFailed: boolean;
  onTokenModeChange: (tokenMode: TokenMode) => void;
  onSelectedGithubTokenChange: (tokenId: string) => void;
  onNewGithubTokenChange: (tokenValue: string) => void;
  onRetryTokenLoad: () => void;
};

/**
 * Rendered by StepConfiguration to choose the GitHub token used when cloning a repository. The card has no fill of its
 * own: the mode switch is the kit's SegmentedControl, whose tray is `--surface2`, and it stands on the dialog's ground
 * so the tray is seen.
 */
export default function GithubAuthenticationCard({
  tokenMode,
  selectedGithubToken,
  newGithubToken,
  availableTokens,
  loadingTokens,
  tokenLoadFailed,
  onTokenModeChange,
  onSelectedGithubTokenChange,
  onNewGithubTokenChange,
  onRetryTokenLoad,
}: GithubAuthenticationCardProps) {
  const { t } = useTranslation();
  const storedTokenInputId = useId();
  const newTokenInputId = useId();
  const publicTokenInputId = useId();

  const modeOptions: { value: TokenMode; label: string }[] = [
    { value: 'stored', label: t('projectWizard.step2.storedToken') },
    { value: 'new', label: t('projectWizard.step2.newToken') },
    { value: 'none', label: t('projectWizard.step2.nonePublic') },
  ];

  // None (Public) also drops the token picked or typed, so a public clone sends none.
  const chooseTokenMode = (mode: TokenMode) => {
    onTokenModeChange(mode);
    if (mode === 'none') {
      onSelectedGithubTokenChange('');
      onNewGithubTokenChange('');
    }
  };

  return (
    <div className="rounded-lg border border-border p-4">
      <div className="mb-4 flex items-start gap-3">
        <Key className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
        <div className="flex-1">
          <h5 className="mb-1 font-medium text-foreground">
            {t('projectWizard.step2.githubAuth')}
          </h5>
          <p className="text-sm text-muted-foreground">
            {t('projectWizard.step2.githubAuthHelp')}
          </p>
        </div>
      </div>

      {loadingTokens && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          {t('projectWizard.step2.loadingTokens')}
        </div>
      )}

      {!loadingTokens && tokenLoadFailed && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg bg-[var(--danger-soft)] px-3 py-2"
        >
          <p className="min-w-0 flex-1 text-sm text-[var(--danger-ink)]">
            {t('projectWizard.step2.tokensUnreadable')}
          </p>
          <Button variant="outline" size="sm" className="min-h-11 shrink-0" onClick={onRetryTokenLoad}>
            {t('projectWizard.step2.tokensRetry')}
          </Button>
        </div>
      )}

      {!loadingTokens && availableTokens.length > 0 && (
        <>
          <div className="mb-4">
            <SegmentedControl
              label={t('projectWizard.step2.githubAuth')}
              options={modeOptions}
              value={tokenMode}
              onChange={chooseTokenMode}
            />
          </div>

          {tokenMode === 'stored' ? (
            <div>
              <label htmlFor={storedTokenInputId} className="mb-2 block text-sm font-medium text-foreground">
                {t('projectWizard.step2.selectToken')}
              </label>
              <select
                id={storedTokenInputId}
                value={selectedGithubToken}
                onChange={(event) => onSelectedGithubTokenChange(event.target.value)}
                className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm finger:min-h-11"
              >
                <option value="">{t('projectWizard.step2.selectTokenPlaceholder')}</option>
                {availableTokens.map((token) => (
                  <option key={token.id} value={String(token.id)}>
                    {token.credential_name}
                  </option>
                ))}
              </select>
            </div>
          ) : tokenMode === 'new' ? (
            <div>
              <label htmlFor={newTokenInputId} className="mb-2 block text-sm font-medium text-foreground">
                {t('projectWizard.step2.newToken')}
              </label>
              <Input
                id={newTokenInputId}
                type="password"
                value={newGithubToken}
                onChange={(event) => onNewGithubTokenChange(event.target.value)}
                placeholder="ghp_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                className="w-full finger:min-h-11"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                {t('projectWizard.step2.tokenHelp')}
              </p>
            </div>
          ) : null}
        </>
      )}

      {!loadingTokens && availableTokens.length === 0 && (
        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-[var(--info-soft)] p-3">
            <p className="text-sm text-[var(--info-ink)]">
              {t('projectWizard.step2.publicRepoInfo')}
            </p>
          </div>

          <div>
            <label htmlFor={publicTokenInputId} className="mb-2 block text-sm font-medium text-foreground">
              {t('projectWizard.step2.optionalTokenPublic')}
            </label>
            <Input
              id={publicTokenInputId}
              type="password"
              value={newGithubToken}
              onChange={(event) => {
                const tokenValue = event.target.value;
                onNewGithubTokenChange(tokenValue);
                onTokenModeChange(tokenValue.trim() ? 'new' : 'none');
              }}
              placeholder={t('projectWizard.step2.tokenPublicPlaceholder')}
              className="w-full finger:min-h-11"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              {t(tokenLoadFailed ? 'projectWizard.step2.tokenHelp' : 'projectWizard.step2.noTokensHelp')}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
