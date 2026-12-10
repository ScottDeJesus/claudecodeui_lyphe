import express from 'express';
import type { Router } from 'express';

import { createShadowConnectorLane } from '@/shared/shadow-connector-lane.js';
import type { ShadowConnectorLane } from '@/shared/shadow-connector-lane.js';

import { createBulletinCompareRouter } from './bulletin-compare.routes.js';
import { createCodexReviewRouter } from './codex-review.routes.js';
import { createShadowScoreboardRouter } from './shadow-scoreboard.routes.js';

/**
 * The word each lane's forwarder log warning leads with: `[proving-codex-review] no usable internal secret …`.
 * One per lane, so the three lanes' journal lines never read alike (INV-8633, rule 3).
 */
const LANE_LABELS = {
  bulletinCompare: 'proving-bulletin-compare',
  codexReview: 'proving-codex-review',
  shadowScoreboard: 'proving-shadow-scoreboard',
} as const;

/** shadow-connector on this host, over loopback. */
const DEFAULT_BASE_URL = 'http://127.0.0.1:8001';

/**
 * Where shadow-connector keeps the secret its gate compares. Read at call time by the shared forwarder and
 * never copied anywhere (a copy is a second home that drifts on rotation); this module only names the file.
 */
const DEFAULT_ENV_FILE = '/opt/shadow-connector/.env';

export type ProvingViewsModule = { router: Router };

/**
 * Builds the three proving lanes for the server entrypoint and carries them on one router:
 *  - `/bulletin-compare` → shadow-connector's `/api/bulletin-compare` (the carriers, a bulletin's rules, its PDF);
 *  - `/codex-review` → `/api/codex-curate` (the review queue, and the one write: a rule's curation);
 *  - `/shadow-scoreboard` → `/api/estimator/v2/shadow` (the scoreboard, one job's drilldown).
 * Seven allowlisted rows in all; anything else under any of the three is that lane's own 404.
 *
 * No watcher, no timer, no cache of any answer, no model call: each forwarder forwards per request.
 *
 * The environment is read HERE and nowhere below it, so a caller that sets `SHADOW_CONNECTOR_URL` or
 * `SHADOW_CONNECTOR_ENV_FILE` before calling this proves the lanes against a scratch engine or an empty env file.
 * Consumer: `server/index.ts`, which mounts the router at `/api/proving-views` behind `authenticateToken`.
 */
export function createProvingViewsModule(): ProvingViewsModule {
  const baseUrl = process.env.SHADOW_CONNECTOR_URL || DEFAULT_BASE_URL;
  const envFile = process.env.SHADOW_CONNECTOR_ENV_FILE || DEFAULT_ENV_FILE;
  const forwardOf = (label: string): Pick<ShadowConnectorLane, 'forward'> => {
    const lane = createShadowConnectorLane({ baseUrl, envFile, label });
    return { forward: (request) => lane.forward(request) };
  };

  const router = express.Router();
  router.use('/bulletin-compare', createBulletinCompareRouter(forwardOf(LANE_LABELS.bulletinCompare)));
  router.use('/codex-review', createCodexReviewRouter(forwardOf(LANE_LABELS.codexReview)));
  router.use('/shadow-scoreboard', createShadowScoreboardRouter(forwardOf(LANE_LABELS.shadowScoreboard)));
  return { router };
}
