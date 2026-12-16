import express from 'express';

import type { LeanContextService } from './lean-context.service.js';

/**
 * `GET /api/lean-context/reading?provider=&model=&sessionId=`: what the composer's Lean chip draws. Parses the query, asks the
 * service, answers; `provider` and `model` are required, `sessionId` is optional (a chat that has no id yet has no figure).
 */
export function createLeanContextRouter(service: LeanContextService): express.Router {
  const router = express.Router();

  router.get('/reading', async (request, response) => {
    const provider = queryString(request.query.provider);
    const model = queryString(request.query.model);
    if (provider === null || model === null) {
      response.status(400).json({ error: 'provider and model are required' });
      return;
    }
    response.json(await service.reading({ provider, model, sessionId: queryString(request.query.sessionId) }));
  });

  return router;
}

function queryString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}
