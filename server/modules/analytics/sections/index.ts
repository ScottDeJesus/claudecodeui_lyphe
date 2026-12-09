import { createCodeModeReader } from './code-mode.js';
import { createPromptCacheReader } from './prompt-cache.js';
import { createRepeatsReader } from './repeats.js';
import { createRndReader } from './rnd.js';
import { createScorecardReader } from './scorecard.js';
import { createUsageReader } from './usage.js';
import { createWebWalkReader } from './web-walk.js';

/** One section's reader: the section's data for the last `days` days, or a throw whose message is the sentence. */
export type AnalyticsReader = (days: number) => Promise<unknown>;
export type AnalyticsReaders = Record<string, AnalyticsReader>;

/** What the readers are handed, resolved once by the composition root. */
export type AnalyticsSources = {
  codeModeBin: string;
  webWalkBin: string;
  healRepeatsBin: string;
  dispatcherBin: string;
  scorecardBin: string;
  usageBin: string;
  promptCacheBin: string;
};

/**
 * The reader table: one row per section, keyed by the id the screen's registry uses. A later section
 * adds a file beside `code-mode.ts` whose reader calls its owning module's door, and its row here;
 * the service and the routes need no change.
 */
export function createAnalyticsReaders({ codeModeBin, webWalkBin, healRepeatsBin, dispatcherBin, scorecardBin, usageBin, promptCacheBin }: AnalyticsSources): AnalyticsReaders {
  return {
    'code-mode': createCodeModeReader(codeModeBin),
    'web-walk': createWebWalkReader(webWalkBin),
    repeats: createRepeatsReader(healRepeatsBin),
    rnd: createRndReader(dispatcherBin),
    'soul-scorecard': createScorecardReader(scorecardBin),
    'skill-usage': createUsageReader(usageBin),
    'prompt-cache': createPromptCacheReader(promptCacheBin),
  };
}
