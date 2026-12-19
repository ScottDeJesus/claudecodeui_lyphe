import { lazy } from 'react';

// The daybook-feedback module's public surface: the Gina face. Its parts, its fake and its utils stay inside the module;
// each file there imports its siblings by path, never through this barrel.

// The Gina face, mounted by src/modules/cerberus (CerberusPanel, through its `KeptView`, which keeps it mounted) as the
// tenth face of the Cerberus strip, after Proving: what Gina sent from the Daybook, and what became of each note. Lazy:
// the face is its own chunk, loaded the first time Gina is shown, so opening the Cerberus tab never pulls it in.
export const GinaView = lazy(() => import('@/modules/daybook-feedback/GinaView').then((m) => ({ default: m.GinaView })));
