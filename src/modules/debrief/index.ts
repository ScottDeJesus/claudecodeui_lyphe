import { lazy } from 'react';

// The debrief module's public surface: the Today page, and nothing else. Lazy, the way the other pages' panels are: it is its face's
// whole tree and loads on the face's first open.
export const DebriefPanel = lazy(() => import('@/modules/debrief/DebriefPanel').then((m) => ({ default: m.DebriefPanel })));
