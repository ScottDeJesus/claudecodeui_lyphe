import os from 'node:os';
import path from 'node:path';

import type { Router } from 'express';

import { createLeanServiceClient, resolveServiceUrl } from '@/modules/lean-context/index.js';

import { dispatcherBin } from '../../shared/dispatcher-command.js';

import { createAnalyticsRouter } from './analytics.routes.js';
import { createAnalyticsService } from './analytics.service.js';
import { createAnalyticsReaders } from './sections/index.js';

/**
 * The house's Code Mode verb, unless the operator moved it. Read here and nowhere below: every reader
 * is handed the path it runs, so a probe pointing `CODE_MODE_BIN` at a scratch verb moves the whole
 * area at once.
 */
const DEFAULT_CODE_MODE_BIN = path.join(os.homedir(), '.claude', 'scripts', 'code-mode');

/** The house's web-walk command (its \`reading\` verb), read here for the same reason, through \`WEB_WALK_BIN\`. */
const DEFAULT_WEB_WALK_BIN = path.join(os.homedir(), '.claude', 'scripts', 'web-walk');

/** The house's heal-repeats command (its `reading` verb), read here for the same reason, through `HEAL_REPEATS_BIN`. */
const DEFAULT_HEAL_REPEATS_BIN = path.join(os.homedir(), '.claude', 'scripts', 'heal-repeats');

/** The house's soul-scorecard verb (the Soul scorecard section), through `SOUL_SCORECARD_BIN`. */
const DEFAULT_SOUL_SCORECARD_BIN = path.join(os.homedir(), '.claude', 'scripts', 'soul-scorecard');

/** The house's skill-usage verb (the Skill and guard usage section), through `SKILL_USAGE_BIN`. */
const DEFAULT_SKILL_USAGE_BIN = path.join(os.homedir(), '.claude', 'scripts', 'skill-usage');

/** The house's prompt-cache verb (the Prompt cache section), through `PROMPT_CACHE_BIN`. */
const DEFAULT_PROMPT_CACHE_BIN = path.join(os.homedir(), '.claude', 'scripts', 'prompt-cache');

/** The house's saving-mode verb (the Usage-saving mode section), through `SAVING_MODE_BIN`. */
const DEFAULT_SAVING_MODE_BIN = path.join(os.homedir(), '.claude', 'scripts', 'saving-mode');

/** The house's lean-turns verb (the Lean context section's cost comparison), through `LEAN_TURNS_BIN`. */
const DEFAULT_LEAN_TURNS_BIN = path.join(os.homedir(), '.claude', 'scripts', 'lean-turns');

/** `~` expanded here, because `execFile` does not know the tilde and a path it cannot resolve never answers. */
function expandHome(value: string): string {
  if (value === '~') return os.homedir();
  return value.startsWith('~/') ? path.join(os.homedir(), value.slice(2)) : value;
}

export type AnalyticsModule = { router: Router };

/**
 * The Analytics area's composition root. Built inline by `server/index.ts` and mounted at
 * `/api/analytics` behind `authenticateToken`; it holds no timer and no socket.
 */
export function createAnalyticsModule(): AnalyticsModule {
  const codeModeBin = expandHome(process.env.CODE_MODE_BIN || DEFAULT_CODE_MODE_BIN);
  const webWalkBin = expandHome(process.env.WEB_WALK_BIN || DEFAULT_WEB_WALK_BIN);
  const healRepeatsBin = expandHome(process.env.HEAL_REPEATS_BIN || DEFAULT_HEAL_REPEATS_BIN);
  const scorecardBin = expandHome(process.env.SOUL_SCORECARD_BIN || DEFAULT_SOUL_SCORECARD_BIN);
  const usageBin = expandHome(process.env.SKILL_USAGE_BIN || DEFAULT_SKILL_USAGE_BIN);
  const promptCacheBin = expandHome(process.env.PROMPT_CACHE_BIN || DEFAULT_PROMPT_CACHE_BIN);
  const savingModeBin = expandHome(process.env.SAVING_MODE_BIN || DEFAULT_SAVING_MODE_BIN);
  const leanTurnsBin = expandHome(process.env.LEAN_TURNS_BIN || DEFAULT_LEAN_TURNS_BIN);
  // The Lean service at the address the Lean module reads (`LEAN_CONTEXT_ADDR`), asked only what a Lean chat's store set aside.
  const leanClient = createLeanServiceClient(resolveServiceUrl(process.env.LEAN_CONTEXT_ADDR));
  // The dispatcher's entry point comes through its own door, the one place that knows it (`DISPATCHER_BIN` moves it).
  const service = createAnalyticsService(createAnalyticsReaders({
    codeModeBin, webWalkBin, healRepeatsBin, dispatcherBin: dispatcherBin(), scorecardBin, usageBin, promptCacheBin, savingModeBin, leanTurnsBin, leanClient,
  }));
  return { router: createAnalyticsRouter(service) };
}
