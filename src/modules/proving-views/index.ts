import { lazy } from 'react';

// The proving-views module's public surface: the Proving face. Its views, their screens, hooks and utils stay inside the
// module; each file there imports its siblings by path, never through this barrel.

// The Proving face of the Cerberus tab: the temporary checks on the bulletins, the codex and the machine's estimates, each a
// view of its own behind one switch. Lazy: the face is its own chunk, loaded the first time Proving is shown.
export const ProvingViews = lazy(() => import('@/modules/proving-views/ProvingViews').then((m) => ({ default: m.ProvingViews })));
