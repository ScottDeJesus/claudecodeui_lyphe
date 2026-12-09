// createDispatcherModule: used by the server entrypoint to mount the authenticated dispatcher lane
// at `/api/dispatcher` — the poll behind the `dispatcher_state` frame (every plan this host holds),
// the relay for the dispatcher's own stop/resume/park/unpark/schedule, its next off-peak moment, the
// notification each plan or epic ending earns, and the prompt a plan owes the operator, raised on the plan's
// card in the Roadmap tab's In flight face and in the Runs widget and answered back through the dispatcher's own doors.
export { createDispatcherModule } from './dispatcher.module.js';
// DispatcherFollowupsDoors: the followups lane's doors the entrypoint hands `createDispatcherModule` (settle completions, file build gaps).
export type { DispatcherFollowupsDoors } from './dispatcher-followups.module.js';
// DispatcherPicture: used by the companion's house (`server/modules/companion/house.ts`), which names the
// lane's picture as the type of `CompanionHouse.dispatcher()`; the instance that answers it is `createDispatcherModule().picture`.
export type { DispatcherPicture } from './dispatcher-state.service.js';
// DispatcherCardText: used by the companion's house (`house.ts`, as `HouseText`) for what `createDispatcherModule().cardText`
// answers — a card's design text whole, or the dispatcher's own first line.
export type { DispatcherCardText } from './dispatcher-card-text.service.js';
// runDispatcherCommand, firstLine and their types: used by the board-dispatch module (`server/modules/kanban-dispatch/`), which
// runs `dispatcher card told|notes|applied|config` through the same subprocess transport the ask lane runs `dispatcher ask` with —
// argv only, stdin fed, the home directory as cwd, never a throw.
export { firstLine, runDispatcherCommand } from './dispatcher-ask.transport.js';
export type { CommandDependencies, DispatcherCommandResult } from './dispatcher-ask.transport.js';
// The status document read once, for a module that weighs a card's state where it shows it (Cerberus's fix pipeline, `server/modules/cerberus/fix/`).
export { readDispatcherState } from './dispatcher-state.service.js';
// runDispatcherVerb and its dependencies' type: used by the settings module (`server/modules/settings/pipeline-crew.ts`), which relays
// `dispatcher pipeline switch|picks --json` for Settings → Agents' Who picks the crew row through the same relay the plan verbs ride.
export { runDispatcherVerb } from './dispatcher-verb.service.js';
export type { DispatcherVerbDependencies } from './dispatcher-verb.service.js';
export type { DispatcherStateDependencies } from './dispatcher-state.service.js';
