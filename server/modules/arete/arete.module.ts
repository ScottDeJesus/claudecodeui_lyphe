import type { Router } from 'express';

import { WS_OPEN_STATE, connectedClients } from '@/modules/websocket/index.js';
import { sessionlessEnv } from '@/shared/child-env.js';
import { dispatcherBin } from '@/shared/dispatcher-command.js';
import type { DispatcherStoreWatch } from '@/shared/dispatcher-store-watch.service.js';
import { createPolledLane } from '@/shared/polled-lane.service.js';

import { readAreteState, type AretePicture, type AreteStateEvent } from './arete-state.service.js';
import { createAreteRouter } from './arete.routes.js';

/**
 * Arete's relay: the R&D relay's twin. It reads one document (`dispatcher arete show --json`), serves it as GET /api/arete
 * and the `arete_state` frame, and relays the station's writes as `dispatcher arete` verbs. It holds no state and decides
 * no word: the dispatcher owns her config, her runs, her tickets' standing and every refusal.
 *
 * The lane has no timer (no interval, no backstop): it reads when the store watch pokes its `arete` lane (a store write the
 * board gate lets through, a re-armed watch) and when a route here wrote.
 */

/** Wall-clock ceiling for one command. `arete go` opens a run and kicks the daemon before it answers. */
const COMMAND_TIMEOUT_MS = 30_000;

/** How long a read waits for this boot's first `arete show --json` before it is told "not read yet". */
const FIRST_READ_WAIT_MS = 5000;

export type AreteModule = { router: Router; start(): void; stop(): void };

/** `storeWatch` is the one watch the dispatcher's lanes share; the entrypoint builds and starts it before any lane. */
export function createAreteModule(storeWatch: DispatcherStoreWatch): AreteModule {
  const commands = { bin: dispatcherBin(), timeoutMs: COMMAND_TIMEOUT_MS, env: sessionlessEnv() };

  const broadcast = (frame: AreteStateEvent): void => {
    const message = JSON.stringify(frame);
    connectedClients.forEach((client) => {
      if (client.readyState === WS_OPEN_STATE) client.send(message);
    });
  };

  // Each distinct failure said once for the life of the process: a read that keeps failing would bury the journal.
  const said = new Set<string>();
  const logErrorOnce = (message: string): void => {
    if (said.has(message)) return;
    said.add(message);
    console.error(`[Arete] ${message}`);
  };

  const lane = createPolledLane<AretePicture, AreteStateEvent>({
    snapshot: () => readAreteState(commands),
    frame: (picture) => ({ kind: 'arete_state', ...picture, at: Date.now() }),
    // `generated_at` moves at every read, so compared whole the lane would speak after each one.
    serialize: (picture) => JSON.stringify({ ...picture, generated_at: undefined }),
    broadcast,
    // No timer: the store watch's pokes and this module's own writes are every change the picture can see.
    backstopMs: null,
    logError: logErrorOnce,
  });

  const router = createAreteRouter({
    commands,
    current: () => lane.whenLanded(FIRST_READ_WAIT_MS),
    poke: () => lane.poke(),
  });

  let detach: (() => void) | null = null;

  return {
    router,
    start: () => {
      // Attached before the first reading, so a write that lands during it is remembered as a poke.
      detach ??= storeWatch.attach('arete', () => lane.poke());
      lane.start();
    },
    stop: () => {
      detach?.();
      detach = null;
      lane.stop();
    },
  };
}
