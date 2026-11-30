import express from 'express';
import type { Request, Response, Router } from 'express';

import type { CerberusReadInputs } from '@/shared/cerberus-types.js';
import { asyncHandler, readPathParam } from '@/shared/utils.js';

import { readCheckKey, readUsername } from '../route-input.js';

import { closeProblem, restartProblem } from './fix-restart.js';
import { sweepFixes } from './fix-sweep.js';
import { fixView } from './fix-view.js';

/**
 * The fix pipeline's four routes, mounted at the end of `createCerberusRouter` (so at `/api/cerberus`, behind the
 * user token): `GET /fix` answers `CerberusFixView`; `POST /fix/sweep` answers `CerberusFixSweep` (`fix-sweep.ts`);
 * `POST /fix/:node/:service/:check/restart` answers `{ did }`;
 * `POST /fix/:node/:service/:check/close` answers 204.
 */
export function createFixRouter(readInputs: () => CerberusReadInputs): Router {
  const router = express.Router();

  router.get(
    '/fix',
    asyncHandler(async (_request: Request, response: Response) => {
      response.json(await fixView(readInputs()));
    })
  );

  router.post(
    '/fix/sweep',
    asyncHandler(async (request: Request, response: Response) => {
      const view = await fixView(readInputs());
      response.json(await sweepFixes(view.problems, readUsername(request), readInputs));
    })
  );

  router.post(
    '/fix/:node/:service/:check/restart',
    asyncHandler(async (request: Request, response: Response) => {
      const node = readPathParam(request.params.node, 'node');
      const did = await restartProblem(node, readCheckKey(request), readUsername(request), readInputs);
      response.json({ did });
    })
  );

  router.post(
    '/fix/:node/:service/:check/close',
    asyncHandler(async (request: Request, response: Response) => {
      await closeProblem(readPathParam(request.params.node, 'node'), readCheckKey(request), readUsername(request));
      response.status(204).end();
    })
  );

  return router;
}
