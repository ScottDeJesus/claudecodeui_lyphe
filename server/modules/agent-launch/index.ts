// createAgentLaunchModule: used by the server entrypoint to mount the authenticated agent-launch
// lane at `/api/agent-launch` — the launch table's census, and the doors that pin a row or change
// the defaults through its CLI.
export { createAgentLaunchModule } from './agent-launch.module.js';
// resolveLaunchRow: one row's model and effort as a launch reads them (`launch-table resolve <name> --side claude`) — the R&D
// relay's spike chat (`rnd.spike`, `server/modules/rnd/rnd.module.ts`) and Cerberus's diagnoser (`diagnoser`, `diagnosis-launch.ts`).
export { resolveLaunchRow } from './agent-launch.module.js';
