import type express from 'express';

import type { ShadowConnectorLane } from '@/shared/shadow-connector-lane.js';
import { createLaneRouter } from '@/shared/shadow-connector-lane-router.js';
import type { LaneRoute } from '@/shared/shadow-connector-lane-router.js';

/** The prefix shadow-connector serves the codex curation surface under. */
const UPSTREAM_PREFIX = '/api/codex-curate';

const READ_TIMEOUT_MS = 30_000;

/** `cache-control`: the engine stamps `no-store` on every answer and every refusal; the lane's answers keep it. */
const PASSED_HEADERS = ['cache-control'] as const;

/**
 * THE ALLOWLIST: the queue, and the one write of the three proving lanes. `/curate` is a MONEY PATH: every flip it
 * commits announces `codex.rule_curated` and the bill derivation re-prices on it. The row forwards the operator's
 * `{ rule_id, action }` whole; the engine owns its checks (a rule id that is no rule is its 404
 * `codex_curate_not_found`, an unknown action its 422). No path carries an id, so no path rule.
 */
const ALLOWLIST: LaneRoute[] = [
  { method: 'get', route: '/queue', timeoutMs: READ_TIMEOUT_MS, expect: 'json', body: 'none' },
  { method: 'post', route: '/curate', timeoutMs: READ_TIMEOUT_MS, expect: 'json', body: 'object' },
];

/**
 * The codex-review lane's routes, answered by the shared router. Auth is the mount's `authenticateToken`.
 * Consumer: `proving-views.module.ts`.
 */
export function createCodexReviewRouter(
  dependencies: Pick<ShadowConnectorLane, 'forward'>,
): express.Router {
  return createLaneRouter({
    lane: 'codex-review',
    upstreamPrefix: UPSTREAM_PREFIX,
    pathRules: {},
    allowlist: ALLOWLIST,
    forward: dependencies.forward,
    passHeaders: PASSED_HEADERS,
  });
}
