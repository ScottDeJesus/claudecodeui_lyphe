import type express from 'express';

import type { ShadowConnectorLane } from '@/shared/shadow-connector-lane.js';
import { LOWERCASE_UUID_RULE, createLaneRouter } from '@/shared/shadow-connector-lane-router.js';
import type { LaneRoute, LaneRule } from '@/shared/shadow-connector-lane-router.js';

/** The prefix shadow-connector serves the machine's shadow estimates under. */
const UPSTREAM_PREFIX = '/api/estimator/v2/shadow';

/** The scoreboard read took 20 to 23 s when measured: the bound leaves it room a plain read does not need. */
const SCOREBOARD_TIMEOUT_MS = 90_000;
const READ_TIMEOUT_MS = 30_000;

/** The id a path may carry: a job. */
const PATH_RULES: Record<string, LaneRule> = { job: LOWERCASE_UUID_RULE };

/** THE ALLOWLIST: two GET rows. No upstream header is passed: the view reads none. */
const ALLOWLIST: LaneRoute[] = [
  { method: 'get', route: '/scoreboard', timeoutMs: SCOREBOARD_TIMEOUT_MS, expect: 'json', body: 'none' },
  { method: 'get', route: '/job/:job', timeoutMs: READ_TIMEOUT_MS, expect: 'json', body: 'none' },
];

/**
 * The shadow-scoreboard lane's routes, answered by the shared router. Auth is the mount's `authenticateToken`.
 * Consumer: `proving-views.module.ts`.
 */
export function createShadowScoreboardRouter(
  dependencies: Pick<ShadowConnectorLane, 'forward'>,
): express.Router {
  return createLaneRouter({
    lane: 'shadow-scoreboard',
    upstreamPrefix: UPSTREAM_PREFIX,
    pathRules: PATH_RULES,
    allowlist: ALLOWLIST,
    forward: dependencies.forward,
  });
}
