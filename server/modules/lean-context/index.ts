// createLeanContextModule: used by the server entrypoint to register Lean context's hooks with the Claude runtime, subscribe to chat
// deletions and mount the authenticated reading route at `/api/lean-context`.
export { createLeanContextModule } from './lean-context.module.js';
// The four plain sentences a chat shows when Lean cannot serve it (the composer's chip draws the same ones).
export { DOWN_LINE, MODEL_LINE, REMOTE_LINE, UPSTREAM_LINE, upstreamLineFor } from './lean-context.lines.js';
// The service's client and its address: used by the analytics module's Lean context section to ask what each Lean chat's store set aside.
export { createLeanServiceClient } from './lean-context.client.js';
export type { LeanServiceClient } from './lean-context.client.js';
export { resolveServiceUrl } from './lean-context.config.js';
