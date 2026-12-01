import { lazy } from 'react';

/**
 * The Rules place's pane, loaded on its first render and never before: the place's root (RulesPlace), its three faces and the
 * remove question are the tab's whole tree, so nothing that only imports this module's barrel pulls it into the first page load.
 * The ONE definition of that door: the barrel re-exports it for WorkspaceMain.
 */
export const RulesTab = lazy(() => import('@/modules/rules/RulesPlace').then((m) => ({ default: m.RulesPlace })));
