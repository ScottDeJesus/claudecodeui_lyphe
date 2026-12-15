import type express from 'express';

import type { ShadowConnectorLane } from '@/shared/shadow-connector-lane.js';
import { createLaneRouter, patternRule } from '@/shared/shadow-connector-lane-router.js';
import type { LaneRoute, LaneRule } from '@/shared/shadow-connector-lane-router.js';

/** The prefix this lane serves, and the one shadow-connector serves the same surface under. */
const UPSTREAM_PREFIX = '/api/routes-usage';

// The usage read is one read of the connector's daily count table, priced at read.
const LANE_TIMEOUT_MS = 30_000;

/** The windows the connector answers for: the same three the panel offers, and nothing else reaches it. */
const RANGE_RULE: LaneRule = patternRule(/^(today|7d|30d)$/, 'one of today, 7d or 30d');

/**
 * THE ALLOWLIST: the one read of the surface. The surface is read-only, so the table holds one GET row; a
 * method-and-path pair that is not a row here never reaches shadow-connector: the lane answers its own 404.
 */
const ALLOWLIST: LaneRoute[] = [
  { method: 'get', route: '/usage', timeoutMs: LANE_TIMEOUT_MS, expect: 'json', body: 'none', query: { range: RANGE_RULE } },
];

/**
 * The routes-usage lane's routes. Auth is the mount's `authenticateToken`, in `server/index.ts`. The shared router
 * (`@/shared/shadow-connector-lane-router`) validates and answers: a bad range is the lane's 422, any other path its 404,
 * an upstream answer passes through with its status and JSON untouched (INV-8633 rule 5).
 *
 * Consumer: `routes-usage.module.ts`, which hands in the forwarder's `forward`.
 */
export function createRoutesUsageRouter(
  dependencies: Pick<ShadowConnectorLane, 'forward'>,
): express.Router {
  return createLaneRouter({
    lane: 'routes-usage',
    upstreamPrefix: UPSTREAM_PREFIX,
    pathRules: {},
    allowlist: ALLOWLIST,
    forward: dependencies.forward,
  });
}
