import path from 'node:path';

import type { Router } from 'express';

import type { defineSubagentTranscriptWatch } from '@/modules/providers/index.js';
import { WS_OPEN_STATE, connectedClients } from '@/modules/websocket/index.js';
import { createPolledLane } from '@/shared/polled-lane.service.js';
import { createSettledCall, SETTLE_MS } from '@/shared/settled-call.service.js';
import type { RelayAnswer, ResumeRunOrder } from '@/shared/relayed-press-types.js';
import type { SoulLaunchSnapshot, SoulLaunchStateEvent } from '@/shared/types.js';
import { dispatchSoulsStateDir, pacerHomeDir } from '@/shared/utils.js';

import { chainsRootBeside } from './chain-record.transport.js';
import { releaseCpuWait } from './cpu-wait.transport.js';
import { createDispatchSoulsRouter, isLaunchId } from './dispatch-souls.routes.js';
import { nextLaunchReadMs } from './launch-clock.service.js';
import { createLaunchWatch } from './launch-watch.service.js';
import { resumeChainOnHisWord } from './run-resume.service.js';
import { readSoulTranscript, soulRecordDirectory, type ClaudeTranscriptReader } from './soul-transcript.service.js';
import { snapshotLaunches } from './soul-launch.service.js';
import { announceSoulLaunchesChanged } from './soul-launch-changes.js';

/**
 * How long an ended launch stays on the lane after its receipt.
 *
 * Six hours and not the launcher's fortnight: a launch directory is kept for 14 days because a
 * conductor may still resume it, while this lane feeds the chat's pinned rows with a two-hour
 * dismissal window of its own. Long enough that a chat reopened after lunch still finds
 * the morning's dispatch pinned with its cost, short enough that the lane is never an archive.
 */
const LAUNCH_KEEP_S = 6 * 60 * 60;

/**
 * How long a read of the launches waits for this boot's first reading of the launch root: the dispatcher and roadmap
 * lanes' bound, so a reader of the house is owed an answer either way and is told "not read yet" past it.
 */
const FIRST_READ_WAIT_MS = 5000;

/**
 * What `createDispatchSoulsModule` hands the server entrypoint: the router to mount, the lane's and its watch's `start` and `stop`, and
 * `launches()`, the lane's picture behind `whenLanded` — the souls and chains sessions launched by hand. The lane's
 * reading is synchronous and seeded when it is built, so this answers at once; `null` is the shared lane's type, never
 * a case this lane meets. The entrypoint passes `launches` on to the companion's house
 * (`CompanionHouse.launches`), and `resumeRun(order)` after it (`CompanionHouse.resumeRun`): a chain resumed with his
 * rulings on his word, spoken or typed, through the plan-runner's own door with kaylee--press's record of it
 * (`run-resume.service.ts`) — this lane owns the runs on this server.
 */
export type DispatchSoulsModule = {
  router: Router;
  start(): void;
  stop(): void;
  launches(): Promise<SoulLaunchSnapshot[] | null>;
  resumeRun(order: ResumeRunOrder): Promise<RelayAnswer>;
};

/**
 * Builds the launcher-souls lane for the server entrypoint: the watch that pokes it, the frame, and the seed and
 * transcript routes behind it.
 *
 * The composition root is the only place here that reads the environment, names a path or touches
 * a socket; everything under it takes what it needs as an argument, which is what lets the whole
 * classification be proven against a fixture tree with no launcher in existence.
 *
 * The frame goes out over `connectedClients` — every open `/ws` socket — and not over the raw
 * `wss.clients` set, which would also deliver it to `/shell`, `/plugin-ws` and
 * `/desktop-notifications`, where it would be parsed and dropped, and on `/plugin-ws` handed to
 * third-party plugin frontends that have no business seeing it (`taskmaster.routes.ts:30-50`).
 */
/** The providers' transcript doors, handed in by the entrypoint: importing the providers barrel closed a runtime import loop. */
export type SoulTranscriptDoors = {
  watchSubagentTranscripts: typeof defineSubagentTranscriptWatch;
  readTranscript: ClaudeTranscriptReader;
};

export function createDispatchSoulsModule(transcripts: SoulTranscriptDoors): DispatchSoulsModule {
  const stateDir = dispatchSoulsStateDir();
  // Where a launch the runner is holding back for CPU keeps its marker: the pacer's own folder, beside the launch root's
  // parent (`pacerHomeDir` follows `PLAN_RUNNER_PACER_HOME`, as the pacer does), so a scratch state root has its own.
  const cpuWaitDir = path.join(pacerHomeDir(path.dirname(stateDir)), 'cpu-wait');
  // The subagent tail watches a soul's record directory by the rule its transcript route reads it by.
  transcripts.watchSubagentTranscripts({
    soulRecordDirectory: (launchId) => (isLaunchId(launchId) ? soulRecordDirectory(stateDir, launchId) : null),
  });

  const broadcast = (frame: SoulLaunchStateEvent): void => {
    const message = JSON.stringify(frame);
    connectedClients.forEach((client) => {
      if (client.readyState === WS_OPEN_STATE) client.send(message);
    });
    announceSoulLaunchesChanged();
  };

  /**
   * The lane's one door to the journal, and the one thing that bounds its volume. Everything under
   * this root reads again at every write the watch reports, so a fault that persists repeats — a broken
   * launch root would otherwise write thousands of identical lines and bury everything else in the
   * journal. Said once per distinct message, for the life of the process.
   */
  const said = new Set<string>();
  const logErrorOnce = (message: string): void => {
    if (said.has(message)) return;
    said.add(message);
    console.error(message);
  };

  /**
   * What the lane has learned of each launch's served model (launch id → the id its child's log
   * announced, `readServedModel`). It lives as long as the lane, so a log is read once per launch and
   * not at every reading; the walk empties it of the launches the lane has stopped carrying.
   */
  const servedModelByLaunchId = new Map<string, string>();

  const lane = createPolledLane<SoulLaunchSnapshot[], SoulLaunchStateEvent>({
    // Epoch SECONDS: every timestamp the launcher's Python wrote comes from `time.time()`, and a
    // millisecond clock compared against one of them makes every launch on the host read as
    // having started in 1970.
    snapshot: () =>
      snapshotLaunches(
        stateDir,
        Date.now() / 1000,
        LAUNCH_KEEP_S,
        (dir, message) => logErrorOnce(`[DispatchSouls] could not read launch directory ${dir}: ${message}`),
        servedModelByLaunchId,
        cpuWaitDir,
      ),
    frame: (launches) => ({ kind: 'soul_launch_state', launches, at: Date.now() }),
    broadcast,
    // No interval: the watch below pokes the lane, and the picture names the one change that will come unwritten.
    backstopMs: (launches) => nextLaunchReadMs(launches, Date.now() / 1000, LAUNCH_KEEP_S),
    logError: (message) => logErrorOnce(`[DispatchSouls] ${message}`),
  });

  const settle = createSettledCall({ run: () => lane.poke(), settleMs: SETTLE_MS });
  const watch = createLaunchWatch({
    soulsRoot: stateDir,
    chainsRoot: chainsRootBeside(stateDir),
    cpuWaitDir,
    modelKnown: (launchId) => servedModelByLaunchId.has(launchId),
    onMove: () => settle.request(),
    logError: (message) => logErrorOnce(`[DispatchSouls] ${message}`),
  });

  return {
    router: createDispatchSoulsRouter({
      current: () => lane.current(),
      transcript: (launchId) => readSoulTranscript(stateDir, launchId, transcripts.readTranscript),
      cpuRelease: (launchId) => releaseCpuWait(launchId),
    }),
    start: () => {
      lane.start();
      watch.start();
    },
    stop: () => {
      watch.stop();
      settle.cancel();
      lane.stop();
    },
    launches: () => lane.whenLanded(FIRST_READ_WAIT_MS),
    resumeRun: (order) => resumeChainOnHisWord(order, (line) => console.log(line)),
  };
}
