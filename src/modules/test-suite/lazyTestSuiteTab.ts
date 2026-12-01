import { lazy } from 'react';

/**
 * The Test Suite face's pane, loaded on its first render: WorkspaceMain draws it under Suspense, so the screen's code is fetched
 * the first time the face is opened, not with the workspace.
 *
 * The ONE definition of that door: the barrel re-exports it for WorkspaceMain.
 */
export const TestSuiteTab = lazy(() => import('@/modules/test-suite/TestSuiteTab').then((m) => ({ default: m.TestSuiteTab })));
