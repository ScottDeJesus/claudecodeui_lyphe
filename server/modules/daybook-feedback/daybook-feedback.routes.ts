import type express from 'express';

import type { ShadowConnectorLane } from '@/shared/shadow-connector-lane.js';
import { createLaneRouter, patternRule } from '@/shared/shadow-connector-lane-router.js';
import type { LaneRoute, LaneRule } from '@/shared/shadow-connector-lane-router.js';

/** The prefix this lane serves is `/api/daybook-feedback`; the Daybook (:8020) serves the same surface under this one. */
export const UPSTREAM_PREFIX = '/api/internal/feedback';

// A read is one query of a small table; room for a slow database, no more.
const READ_TIMEOUT_MS = 30_000;
// A stream's bound is its connect; the Daybook answers the feed at once (`: connected`), and once it is open nothing
// bounds it: its own keepalive comment is what tells a dead stream from a quiet one.
const STREAM_CONNECT_TIMEOUT_MS = 10_000;

/** A note's id: the Daybook's identity column, a whole number. At most 10 digits keeps it far inside a bigint and never a path segment; no leading zero, because the Daybook reads `020` as note 20 and the acts' idempotency keys are built from the id as written. */
// Consumers: this file's table and the acts' own id check (`daybook-feedback.acts.ts`), so the two doors hold one rule.
export const NOTE_ID_RULE: LaneRule = patternRule(/^(?!0)\d{1,10}$/, 'a whole number of at most 10 digits, with no leading zero');

const PATH_RULES: Record<string, LaneRule> = { id: NOTE_ID_RULE };

/** The two lists the Daybook offers: the notes still waiting, or every note with what became of it. */
const STATE_RULE: LaneRule = patternRule(/^(?:waiting|all)$/, 'waiting or all');

/**
 * THE ALLOWLIST: the three reads of the Daybook's feedback surface, GET only. The writes this lane makes are the
 * acts' (`daybook-feedback.acts.ts`), which go through the forwarder directly and are not rows here: a method-and-path
 * pair that is not a row never reaches the Daybook, the lane answers its own 404.
 */
const ALLOWLIST: LaneRoute[] = [
  { method: 'get', route: '/notes', timeoutMs: READ_TIMEOUT_MS, expect: 'json', body: 'none', query: { state: STATE_RULE } },
  { method: 'get', route: '/notes/:id', timeoutMs: READ_TIMEOUT_MS, expect: 'json', body: 'none' },
  { method: 'get', route: '/feed', timeoutMs: STREAM_CONNECT_TIMEOUT_MS, expect: 'stream', body: 'none' },
];

/**
 * The Daybook feedback lane's rows. Auth is the mount's `authenticateToken`, in `server/index.ts`; an `EventSource`
 * carries the token as `?token=`, which the mount reads and this lane never forwards (it is no row's query key).
 * The shared router (`@/shared/shadow-connector-lane-router`) validates, translates and answers.
 *
 * Consumer: `daybook-feedback.module.ts`, which hands in the forwarder's `forward` and `stream`.
 */
export function createDaybookFeedbackRouter(
  dependencies: Pick<ShadowConnectorLane, 'forward' | 'stream'>,
): express.Router {
  return createLaneRouter({
    lane: 'daybook-feedback',
    upstreamPrefix: UPSTREAM_PREFIX,
    pathRules: PATH_RULES,
    allowlist: ALLOWLIST,
    forward: dependencies.forward,
    stream: dependencies.stream,
  });
}
