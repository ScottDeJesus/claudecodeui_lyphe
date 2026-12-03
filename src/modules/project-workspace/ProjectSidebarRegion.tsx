import { memo, useCallback } from 'react';

import { useProjectSidebarState } from '@/modules/project-workspace/context/ProjectsStateContext';
import WorkspaceRail from '@/modules/project-workspace/WorkspaceRail';
import { Sidebar } from '@/modules/sidebar';
import type { ProjectWorkspaceShellProps, SidebarListState } from '@/shared/types';

/**
 * Rendered by ProjectWorkspaceShell to keep the sidebar module MOUNTED and out of sight, on every page and with an application up alike.
 *
 * Every view stands alone: its head carries the way back and the menu to every other place (`ScreenHead`, the chat's and the Bugs view's
 * own), the sessions home is the list of chats, and the places rail (`PlacesRail`) is the way to every place — over an open application
 * too, where its foot carries the application's acts. So the sidebar takes no room anywhere. It stays mounted because it hosts the
 * Settings dialog, which the menu opens, and keeps its own lists warm; one tree, so crossing 768px never remounts it (INV-5768).
 */
function ProjectSidebarRegion({
  isMobile,
}: Pick<ProjectWorkspaceShellProps, 'isMobile'>) {
  const { sidebarSharedProps } = useProjectSidebarState();

  // The views rail, rendered INTO the sidebar through its `rail` slot: the rail is this module's and the list is the
  // sidebar's, so the sidebar tells the rail whether the list is collapsed and never imports it. Stable on `isMobile`,
  // so the sidebar's render does not hand the slot a new function each time.
  const renderRail = useCallback(
    (list: SidebarListState) => <WorkspaceRail list={list} isMobile={isMobile} />,
    [isMobile],
  );

  return (
    <div data-sidebar-region="aside" className="hidden">
      <Sidebar {...sidebarSharedProps} rail={renderRail} />
    </div>
  );
}

export default memo(ProjectSidebarRegion);
