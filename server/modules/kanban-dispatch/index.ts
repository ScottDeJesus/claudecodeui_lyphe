// createKanbanDispatchModule: used by the server entrypoint, which mounts its router at `/api/kanban-dispatch` behind
// `authenticateToken` (the card-walk settings, relayed to `dispatcher card config`) and starts it after `listen`: the board
// tells the dispatcher what a person did to a card of a self-running board (`dispatcher card told`), and applies the notes the
// dispatcher's card walks owe the board (`dispatcher card notes`, then `dispatcher card applied`).
export { createKanbanDispatchModule } from './kanban-dispatch.module.js';
export type { KanbanDispatchModule } from './kanban-dispatch.module.js';
// The ticket door: used by Cerberus's fix pipeline (`server/modules/cerberus/fix/`), which files a check its diagnosis sized a change,
// suggests a feature-size one, clears a ticket when its check is green again, withdraws one it takes up again, and reads its own tickets
// and proposals back (`dispatcher bug file` / `bug propose` / `bug cleared` / `bug close` / `bug list` / `bug proposals`).
export { clearTicket, closeTicket, detectorProposals, detectorTickets, fileTicket, proposeFeature } from './kanban-dispatch.door.js';
export type { TicketDetector, TicketFiling, TicketPriority } from './kanban-dispatch.door.js';
// The one dispatcher-verb relay the hunt routes use, shared with the R&D relay (`server/modules/rnd/`): a refusal answers 409
// with the dispatcher's own sentence, a fault 502.
export { bodyOf, isArgText, relayJson, relayLine, routeId, runVerb, sendBadRequest } from './kanban-dispatch.verb.js';
export { readProposals } from './kanban-dispatch.proposals-read.js';
export type { DetectorProposal, DetectorTicket, FeatureKind, FeatureProposal } from './kanban-dispatch.door.js';
