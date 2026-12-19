import express from 'express';
import type { Router } from 'express';

import { sessionlessEnv } from '@/shared/child-env.js';
import { dispatcherBin } from '@/shared/dispatcher-command.js';
import type { DispatcherCommandDependencies } from '@/shared/dispatcher-command.js';
import { createShadowConnectorLane } from '@/shared/shadow-connector-lane.js';

import { createDaybookFeedbackActsRouter } from './daybook-feedback.acts.js';
import { createDaybookFeedbackRouter } from './daybook-feedback.routes.js';

/** The word the forwarder's log warning leads with for this lane: `[daybook-feedback] no usable internal secret …`. */
const LANE_LABEL = 'daybook-feedback';

/** The Daybook (Gina's app, `gina_app`) on this host, over loopback. Its internal surface sits under `/api/internal/feedback`. */
const DEFAULT_BASE_URL = 'http://127.0.0.1:8020';

/**
 * Where the Daybook keeps the secret its internal door compares. Read at call time by the shared forwarder and never
 * copied anywhere; this module only names the file.
 */
const DEFAULT_ENV_FILE = '/home/lyphe/.claude/gina/.internal.env';

/**
 * The Daybook's own folder: the path a Bug is filed for (so the ticket lands on Gina's board, the live board whose
 * folders hold it) and the repo a Feature's plan is added with.
 */
const DEFAULT_FOLDER = '/home/lyphe/.claude/gina';

/** One dispatcher command's ceiling: `bug file` and a roadmap add each write the store and answer one line. */
const COMMAND_TIMEOUT_MS = 60_000;

export type DaybookFeedbackModule = { router: Router };

/**
 * Builds the Daybook feedback lane for the server entrypoint: the three allowlisted rows of the Daybook's internal
 * feedback surface (the notes, one note, the feed), and in front of them the three acts that decide a note. The Daybook's
 * `/api/internal/` door is gated by the house's internal secret and the browser never holds it: this server already
 * authenticates the operator, so the lane is the one hop that holds it, as the scheduling-report lane does.
 *
 * No watcher, no timer, no cache of any answer, no model call. The feed is the only socket the lane keeps, one per
 * watching browser, closed with it. The acts' writes upstream go through the same forwarder.
 *
 * The environment is read HERE and nowhere below it: `DAYBOOK_URL`, `DAYBOOK_ENV_FILE`, `DAYBOOK_FOLDER`. The acts are
 * mounted before the rows so a POST to an act is answered by the act. Consumer: `server/index.ts`.
 */
export function createDaybookFeedbackModule(): DaybookFeedbackModule {
  const lane = createShadowConnectorLane({
    baseUrl: process.env.DAYBOOK_URL || DEFAULT_BASE_URL,
    envFile: process.env.DAYBOOK_ENV_FILE || DEFAULT_ENV_FILE,
    label: LANE_LABEL,
  });
  const commands: DispatcherCommandDependencies = {
    bin: dispatcherBin(),
    timeoutMs: COMMAND_TIMEOUT_MS,
    // The child's environment: the server's own, minus the names that say whose Claude session a command runs in.
    env: sessionlessEnv(),
  };

  const router = express.Router();
  router.use(
    createDaybookFeedbackActsRouter({
      forward: (request) => lane.forward(request),
      folder: process.env.DAYBOOK_FOLDER || DEFAULT_FOLDER,
      commands,
    }),
  );
  router.use(createDaybookFeedbackRouter({ forward: (request) => lane.forward(request), stream: (request) => lane.stream(request) }));
  return { router };
}
