import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { announceAccountsChanged } from '@/modules/accounts';
import { ProviderLoginModal } from '@/modules/provider-auth';
import { HEAD_PRESS } from '@/shared/constants';
import { Button } from '@/shared/ui';
import { WAY_BACK } from '@/shared/ui/overlayEscape';
import SettingsSidebar from '@/modules/settings/SettingsSidebar';
import AgentsSettingsTab from '@/modules/settings/tabs/agents-settings/AgentsSettingsTab';
import AppearanceSettingsTab from '@/modules/settings/tabs/AppearanceSettingsTab';
import CredentialsSettingsTab from '@/modules/settings/tabs/api-settings/CredentialsSettingsTab';
import VoiceSettingsTab from '@/modules/settings/tabs/VoiceSettingsTab';
import GitSettingsTab from '@/modules/settings/tabs/git-settings/GitSettingsTab';
import BrowserUseSettingsTab from '@/modules/settings/tabs/browser-use-settings/BrowserUseSettingsTab';
import NotificationsSettingsTab from '@/modules/settings/tabs/NotificationsSettingsTab';
import TasksSettingsTab from '@/modules/settings/tabs/tasks-settings/TasksSettingsTab';
import { PluginSettingsTab } from '@/modules/plugins';
import { ClaudeUpdatesSettingsTab } from '@/modules/claude-updates';
import AboutTab from '@/modules/settings/tabs/AboutTab';
import { useSettingsController } from '@/modules/settings/hooks/useSettingsController';
import { useWebPush } from '@/modules/settings/hooks/useWebPush';
import type { AgentSettingsProject } from '@/shared/types';

type SettingsProps = {
  isOpen: boolean;
  onClose: () => void;
  projects?: AgentSettingsProject[];
  initialTab?: string;
};

type DesktopNotificationsState = {
  enabled: boolean;
  supported: boolean;
  connectedCount?: number;
  targetCount?: number;
  lastError?: string | null;
};

/** Exported as the settings module's public entry point and rendered by the sidebar module as its settings dialog. */
function Settings({ isOpen, onClose, projects = [], initialTab = 'agents' }: SettingsProps) {
  const { t } = useTranslation('settings');
  const desktopNotificationsBridge = useMemo(() => (
    typeof window === 'undefined'
      ? null
      : ((window as any).cloudcliDesktopNotifications || null)
  ), []);
  const [desktopNotificationsState, setDesktopNotificationsState] = useState<DesktopNotificationsState | null>(null);
  const {
    activeTab,
    setActiveTab,
    saveStatus,
    projectSortOrder,
    setProjectSortOrder,
    claudePermissions,
    setClaudePermissions,
    notificationPreferences,
    setNotificationPreferences,
    cursorPermissions,
    setCursorPermissions,
    codexPermissionMode,
    setCodexPermissionMode,
    providerAuthStatus,
    openLoginForProvider,
    openDesignLogin,
    closeLoginModal,
    showLoginModal,
    loginProvider,
    loginFlow,
  } = useSettingsController({
    isOpen,
    initialTab
  });

  // Re-login signs the box's own login in again. There is nothing to save before the window opens
  // and nothing to file when it closes: the token switch owns the account, and a new live identity
  // lands in the panel as a "Set up" row. Closing the Claude account window tells the panel to read
  // itself again, so that identity shows without waiting for its minute tick. Another provider's
  // login and the design authorization announce nothing — neither changes an account this app reads.
  const closeProviderLogin = useCallback(() => {
    const signedIn = loginFlow === 'account' && loginProvider === 'claude';
    closeLoginModal();
    if (signedIn) announceAccountsChanged();
  }, [closeLoginModal, loginFlow, loginProvider]);

  const {
    permission: pushPermission,
    isSubscribed: isPushSubscribed,
    isLoading: isPushLoading,
    subscribe: pushSubscribe,
    unsubscribe: pushUnsubscribe,
  } = useWebPush();

  const handleEnablePush = async () => {
    // The autosave writes this leaf back, so record it only for a subscription the server accepted.
    if (!(await pushSubscribe())) return;
    // Server sets webPush: true in preferences on subscribe; sync local state
    setNotificationPreferences({
      ...notificationPreferences,
      channels: { ...notificationPreferences.channels, webPush: true },
    });
  };

  const handleDisablePush = async () => {
    if (!(await pushUnsubscribe())) return;
    // Server sets webPush: false in preferences on unsubscribe; sync local state
    setNotificationPreferences({
      ...notificationPreferences,
      channels: { ...notificationPreferences.channels, webPush: false },
    });
  };

  useEffect(() => {
    if (!desktopNotificationsBridge) return undefined;
    let mounted = true;
    desktopNotificationsBridge.getState().then((state: any) => {
      if (mounted) {
        setDesktopNotificationsState(state?.desktopNotifications || null);
      }
    }).catch(() => {});
    const unsubscribe = desktopNotificationsBridge.onStateUpdated?.((state: any) => {
      if (mounted) {
        setDesktopNotificationsState(state?.desktopNotifications || null);
      }
    });
    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, [desktopNotificationsBridge]);

  const handleEnableDesktopNotifications = async () => {
    if (!desktopNotificationsBridge) return;
    const state = await desktopNotificationsBridge.update({ enabled: true });
    setDesktopNotificationsState(state?.desktopNotifications || null);
    setNotificationPreferences({
      ...notificationPreferences,
      channels: { ...notificationPreferences.channels, desktop: true },
    });
  };

  const handleDisableDesktopNotifications = async () => {
    if (!desktopNotificationsBridge) return;
    const state = await desktopNotificationsBridge.update({ enabled: false });
    setDesktopNotificationsState(state?.desktopNotifications || null);
    setNotificationPreferences({
      ...notificationPreferences,
      channels: { ...notificationPreferences.channels, desktop: false },
    });
  };

  if (!isOpen) {
    return null;
  }

  const isAuthenticated = Boolean(loginProvider && providerAuthStatus[loginProvider].authenticated);

  // The scrim and the panel take the Verve dialog's own two classes rather than a second set of
  // colour utilities. Settings is not a `Dialog` — `SidebarModals` supplies the portal, which is
  // what puts this at the end of `document.body` above the whole workspace shell — but "one
  // overlay treatment" is about the paint, and this is where that paint lives.
  // Below `md` the panel is a full-bleed sheet, so it gives the radius back, and in a standalone
  // PWA it takes the safe-area inset as padding (`pwa-notch-safe`, src/index.css): the sheet's
  // own background then reaches the screen edge while its title and close button stay clear of
  // the status bar.
  return (
    <div className="vv-dialog__backdrop modal-backdrop fixed inset-0 z-[9999] flex items-center justify-center md:p-4">
      <div role="dialog" aria-modal="true" aria-label={t('title')} className="pwa-notch-safe vv-dialog__panel flex h-full w-full flex-col overflow-hidden max-md:rounded-none md:h-[90vh] md:max-w-4xl">
        {/* Header */}
        {/* The way out first, as on every page's head: the back arrow at the start, never a cross at the end. */}
        <div className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3.5 md:px-5">
          <Button
            variant="outline"
            size="icon"
            onClick={onClose}
            aria-label={t('close')}
            title={t('close')}
            // Escape presses it (`useEscapeBack`): Close is Settings' way back, and it is the last one in the document while
            // Settings is up. A form of its own opened over it covers this button, and the key then does nothing here.
            {...WAY_BACK}
            className={HEAD_PRESS}
          >
            <ArrowLeft aria-hidden="true" />
          </Button>
          <h2 className="font-serif text-[22px] font-normal leading-none text-foreground">{t('title')}</h2>
          <span className="hidden text-xs text-muted-foreground sm:inline">{t('savedAsYouChange')}</span>
          {saveStatus === 'success' && (
            <span className="animate-in fade-in ml-auto text-xs text-muted-foreground">{t('saveStatus.success')}</span>
          )}
        </div>

        {/* Body: sidebar + content */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col md:flex-row">
          <SettingsSidebar activeTab={activeTab} onChange={setActiveTab} />

          {/* Content */}
          <main className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden">
            <div key={activeTab} className="settings-content-enter min-w-0 space-y-6 overflow-x-hidden p-4 pb-safe-area-inset-bottom md:space-y-8 md:p-6">
              {activeTab === 'appearance' && (
                <AppearanceSettingsTab projects={projects}
                  projectSortOrder={projectSortOrder}
                  onProjectSortOrderChange={setProjectSortOrder}
                />
              )}

              {activeTab === 'git' && <GitSettingsTab />}

              {activeTab === 'agents' && (
                <AgentsSettingsTab
                  providerAuthStatus={providerAuthStatus}
                  onProviderLogin={openLoginForProvider}
                  onProviderDesignLogin={openDesignLogin}
                  claudePermissions={claudePermissions}
                  onClaudePermissionsChange={setClaudePermissions}
                  cursorPermissions={cursorPermissions}
                  onCursorPermissionsChange={setCursorPermissions}
                  codexPermissionMode={codexPermissionMode}
                  onCodexPermissionModeChange={setCodexPermissionMode}
                  projects={projects}
                />
              )}

              {activeTab === 'tasks' && <TasksSettingsTab />}

              {activeTab === 'browser' && <BrowserUseSettingsTab />}

              {activeTab === 'notifications' && (
                <NotificationsSettingsTab
                  notificationPreferences={notificationPreferences}
                  onNotificationPreferencesChange={setNotificationPreferences}
                  pushPermission={pushPermission}
                  isPushSubscribed={isPushSubscribed}
                  isPushLoading={isPushLoading}
                  onEnablePush={handleEnablePush}
                  onDisablePush={handleDisablePush}
                  isDesktop={Boolean(desktopNotificationsBridge)}
                  desktopNotifications={desktopNotificationsState}
                  onEnableDesktopNotifications={handleEnableDesktopNotifications}
                  onDisableDesktopNotifications={handleDisableDesktopNotifications}
                />
              )}

              {activeTab === 'api' && <CredentialsSettingsTab />}

              {activeTab === 'voice' && <VoiceSettingsTab />}

              {activeTab === 'plugins' && (
                <Suspense fallback={null}>
                  <PluginSettingsTab />
                </Suspense>
              )}

              {activeTab === 'updates' && <ClaudeUpdatesSettingsTab />}

              {activeTab === 'about' && <AboutTab />}
            </div>
          </main>
        </div>
      </div>

      {/* The flow is part of the key so a change of authorization remounts the terminal rather than
          handing the new command to a pty already running the old one. The two commands are the
          CLI's own interactive login, mirrored for design authorization: `design-login` is the
          slash command the DesignSync tool tells the user to run in the interactive TUI — the
          `claude design-login --json` subcommand beside it is the VS Code extension's machine
          interface and would answer in JSON lines instead of asking anyone to sign in. */}
      <ProviderLoginModal
        key={`${loginProvider || 'claude'}:${loginFlow}`}
        isOpen={showLoginModal}
        onClose={closeProviderLogin}
        provider={loginProvider || 'claude'}
        isAuthenticated={isAuthenticated}
        customCommand={loginFlow === 'design' ? 'claude --dangerously-skip-permissions /design-login' : undefined}
        title={loginFlow === 'design' ? 'Claude Design Login' : undefined}
      />

    </div>
  );
}

export default Settings;
