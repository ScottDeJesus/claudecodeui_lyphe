import type { Router } from 'express';

import { broadcastToAll } from '@/modules/websocket/index.js';
import { sessionlessEnv } from '@/shared/child-env.js';
import { casesBin, readCaseWhole, readCasesList, type CaseWhole } from '@/shared/cases-door.js';
import { readCasesStats } from '@/shared/cases-stats.js';
import { readDispatcherJson } from '@/shared/dispatcher-command.js';
import type { DispatcherStoreWatch } from '@/shared/dispatcher-store-watch.service.js';
import { createPacedHint } from '@/shared/index.js';

import { createSuiteReading, type SuiteReading, type SuiteStatsPart } from './test-suite.reading.js';
import { createTestSuiteRouter } from './test-suite.routes.js';

/**
 * The test suite's relay: the house's regression cases as one held reading of the cases door (`cases list --json` and
 * `cases stats --days 30 --json`), served as GET /api/test-suite, /cases and /case, and the `test_suite_changed` hint.
 *
 * Told, never polling: the store watch pokes the cases lane on every store write (a case run among them), which marks the
 * reading stale and tells the paced hint; the reading is taken again only when a page asks for it. The module arms no
 * interval and no backstop: the paced hint's one pending send, which exists only after a write, is its only timer.
 */

/** Wall-clock ceiling for one door command: the list is about 1.2 s and the stats about 2.3 s on the live host. */
const CASES_TIMEOUT_MS = 60_000;
const MIB = 1024 * 1024;
/** The list is 9.05 MB at 5,910 cases (about 1.5 KB a case): room to grow several times over. */
const LIST_MAX_BUFFER = 64 * MIB;
const STATS_MAX_BUFFER = 4 * MIB;
const SHOW_MAX_BUFFER = 4 * MIB;
/** The days the stats part covers. */
const TEST_SUITE_DAYS = 30;
/** At most one `test_suite_changed` frame per gap: a night sweep writes thousands of runs, the pages read again once. */
const TEST_SUITE_HINT_GAP_MS = 10_000;

const LIST_ARGV = ['list', '--json'];
const STATS_ARGV = ['stats', '--days', String(TEST_SUITE_DAYS), '--json'];

type CasesCommands = Parameters<typeof readDispatcherJson>[1];

export type TestSuiteModule = { router: Router; start(): void; stop(): void };

/** `storeWatch` is the one watch the dispatcher's lanes share; the entrypoint builds and starts it before any lane. */
export function createTestSuiteModule(storeWatch: DispatcherStoreWatch): TestSuiteModule {
  const commands: CasesCommands = { bin: casesBin(), timeoutMs: CASES_TIMEOUT_MS, env: sessionlessEnv(), door: 'cases' };
  const reading = createSuiteReading(() => readSuite(commands));
  const hint = createPacedHint({ kind: 'test_suite_changed', minGapMs: TEST_SUITE_HINT_GAP_MS, send: broadcastToAll });
  const router = createTestSuiteRouter({ reading, show: (suite, name) => showCase(commands, suite, name) });

  let detach: (() => void) | null = null;

  return {
    router,
    start: () => {
      detach ??= storeWatch.attach('cases', () => {
        reading.stale();
        hint.tell();
      });
    },
    stop: () => {
      detach?.();
      detach = null;
      hint.stop();
    },
  };
}

/** The list and the stats side by side. A list that does not answer fails the reading; stats that do not answer are their part's own failure. */
async function readSuite(commands: CasesCommands): Promise<SuiteReading> {
  const [list, stats] = await Promise.allSettled([
    readDispatcherJson(LIST_ARGV, commands, LIST_MAX_BUFFER),
    readDispatcherJson(STATS_ARGV, commands, STATS_MAX_BUFFER),
  ]);
  if (list.status === 'rejected') throw list.reason;
  const cases = readCasesList(list.value, `cases ${LIST_ARGV.join(' ')}`);
  const statsPart = stats.status === 'fulfilled' ? readStatsPart(stats.value) : { ok: false as const, error: messageOf(stats.reason) };
  return { at: Date.now(), cases, stats: statsPart };
}

function readStatsPart(body: unknown): SuiteStatsPart {
  try {
    return { ok: true, value: readCasesStats(body, `cases ${STATS_ARGV.join(' ')}`) };
  } catch (error) {
    return { ok: false, error: messageOf(error) };
  }
}

async function showCase(commands: CasesCommands, suite: string, name: string): Promise<CaseWhole> {
  const argv = ['show', name, '--suite', suite, '--json'];
  return readCaseWhole(await readDispatcherJson(argv, commands, SHOW_MAX_BUFFER), `cases ${argv.join(' ')}`);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
