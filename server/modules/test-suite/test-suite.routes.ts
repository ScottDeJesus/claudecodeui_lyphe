import { Router, type Response } from 'express';

import { sendBadRequest } from '@/modules/kanban-dispatch/index.js';
import type { CaseWhole } from '@/shared/cases-door.js';

import { page, readPaging, readQuery, summarize } from './test-suite.query.js';
import type { SuiteReading, SuiteReadingHolder } from './test-suite.reading.js';

const STATUS_NOT_FOUND = 404;
const STATUS_BAD_GATEWAY = 502;

export type TestSuiteDoors = {
  reading: SuiteReadingHolder;
  /** One case whole (`cases show NAME --suite SUITE --json`): never held, read at each ask. */
  show(suite: string, name: string): Promise<CaseWhole>;
};

/**
 * GET / (the summary), GET /cases (a filtered page of the listed cases) and GET /case (one case whole). A value outside a
 * route's vocabulary is 400 naming the parameter; a reading or a show that did not answer is 502 with the door's sentence.
 */
export function createTestSuiteRouter(doors: TestSuiteDoors): Router {
  const router = Router();

  router.get('/', async (request, response) => {
    const fresh = request.query.fresh;
    if (fresh !== undefined && fresh !== '1') {
      sendBadRequest(response, 'the fresh parameter is 1 when it is given');
      return;
    }
    // He asked for a fresh reading: it is taken now, and no hint goes out, since only his page asked.
    if (fresh === '1') doors.reading.stale();
    const reading = await readingOrFault(doors, response);
    if (reading === null) return;
    response.json(summarize(reading));
  });

  router.get('/cases', async (request, response) => {
    const query = readQuery(request.query);
    if ('refused' in query) {
      sendBadRequest(response, query.refused);
      return;
    }
    const paging = readPaging(request.query);
    if ('refused' in paging) {
      sendBadRequest(response, paging.refused);
      return;
    }
    const reading = await readingOrFault(doors, response);
    if (reading === null) return;
    const { total, rows } = page(reading.cases, query, paging.offset, paging.limit);
    response.json({ at: reading.at, total, offset: paging.offset, rows });
  });

  router.get('/case', async (request, response) => {
    const { suite, name } = request.query;
    if (typeof suite !== 'string' || suite === '') {
      sendBadRequest(response, "the suite parameter names the case's suite, once");
      return;
    }
    if (typeof name !== 'string' || name === '') {
      sendBadRequest(response, "the name parameter names the case, once");
      return;
    }
    const reading = await readingOrFault(doors, response);
    if (reading === null) return;
    // Only a name the door itself listed ever reaches an argv: a pair that is no row of the reading runs nothing.
    if (!reading.cases.some((row) => row.suite === suite && row.name === name)) {
      response.status(STATUS_NOT_FOUND).json({ error: 'no case of that name stands in that suite' });
      return;
    }
    try {
      response.json(await doors.show(suite, name));
    } catch (error) {
      sendFault(response, error);
    }
  });

  return router;
}

/** The current reading, or null with a 502 already sent carrying the door's sentence. */
async function readingOrFault(doors: TestSuiteDoors, response: Response): Promise<SuiteReading | null> {
  try {
    return await doors.reading.current();
  } catch (error) {
    sendFault(response, error);
    return null;
  }
}

function sendFault(response: Response, error: unknown): void {
  response.status(STATUS_BAD_GATEWAY).json({ error: error instanceof Error ? error.message : String(error) });
}
