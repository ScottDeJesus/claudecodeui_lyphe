// createDaybookFeedbackModule: used by the server entrypoint (`server/index.ts`), which mounts its router at
// `/api/daybook-feedback` behind `authenticateToken` — the Daybook's feedback lane: what Gina sent from the Daybook
// (the notes, one note, the feed that says a note came or was decided) and the three acts that decide a note (Bug,
// Feature, Set aside), each forwarded over loopback to the Daybook's internal surface.
export { createDaybookFeedbackModule } from './daybook-feedback.module.js';
export type { DaybookFeedbackModule } from './daybook-feedback.module.js';
