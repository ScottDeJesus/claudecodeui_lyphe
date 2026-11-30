import { lazy } from 'react';

/**
 * The R&D place's pane, loaded on its first render and never before: the place's root (RndPlace), Scout's panel with its Opening,
 * dialogs and settings sheet, and the foot are the tab's whole tree (Arete's station is a further chunk behind her face), so
 * nothing that only imports this module's barrel (App.tsx for the feed, PlacesProvider for the mark) pulls it into the first
 * page load. The ONE definition of that door: the barrel re-exports it for WorkspaceMain.
 */
export const RndTab = lazy(() => import('@/modules/rnd/RndPlace').then((m) => ({ default: m.RndPlace })));
