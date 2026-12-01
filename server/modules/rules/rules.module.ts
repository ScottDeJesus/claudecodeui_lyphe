import type { Router } from 'express';

import { broadcastToAll } from '@/modules/websocket/index.js';
import { createPacedHint } from '@/shared/index.js';

import { listDocstoreRules, readDocstoreRule, retireDocstoreRule } from './docstore-rules.service.js';
import { readHookLinks } from './hook-links.service.js';
import { readHookRows } from './hooks-read.service.js';
import { createRulesRouter } from './rules.routes.js';
import { readWrittenRules, removeWrittenRule } from './written-rules.service.js';

/** Two removals inside this gap reach the screens as one `rules_changed` frame and one trailing one. */
const RULES_HINT_GAP_MS = 500;

/**
 * The Rules lane, composed: the three readers, the hook-to-rule links and the two removals behind one thin router, and the paced `rules_changed` hint
 * a removal tells. Nothing here runs on a cadence: every read happens when a screen asks, so there is no start() and no stop(),
 * and the entrypoint mounts it inline beside the schedules lane.
 */
export function createRulesModule(): Router {
  const hint = createPacedHint({ kind: 'rules_changed', minGapMs: RULES_HINT_GAP_MS, send: broadcastToAll });

  return createRulesRouter({
    readWrittenRules,
    removeWrittenRule,
    listDocstoreRules,
    readDocstoreRule,
    retireDocstoreRule,
    readHookRows,
    readHookLinks,
    tellRulesChanged: () => hint.tell(),
  });
}
