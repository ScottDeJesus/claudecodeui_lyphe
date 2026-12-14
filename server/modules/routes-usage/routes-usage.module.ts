import type { Router } from 'express';

import { createShadowConnectorLane } from '@/shared/shadow-connector-lane.js';

import { createRoutesUsageRouter } from './routes-usage.routes.js';

/** The word the forwarder's log warning leads with for this lane: `[routes-usage] no usable internal secret …`. */
const LANE_LABEL = 'routes-usage';

const DEFAULT_BASE_URL = 'http://127.0.0.1:8001';
const DEFAULT_ENV_FILE = '/opt/shadow-connector/.env';

export type RoutesUsageModule = { router: Router };

/**
 * The lane to shadow-connector's /api/routes-usage: what Google Routes cost the account, by day, caller and process, and
 * how many drive times were answered from ones already bought. That surface is internal-caller gated, so this one hop
 * holds the secret, read from shadow-connector's own env file at call time (INV-8633); the browser never does.
 *
 * SHADOW_CONNECTOR_URL and SHADOW_CONNECTOR_ENV_FILE are read here and nowhere else for this lane, so a scratch engine
 * is proven by setting them before createRoutesUsageModule(). Consumer: server/index.ts, mounted behind authenticateToken.
 */
export function createRoutesUsageModule(): RoutesUsageModule {
  const lane = createShadowConnectorLane({
    baseUrl: process.env.SHADOW_CONNECTOR_URL || DEFAULT_BASE_URL,
    envFile: process.env.SHADOW_CONNECTOR_ENV_FILE || DEFAULT_ENV_FILE,
    label: LANE_LABEL,
  });

  return {
    router: createRoutesUsageRouter({ forward: (request) => lane.forward(request) }),
  };
}
