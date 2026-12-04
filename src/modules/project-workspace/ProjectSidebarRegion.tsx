import { memo } from 'react';

import { useProjectSidebarState } from '@/modules/project-workspace/context/ProjectsStateContext';
import { Sidebar } from '@/modules/sidebar';

/**
 * Rendered by ProjectWorkspaceShell to keep the sidebar module MOUNTED and out of sight, on every page and with an application up alike.
 *
 * Every view stands alone: its head carries the way back and the menu to every other place (`ScreenHead`, the chat's and the Bugs view's
 * own), the sessions home is the list of chats, and the places rail (`PlacesRail`) is the way to every place — over an open application
 * too, where its foot carries the application's acts. So the sidebar takes no room anywhere. It stays mounted because it hosts the
 * Settings dialog, which the menu opens, and keeps its own lists warm; one tree, so crossing 768px never remounts it (INV-5768).
 */
function ProjectSidebarRegion() {
  const { sidebarSharedProps } = useProjectSidebarState();

  return (
    <div data-sidebar-region="aside" className="hidden">
      <Sidebar {...sidebarSharedProps} />
    </div>
  );
}

export default memo(ProjectSidebarRegion);
