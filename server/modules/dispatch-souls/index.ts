// createDispatchSoulsModule: used by the server entrypoint to mount the authenticated
// dispatch-souls lane at `/api/dispatch-souls` — the poll behind the `soul_launch_state` frame,
// which is what puts a pin among the chat's pinned rows for every hand a session launched by hand.
export { createDispatchSoulsModule } from './dispatch-souls.module.js';
export type { SoulTranscriptDoors } from './dispatch-souls.module.js';
// listRunningLaunchers: used by the providers module's running-sessions answer, which lights the
// sidebar's purple dot for a conversation whose soul or chain it launched BY HAND is still out — a
// process that never appears in the conversation's own transcript. The dispatcher's own work for a
// plan the chat started lights nothing.
export { listRunningLaunchers } from './running-launchers.service.js';
export type { RunningLauncher } from './running-launchers.service.js';
// isDispatcherWork, readDispatcherChainLaunchIds: used by the providers module's chat-list reader
// (`session-soul-launches.service.ts`), which names the launches a chat's stamp points at and must
// leave out the ones that are the dispatcher's epic work — the stamp is the chat the epic was
// started from, so it cannot tell them from the chat's own.
export { isDispatcherWork, readDispatcherChainLaunchIds } from './dispatcher-work.service.js';
// readChainRun, readSoulRun, readChainsHoldingLaunches, readRunDocument and readSoulTranscript: used by the companion's
// run reads (`eyes/run-*.ts`), which tell Kaylee what a run did from its own record: a chain's status, stages, report
// (cost line cut), paths and walker tail, a soul's state and result path, which chain holds a chat's launch, a run's
// result or review file, and a soul alone's transcript for the `log` scope. All read the launcher's files and write none.
export { readRunDocument } from './run-document.service.js';
export { readChainRun, readChainsHoldingLaunches, readSoulRun } from './run-reads.service.js';
export type { ChainRun, ChainRunStage, SoulRun } from './run-reads.service.js';
export { readSoulTranscript } from './soul-transcript.service.js';

// onSoulLaunchesChanged: used by the providers module's running-sessions lane, which reads again when a launcher soul starts or
// ends, because a hand-dispatched soul is what lights its chat's subagent dot.
export { onSoulLaunchesChanged } from './soul-launch-changes.js';
