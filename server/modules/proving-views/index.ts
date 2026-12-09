/**
 * The proving-views lanes: the three temporary checks of the Cerberus tab's Proving face (bulletin compare, codex
 * review, shadow scoreboard), forwarded to shadow-connector. Only the module's factory is public; the routes files
 * are its internals. Consumer: `server/index.ts`.
 */
export { createProvingViewsModule } from './proving-views.module.js';
