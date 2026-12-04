import { lazy } from 'react';

// AtWorkPanel: Autopilot's first face, every agent running now on a floor of places; lazy, so the floor's code loads the first time the
// face is turned to. Drawn by project-workspace's WorkspaceMain, which hands it to the R&D place as its At work face.
export const AtWorkPanel = lazy(() => import('@/modules/at-work/AtWorkPanel').then((m) => ({ default: m.AtWorkPanel })));
