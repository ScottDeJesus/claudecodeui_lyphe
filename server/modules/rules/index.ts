// createRulesModule: used by the server entrypoint to mount the authenticated Rules lane at `/api/rules` — the written rules of
// the three shelves, the doc store's rule rows and the hook manifest, with the two removals and their `rules_changed` hint.
export { createRulesModule } from './rules.module.js';
