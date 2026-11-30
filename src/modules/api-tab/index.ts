import { lazy } from 'react';

// The api-tab module's public surface: the panel the API tab renders, and nothing else. Lazy, the way
// the Heal, Memory and Runner panels are: the panel is its tab's whole tree and loads on the tab's
// first open, so importing this barrel never pulls it into the first page load.
export const ApiPanel = lazy(() => import('@/modules/api-tab/ApiPanel').then((m) => ({ default: m.ApiPanel })));

// The overview's read, exported because it has a SECOND surface: the debrief module's Today page says what the three services cost
// today from the same read the API tab's Overview draws.
export { useApiOverview } from '@/modules/api-tab/hooks/useApiOverview';
export type { ApiProviderId, ApiProviderSpend } from '@/modules/api-tab/hooks/useApiOverview';
