import { useTranslation } from 'react-i18next';

import { DarkModeToggle, Select, SettingRow, SettingsCard, SettingsSection, Stepper } from '@/shared/ui';
import type { AgentSettingsProject, ProjectSortOrder } from '@/shared/types';
import { CoreMaterialsSettings } from '@/modules/companion';
import { LanguageSelector } from '@/modules/i18n';
import { useTasksSettings } from '@/modules/task-master';
import { useSetUiPreference, useUiPreferences } from '@/shared/context/UiPreferencesContext';
import { useTheme } from '@/shared/context/ThemeContext';
import { useChatFontSize } from '@/shared/hooks/useChatFontSize';
import { useSimpleChatListPreferences } from '@/shared/hooks/useSimpleChatListPreferences';
import { projectNameHints } from '@/shared/projectNameHints';
import SettingsToggle from '@/modules/settings/SettingsToggle';

type AppearanceSettingsTabProps = {
  projectSortOrder: ProjectSortOrder;
  onProjectSortOrderChange: (value: ProjectSortOrder) => void;
  projects?: AgentSettingsProject[];
};

/** Rendered by Settings for the "appearance" tab, covering theme, language, which tabs the workspace shows, the simple chat list and project sorting. */
export default function AppearanceSettingsTab({
  projectSortOrder,
  onProjectSortOrderChange,
  projects = [],
}: AppearanceSettingsTabProps) {
  const { t } = useTranslation('settings');
  // The sun-follow switch reads the same theme context the Dark Mode switch beside it writes,
  // so the two can never disagree about who is in charge of the colour.
  const { followsSun, setFollowsSun } = useTheme();
  const { hideShellTab, hideFilesTab, hideGitTab, hideBrowserTab, showRawParameters, showThinking, showWork, showCompactSummary, sendByCtrlEnter, keepProjectsExpanded, placesRail, hideKayleeStation } = useUiPreferences();
  // The transcript's reading size, read and written through the one hook the chat pane reads —
  // so the stepper and the messages can never disagree about how big the text is.
  const chatFontSize = useChatFontSize();
  const setPreference = useSetUiPreference();
  // "Hide the Tasks tab" is the Tasks tab's own enable switch, read from the one store that
  // already owns it. A second boolean here would let the two controls disagree.
  const { tasksEnabled, setTasksEnabled, isTaskMasterInstalled } = useTasksSettings();

  // The Tasks tab needs TaskMaster installed before it can exist at all, so without it this
  // switch cannot do the thing it names. It says so and stops taking clicks rather than moving
  // and changing nothing — the same honesty the Tasks settings tab gives the same store, which
  // hides its switch behind that check and explains itself instead. `null` is the check still
  // in flight, and reads as "not yet known" rather than "no", so the row does not flicker.
  const tasksTabUnavailable = isTaskMasterInstalled === false;

  // The simple chat list's own switch and default project, read and written through the one
  // hook every consumer (sidebar, settings, chat composer) shares — never uiPreferences, whose
  // typed boolean reducer has no room for a project id.
  const {
    enabled: simpleChatListEnabled,
    projectId: simpleChatProjectId,
    setEnabled: setSimpleChatListEnabled,
    setProjectId: setSimpleChatProjectId,
  } = useSimpleChatListPreferences();

  // Sorted by display name so the picker reads alphabetically regardless of the order
  // `projects` arrived in; the value stays `project.name` — the id the sidebar resolves by.
  // The hints are worked out over every project, then the ones whose folder is gone are left out: a chat
  // cannot start there. A same-named project reads with the hint that sets it apart, as in the new-chat picker.
  const nameHints = projectNameHints(projects.map((project) => ({
    projectId: project.name,
    displayName: project.displayName ?? project.name,
    fullPath: project.fullPath ?? project.path ?? '',
  })));
  const simpleChatProjectOptions = projects
    .filter((project) => !project.isFolderMissing)
    .map((project) => ({ value: project.name, label: project.displayName ?? project.name, hint: nameHints.get(project.name) }))
    .sort((a, b) => a.label.localeCompare(b.label));

  return (
    <div className="space-y-8">
      <SettingsSection title={t('appearanceSettings.darkMode.label')}>
        <SettingsCard>
          <SettingRow
            label={t('appearanceSettings.darkMode.label')}
            description={t('appearanceSettings.darkMode.description')}
          >
            <DarkModeToggle ariaLabel={t('appearanceSettings.darkMode.label')} />
          </SettingRow>
          <SettingRow
            label={t('appearanceSettings.followSun.label')}
            description={t('appearanceSettings.followSun.description')}
          >
            <SettingsToggle
              checked={followsSun}
              onChange={setFollowsSun}
              ariaLabel={t('appearanceSettings.followSun.label')}
            />
          </SettingRow>
        </SettingsCard>
      </SettingsSection>

      {/* Which core each model wears: every core reads it, a chat's, a helper's, an agent's at work and Kaylee's (by Kaylee's model). */}
      <SettingsSection
        title={t('appearance.cores.title', { defaultValue: 'Cores' })}
        description={t('appearance.cores.description', { defaultValue: "What each model's cores are made of, wherever one is drawn. Kaylee wears the core of the model Kaylee runs on." })}
      >
        <CoreMaterialsSettings />
      </SettingsSection>

      <SettingsSection title={t('mainTabs.appearance')}>
        <SettingsCard>
          <LanguageSelector />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={t('appearance.text.title')}>
        <SettingsCard>
          <SettingRow
            label={t('appearance.text.chatFontSize.label')}
            description={t('appearance.text.chatFontSize.description')}
          >
            <Stepper
              value={t('appearance.text.chatFontSize.value', { size: chatFontSize.size })}
              onDecrease={chatFontSize.decrease}
              onIncrease={chatFontSize.increase}
              canDecrease={chatFontSize.canDecrease}
              canIncrease={chatFontSize.canIncrease}
              decreaseLabel={t('appearance.text.chatFontSize.decrease')}
              increaseLabel={t('appearance.text.chatFontSize.increase')}
              ariaLabel={t('appearance.text.chatFontSize.label')}
            />
          </SettingRow>
        </SettingsCard>
      </SettingsSection>

      {/* The transcript switches moved here whole when the quick-settings drawer went. They were
          the only settings that drawer alone could reach, so deleting its handle without rehoming
          them would have made them unreachable rather than tidier. */}
      <SettingsSection title={t('appearance.toolDisplay.title')}>
        <SettingsCard divided>
          <SettingRow label={t('appearance.toolDisplay.showWork')}>
            <SettingsToggle
              checked={showWork}
              onChange={(value) => setPreference('showWork', value)}
              ariaLabel={t('appearance.toolDisplay.showWork')}
            />
          </SettingRow>

          <SettingRow label={t('appearance.toolDisplay.showCompactSummary')}>
            <SettingsToggle
              checked={showCompactSummary}
              onChange={(value) => setPreference('showCompactSummary', value)}
              ariaLabel={t('appearance.toolDisplay.showCompactSummary')}
            />
          </SettingRow>

          <SettingRow label={t('appearance.toolDisplay.showThinking')}>
            <SettingsToggle
              checked={showThinking}
              onChange={(value) => setPreference('showThinking', value)}
              ariaLabel={t('appearance.toolDisplay.showThinking')}
            />
          </SettingRow>

          <SettingRow label={t('appearance.toolDisplay.showRawParameters')}>
            <SettingsToggle
              checked={showRawParameters}
              onChange={(value) => setPreference('showRawParameters', value)}
              ariaLabel={t('appearance.toolDisplay.showRawParameters')}
            />
          </SettingRow>
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={t('appearance.inputSettings.title')}>
        <SettingsCard>
          <SettingRow
            label={t('appearance.inputSettings.sendByCtrlEnter')}
            description={t('appearance.inputSettings.sendByCtrlEnterDescription')}
          >
            <SettingsToggle
              checked={sendByCtrlEnter}
              onChange={(value) => setPreference('sendByCtrlEnter', value)}
              ariaLabel={t('appearance.inputSettings.sendByCtrlEnter')}
            />
          </SettingRow>
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={t('appearance.workspaceTabs.title')}>
        <SettingsCard divided>
          {/* The navigation's two faces: the wheel's menu in each head's corner, or the rail down the left edge of every page. */}
          <SettingRow
            label={t('appearance.placesRail.label', { defaultValue: 'Navigation rail' })}
            description={t('appearance.placesRail.description', { defaultValue: 'Shows the places as a rail down the left edge of every page, in place of the wheel menu. On a phone the menu button brings it out as a drawer.' })}
          >
            <SettingsToggle
              checked={placesRail}
              onChange={(value) => setPreference('placesRail', value)}
              ariaLabel={t('appearance.placesRail.label', { defaultValue: 'Navigation rail' })}
            />
          </SettingRow>

          {/* Kaylee Station put away: no core of Kaylee's on the home or the rail, no button for the panel, no station among the places. */}
          <SettingRow
            label={t('appearance.hideKayleeStation.label', { defaultValue: 'Hide Kaylee Station' })}
            description={t('appearance.hideKayleeStation.description', { defaultValue: "Removes Kaylee's core from the home and the side rail, the rail's Kaylee button, and Kaylee Station from the places." })}
          >
            <SettingsToggle
              checked={hideKayleeStation}
              onChange={(value) => setPreference('hideKayleeStation', value)}
              ariaLabel={t('appearance.hideKayleeStation.label', { defaultValue: 'Hide Kaylee Station' })}
            />
          </SettingRow>

          {/* Files, Git and Browser hide their LINK only (the rail and the phone's drawer); the Shell and Tasks
              switches below remove the tab. Listed in the rail's own order. */}
          <SettingRow
            label={t('appearance.workspaceTabs.hideFiles.label')}
            description={t('appearance.workspaceTabs.hideFiles.description')}
          >
            <SettingsToggle
              checked={hideFilesTab}
              onChange={(value) => setPreference('hideFilesTab', value)}
              ariaLabel={t('appearance.workspaceTabs.hideFiles.label')}
            />
          </SettingRow>

          <SettingRow
            label={t('appearance.workspaceTabs.hideGit.label')}
            description={t('appearance.workspaceTabs.hideGit.description')}
          >
            <SettingsToggle
              checked={hideGitTab}
              onChange={(value) => setPreference('hideGitTab', value)}
              ariaLabel={t('appearance.workspaceTabs.hideGit.label')}
            />
          </SettingRow>

          <SettingRow
            label={t('appearance.workspaceTabs.hideBrowser.label')}
            description={t('appearance.workspaceTabs.hideBrowser.description')}
          >
            <SettingsToggle
              checked={hideBrowserTab}
              onChange={(value) => setPreference('hideBrowserTab', value)}
              ariaLabel={t('appearance.workspaceTabs.hideBrowser.label')}
            />
          </SettingRow>

          <SettingRow
            label={t('appearance.workspaceTabs.hideShell.label')}
            description={t('appearance.workspaceTabs.hideShell.description')}
          >
            <SettingsToggle
              checked={hideShellTab}
              onChange={(value) => setPreference('hideShellTab', value)}
              ariaLabel={t('appearance.workspaceTabs.hideShell.label')}
            />
          </SettingRow>

          <SettingRow
            label={t('appearance.workspaceTabs.hideTasks.label')}
            description={t(
              tasksTabUnavailable
                ? 'appearance.workspaceTabs.hideTasks.unavailable'
                : 'appearance.workspaceTabs.hideTasks.description',
            )}
          >
            <SettingsToggle
              checked={!tasksEnabled}
              onChange={(value) => setTasksEnabled(!value)}
              ariaLabel={t('appearance.workspaceTabs.hideTasks.label')}
              disabled={tasksTabUnavailable}
            />
          </SettingRow>
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={t('appearance.sidebar.title')}>
        <SettingsCard divided>
          <SettingRow
            label={t('appearance.sidebar.simpleChatList.label')}
            description={t('appearance.sidebar.simpleChatList.description')}
          >
            <SettingsToggle
              checked={simpleChatListEnabled}
              onChange={setSimpleChatListEnabled}
              ariaLabel={t('appearance.sidebar.simpleChatList.label')}
            />
          </SettingRow>

          <SettingRow
            label={t('appearance.sidebar.simpleChatProject.label')}
            description={t('appearance.sidebar.simpleChatProject.description')}
          >
            <Select
              ariaLabel={t('appearance.sidebar.simpleChatProject.label')}
              value={simpleChatProjectId ?? ''}
              options={simpleChatProjectOptions}
              placeholder={t('appearance.sidebar.simpleChatProject.label')}
              onChange={(next) => setSimpleChatProjectId(next || null)}
            />
          </SettingRow>

          <SettingRow
            label={t('appearance.sidebar.keepProjectsExpanded.label')}
            description={t('appearance.sidebar.keepProjectsExpanded.description')}
          >
            <SettingsToggle
              checked={keepProjectsExpanded}
              onChange={(value) => setPreference('keepProjectsExpanded', value)}
              ariaLabel={t('appearance.sidebar.keepProjectsExpanded.label')}
            />
          </SettingRow>
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={t('appearanceSettings.projectSorting.label')}>
        <SettingsCard>
          <SettingRow
            label={t('appearanceSettings.projectSorting.label')}
            description={t('appearanceSettings.projectSorting.description')}
          >
            <Select
              ariaLabel={t('appearanceSettings.projectSorting.label')}
              value={projectSortOrder}
              onChange={(next) => onProjectSortOrderChange(next as ProjectSortOrder)}
              options={[
                { value: 'name', label: t('appearanceSettings.projectSorting.alphabetical') },
                { value: 'date', label: t('appearanceSettings.projectSorting.recentActivity') },
              ]}
            />
          </SettingRow>
        </SettingsCard>
      </SettingsSection>
    </div>
  );
}
