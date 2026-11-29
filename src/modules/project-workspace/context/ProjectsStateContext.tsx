import { useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import type { NavigateFunction } from 'react-router-dom';

import { useFilesRoots } from '@/modules/project-workspace/hooks/useFilesRoots';
import { useOpenProjectChat } from '@/modules/project-workspace/hooks/useOpenProjectChat';
import { useProjectsState } from '@/modules/project-workspace/hooks/useProjectsState';
import { GIT_REPO_PATHS } from '@/shared/constants';
import { createStableContext } from '@/shared/context/stableContext';
import { projectNameHints } from '@/shared/projectNameHints';
import type { FilesRoot, GitRepository, IsSessionProcessing, Project, ProjectChoice, ServerEvent } from '@/shared/types';

type ProjectsState = ReturnType<typeof useProjectsState>;

type ProjectSidebarState = Pick<
  ProjectsState,
  'sidebarOpen' | 'setSidebarOpen' | 'sidebarSharedProps' | 'activeTab' | 'setActiveTab'
>;

type ProjectMainState = Pick<
  ProjectsState,
  | 'selectedProject'
  | 'selectedSession'
  | 'activeTab'
  | 'setActiveTab'
  | 'setSidebarOpen'
  | 'isLoadingProjects'
  | 'openSettings'
  | 'externalMessageUpdate'
  | 'newSessionTrigger'
  | 'registerOptimisticSession'
  | 'handleProjectSelect'
  | 'refreshProjectsSilently'
> & {
  /** The git tab's repositories in strip order, memoised on the fields the tab reads. */
  gitRepositories: GitRepository[];
  /** The Files view's roots in strip order — the git repositories, then the folders the operator pinned — memoised on the fields the view reads. */
  filesRoots: FilesRoot[];
  /** Every project, by name, memoised on its id, name, path, name hint and folder mark; a new chat's picker lists those whose folder exists. */
  projectChoices: ProjectChoice[];
  /** Points the workspace at a project by id; an id no longer in the list does nothing. */
  selectProjectById: (projectId: string) => void;
};

type ProjectCommandState = Pick<
  ProjectsState,
  'selectedProject' | 'handleNewSession' | 'openSettings' | 'setActiveTab'
>;

type ProjectEffectsState = Pick<
  ProjectsState,
  'openSettings' | 'refreshProjectsSilently' | 'setActiveTab' | 'setSidebarOpen'
>;

type ProjectActiveSessionState = {
  activeSessionId: string | null;
};

type ProjectChatState = {
  /** Every project a chat can be pointed at, by name, memoised on its id, name, path, name hint and folder mark. */
  projectChoices: ProjectChoice[];
  /** The one door into a project's conversation, with one identity for the provider's life. */
  openProjectChat: ReturnType<typeof useOpenProjectChat>;
  /** The floating chat's picker's picks: the chat pointed at a project, then a conversation, and the screen behind it left where it is. */
  pointChatAtProject: ProjectsState['pointChatAtProject'];
  pointChatAtSession: ProjectsState['pointChatAtSession'];
};

type ProjectsStateProviderProps = {
  children: ReactNode;
  sessionId?: string;
  navigate: NavigateFunction;
  subscribe: (listener: (event: ServerEvent) => void) => () => void;
  isMobile: boolean;
  isSessionProcessing: IsSessionProcessing;
};

/** One row per project, by name: `[id, name, path, name hint, folder missing]`, the fields a `ProjectChoice` is made of. */
function projectChoiceRows(projects: Project[]): [string, string, string, string | null, boolean][] {
  const hints = projectNameHints(projects);
  return [...projects]
    .sort((a, b) => a.displayName.localeCompare(b.displayName))
    .map((project) => [
      project.projectId,
      project.displayName,
      project.fullPath,
      hints.get(project.projectId) ?? null,
      project.isFolderMissing === true,
    ]);
}

const ProjectSidebarContext = createStableContext<ProjectSidebarState | null>(import.meta.hot, 'ProjectSidebarContext', null);
const ProjectMainContext = createStableContext<ProjectMainState | null>(import.meta.hot, 'ProjectMainContext', null);
const ProjectCommandContext = createStableContext<ProjectCommandState | null>(import.meta.hot, 'ProjectCommandContext', null);
const ProjectEffectsContext = createStableContext<ProjectEffectsState | null>(import.meta.hot, 'ProjectEffectsContext', null);
const ProjectActiveSessionContext = createStableContext<ProjectActiveSessionState | null>(import.meta.hot, 'ProjectActiveSessionContext', null);
// Its own context, apart from `ProjectMainContext`: the choices and the door into a project move
// far less often than the selection does, so a reader of only those two is not woken by every pick
// (see `useProjectChatState`).
const ProjectChatContext = createStableContext<ProjectChatState | null>(import.meta.hot, 'ProjectChatContext', null);

/** Rendered by ProjectWorkspaceRoute to own the workspace's project and session state and expose it through this module's context hooks. */
export function ProjectsStateProvider({
  children,
  sessionId,
  navigate,
  subscribe,
  isMobile,
  isSessionProcessing,
}: ProjectsStateProviderProps) {
  const state = useProjectsState({
    sessionId,
    navigate,
    subscribe,
    isMobile,
    isSessionProcessing,
  });

  const sidebarState = useMemo<ProjectSidebarState>(
    () => ({
      sidebarOpen: state.sidebarOpen,
      setSidebarOpen: state.setSidebarOpen,
      sidebarSharedProps: state.sidebarSharedProps,
      // The views rail renders in the sidebar, so the sidebar needs the same tab state the main
      // region switches its panes on — the one `useProjectsState` already owns.
      activeTab: state.activeTab,
      setActiveTab: state.setActiveTab,
    }),
    [
      state.activeTab,
      state.setActiveTab,
      state.sidebarOpen,
      state.setSidebarOpen,
      state.sidebarSharedProps,
    ],
  );

  // The git tab's repositories, matched by path and narrowed to the three fields the tab reads.
  // `state.projects` is rebuilt on every background session upsert, and handing it to the main tree
  // would wake it on each one — the very thing the `session_upserted` handler in useProjectsState
  // is written to avoid. So the list is keyed on a string of just those fields, and its identity
  // moves only when one of them does.
  const gitRepositoriesKey = JSON.stringify(
    (GIT_REPO_PATHS.length === 0 ? state.projects.map((project) => project.fullPath) : GIT_REPO_PATHS)
      .flatMap((repoPath) => {
        const project = state.projects.find((candidate) => candidate.fullPath === repoPath);
        return project ? [[project.projectId, project.fullPath, project.displayName]] : [];
      }),
  );
  const gitRepositories = useMemo<GitRepository[]>(
    () => (JSON.parse(gitRepositoriesKey) as [string, string, string][])
      .map(([projectId, fullPath, displayName]) => ({ projectId, fullPath, displayName })),
    [gitRepositoriesKey],
  );
  // Files browses its own roots and never the open chat's project: the repositories above plus the pins
  // that match a registered project, on the same key-string discipline.
  const filesRoots = useFilesRoots(state.projects, gitRepositories);

  // The same discipline for the new-chat project picker: a list keyed on the id, name, path, name
  // hint and folder mark alone, so a session upsert that rebuilds `state.projects` does not wake the
  // chat pane. The hints are worked out over the WHOLE list here, so a project reads the same in the
  // picker as in the chat list; the picker itself leaves a gone-folder project out.
  const projectChoicesKey = JSON.stringify(projectChoiceRows(state.projects));
  const projectChoices = useMemo<ProjectChoice[]>(
    () => (JSON.parse(projectChoicesKey) as [string, string, string, string | null, boolean][])
      .map(([projectId, displayName, fullPath, nameHint, isFolderMissing]) => ({
        projectId,
        displayName,
        fullPath,
        nameHint,
        isFolderMissing,
      })),
    [projectChoicesKey],
  );
  // The full project is looked up at pick time, from the newest list, through a ref, so the
  // callback keeps one identity while the list churns.
  const projectsRef = useRef(state.projects);
  useEffect(() => {
    projectsRef.current = state.projects;
  }, [state.projects]);
  const { handleProjectSelect } = state;
  const selectedProjectIdRef = useRef(state.selectedProject?.projectId ?? null);
  useEffect(() => {
    selectedProjectIdRef.current = state.selectedProject?.projectId ?? null;
  }, [state.selectedProject?.projectId]);
  // Re-picking the current project does nothing, and a pick made on the new-chat screen (already
  // at `/`) replaces the history entry instead of pushing one, so Back still leaves the screen.
  const selectProjectById = useCallback((projectId: string) => {
    if (projectId === selectedProjectIdRef.current) return;
    const project = projectsRef.current.find((candidate) => candidate.projectId === projectId);
    if (project) handleProjectSelect(project, { replaceHistory: true });
  }, [handleProjectSelect]);

  const mainState = useMemo<ProjectMainState>(
    () => ({
      gitRepositories,
      filesRoots,
      projectChoices,
      selectProjectById,
      selectedProject: state.selectedProject,
      selectedSession: state.selectedSession,
      activeTab: state.activeTab,
      setActiveTab: state.setActiveTab,
      setSidebarOpen: state.setSidebarOpen,
      isLoadingProjects: state.isLoadingProjects,
      openSettings: state.openSettings,
      externalMessageUpdate: state.externalMessageUpdate,
      newSessionTrigger: state.newSessionTrigger,
      registerOptimisticSession: state.registerOptimisticSession,
      handleProjectSelect: state.handleProjectSelect,
      refreshProjectsSilently: state.refreshProjectsSilently,
    }),
    [
      state.activeTab,
      state.externalMessageUpdate,
      state.handleProjectSelect,
      state.isLoadingProjects,
      state.newSessionTrigger,
      gitRepositories,
      filesRoots,
      projectChoices,
      selectProjectById,
      state.openSettings,
      state.refreshProjectsSilently,
      state.registerOptimisticSession,
      state.selectedProject,
      state.selectedSession,
      state.setActiveTab,
      state.setSidebarOpen,
    ],
  );

  const commandState = useMemo<ProjectCommandState>(
    () => ({
      selectedProject: state.selectedProject,
      handleNewSession: state.handleNewSession,
      openSettings: state.openSettings,
      setActiveTab: state.setActiveTab,
    }),
    [state.handleNewSession, state.openSettings, state.selectedProject, state.setActiveTab],
  );

  const effectsState = useMemo<ProjectEffectsState>(
    () => ({
      openSettings: state.openSettings,
      refreshProjectsSilently: state.refreshProjectsSilently,
      setActiveTab: state.setActiveTab,
      setSidebarOpen: state.setSidebarOpen,
    }),
    [
      state.openSettings,
      state.refreshProjectsSilently,
      state.setActiveTab,
      state.setSidebarOpen,
    ],
  );

  const activeSessionState = useMemo<ProjectActiveSessionState>(
    () => ({ activeSessionId: state.selectedSession?.id ?? sessionId ?? null }),
    [sessionId, state.selectedSession?.id],
  );

  // Handed the whole `state`: the hook keeps only refs to what it reads, so the churn of
  // `state.projects` never reaches the value below.
  const openProjectChat = useOpenProjectChat(state);
  const projectChatState = useMemo<ProjectChatState>(
    () => ({ projectChoices, openProjectChat, pointChatAtProject: state.pointChatAtProject, pointChatAtSession: state.pointChatAtSession }),
    [projectChoices, openProjectChat, state.pointChatAtProject, state.pointChatAtSession],
  );

  return (
    <ProjectEffectsContext.Provider value={effectsState}>
      <ProjectCommandContext.Provider value={commandState}>
        <ProjectMainContext.Provider value={mainState}>
          <ProjectSidebarContext.Provider value={sidebarState}>
            <ProjectActiveSessionContext.Provider value={activeSessionState}>
              <ProjectChatContext.Provider value={projectChatState}>
                {children}
              </ProjectChatContext.Provider>
            </ProjectActiveSessionContext.Provider>
          </ProjectSidebarContext.Provider>
        </ProjectMainContext.Provider>
      </ProjectCommandContext.Provider>
    </ProjectEffectsContext.Provider>
  );
}

function useRequiredProjectContext<T>(value: T | null, hookName: string): T {
  if (!value) {
    throw new Error(`${hookName} must be used within ProjectsStateProvider`);
  }
  return value;
}

export function useProjectSidebarState(): ProjectSidebarState {
  return useRequiredProjectContext(useContext(ProjectSidebarContext), 'useProjectSidebarState');
}

export function useProjectMainState(): ProjectMainState {
  return useRequiredProjectContext(useContext(ProjectMainContext), 'useProjectMainState');
}

export function useProjectCommandState(): ProjectCommandState {
  return useRequiredProjectContext(useContext(ProjectCommandContext), 'useProjectCommandState');
}

export function useProjectEffectsState(): ProjectEffectsState {
  return useRequiredProjectContext(useContext(ProjectEffectsContext), 'useProjectEffectsState');
}

export function useProjectActiveSessionState(): ProjectActiveSessionState {
  return useRequiredProjectContext(
    useContext(ProjectActiveSessionContext),
    'useProjectActiveSessionState',
  );
}

/**
 * The project choices, the door into a project's conversation and the floating chat's picks, and nothing else. It exists for
 * WorkspaceFrame, the shell and the floating chat's header, which need both: `ProjectMainState`
 * would wake them on every selection, and `state.projects` would wake them on every session upsert
 * (what the comment above `gitRepositoriesKey` warns against). Its value moves only when the
 * choices do — the door keeps one identity for the provider's life.
 */
export function useProjectChatState(): ProjectChatState {
  return useRequiredProjectContext(useContext(ProjectChatContext), 'useProjectChatState');
}
