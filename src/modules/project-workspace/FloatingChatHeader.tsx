import { useCurrentApplication } from '@/modules/app-switcher';
import {
  useProjectChatState,
  useProjectSidebarState,
} from '@/modules/project-workspace/context/ProjectsStateContext';
import { SidebarSessionPicker } from '@/modules/sidebar';

/**
 * Rendered by WorkspaceFrame as the `header` of the floating chat (`ChatHostFloating`): the session part of
 * the panel's and the picture-in-picture window's top row, so a floating chat switches conversations from the
 * sidebar's own list. A pick points the chat and leaves the screen behind it where it is: it goes through the chat's own
 * picks (`pointChatAtProject`, `pointChatAtSession`), never the sidebar's handlers, which bring the chat tab forward.
 *
 * A LEAF READER OF THE SIDEBAR STATE. That state (`sidebarSharedProps`) is rebuilt on every session upsert, and
 * whoever reads it wakes on each one. So it is read in small leaves only: this header, ChatDeskList (drawn only
 * while the column shows its list), WorkspaceHome, and the hidden ProjectSidebarRegion. WorkspaceFrame, the shell
 * and the door never subscribe to it, so a background upsert re-renders a 40px row here instead of the workspace;
 * a new reader goes in a leaf like these, never in the frame or the shell. Everything else the frame needs comes
 * from the chat state, whose value moves only when the project choices do.
 *
 * New chat starts in the project the application in front points at (`AppEntry.project`), the same project the
 * chat's door brings, and where nothing is framed or the application names none, `openProjectChat` reads null as
 * the project the chat is already in.
 */
export default function FloatingChatHeader() {
  const { sidebarSharedProps } = useProjectSidebarState();
  const { openProjectChat, pointChatAtProject, pointChatAtSession } = useProjectChatState();
  const currentApplication = useCurrentApplication();

  // The three facts the picker reads, by name: `sidebarSharedProps` carries the sidebar's whole surface, and
  // handing it on whole would give the picker fifteen props it must not read.
  const { projects, selectedProject, selectedSession } = sidebarSharedProps;

  return (
    <SidebarSessionPicker
      projects={projects}
      selectedProject={selectedProject}
      selectedSession={selectedSession}
      onProjectSelect={pointChatAtProject}
      onSessionSelect={pointChatAtSession}
      onNewChat={() => openProjectChat(currentApplication?.app.project ?? null, 'new')}
    />
  );
}
