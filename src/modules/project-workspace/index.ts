export { default as ProjectWorkspaceRoute } from '@/modules/project-workspace/ProjectWorkspaceRoute';
// PlacesCorner: the one menu to every other place in every head's corner, on a page with no head; exported for the station module's
// `StationShell`, so the station's way out stands where every page's does.
export { PlacesCorner } from '@/modules/project-workspace/PlacesCorner';
// useProjectEffectsState: the projects state's effects half, read by Cerberus's Fixes page (`useFixActions`) from outside this module.
export { useProjectEffectsState } from '@/modules/project-workspace/context/ProjectsStateContext';
