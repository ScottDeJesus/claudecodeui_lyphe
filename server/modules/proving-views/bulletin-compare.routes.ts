import type express from 'express';

import type { ShadowConnectorLane } from '@/shared/shadow-connector-lane.js';
import { LOWERCASE_UUID_RULE, createLaneRouter } from '@/shared/shadow-connector-lane-router.js';
import type { LaneImage, LaneRoute, LaneRule } from '@/shared/shadow-connector-lane-router.js';

/** The prefix shadow-connector serves the bulletin-compare surface under. */
const UPSTREAM_PREFIX = '/api/bulletin-compare';

/** Farmers' 230 rules took 7 to 8 s when measured; the bound leaves room for a slower day. */
const READ_TIMEOUT_MS = 30_000;

/** The five bytes every PDF begins with: a 2xx that does not is not a bulletin, whatever its Content-Type says. */
const PDF_SIGNATURE = Buffer.from('%PDF-', 'latin1');

/**
 * The bulletin's PDF. `no-store`, not the year's immutable cache the page images take: those are keyed by the
 * sha256 of their bytes, while this path names a bulletin ROW, so its URL does not pin the bytes it answers. The
 * view keeps the blob in memory while its bulletin is picked, which is all the caching it needs.
 */
const PDF: LaneImage = { contentType: 'application/pdf', noun: 'a PDF', signature: PDF_SIGNATURE, cacheControl: 'no-store' };

/** `cache-control`: the engine stamps `no-store` on its JSON; the lane's answers keep it. */
const PASSED_HEADERS = ['cache-control'] as const;

/** The id a path may carry: a bulletin row. */
const PATH_RULES: Record<string, LaneRule> = { bulletin: LOWERCASE_UUID_RULE };

/**
 * THE ALLOWLIST: three GET rows, the reads the view draws. The engine's `/ai-activated` is no row: the view does
 * not read it, so the lane answers its own 404 for it.
 */
const ALLOWLIST: LaneRoute[] = [
  { method: 'get', route: '/carriers', timeoutMs: READ_TIMEOUT_MS, expect: 'json', body: 'none' },
  {
    method: 'get',
    route: '/rules',
    timeoutMs: READ_TIMEOUT_MS,
    expect: 'json',
    body: 'none',
    query: { bulletin_id: LOWERCASE_UUID_RULE },
  },
  { method: 'get', route: '/pdf/:bulletin', timeoutMs: READ_TIMEOUT_MS, expect: 'bytes', body: 'none', image: PDF },
];

/**
 * The bulletin-compare lane's routes: this file declares the rows, the shared router validates, translates and
 * answers (a bad id the lane's 422, any other path its 404, an upstream answer through with its status and JSON
 * whole). Auth is the mount's `authenticateToken`. Consumer: `proving-views.module.ts`.
 */
export function createBulletinCompareRouter(
  dependencies: Pick<ShadowConnectorLane, 'forward'>,
): express.Router {
  return createLaneRouter({
    lane: 'bulletin-compare',
    upstreamPrefix: UPSTREAM_PREFIX,
    pathRules: PATH_RULES,
    allowlist: ALLOWLIST,
    forward: dependencies.forward,
    passHeaders: PASSED_HEADERS,
  });
}
