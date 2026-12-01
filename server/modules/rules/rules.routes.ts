import express, { type NextFunction, type Request, type Response } from 'express';

import type { RuleSourceId } from '@/shared/rules-types.js';
import { AppError } from '@/shared/utils.js';

// Imported from its own home, as the memory lane imports MemoryRefusal: this file catches the class.
import { DocstoreDoorError } from './docstore-rules.service.js';
import type { listDocstoreRules, readDocstoreRule, retireDocstoreRule } from './docstore-rules.service.js';
import type { readHookLinks } from './hook-links.service.js';
import type { readHookRows } from './hooks-read.service.js';
import { RULE_SOURCE_IDS } from './written-rules.service.js';
import type { readWrittenRules, removeWrittenRule } from './written-rules.service.js';

/**
 * The Rules screen's routes: the written rules of the three shelves, the doc store's rule rows, the hook manifest and which rule
 * each hook enforces.
 *
 * AUTH IS THE MOUNT'S, in `server/index.ts` (`app.use('/api/rules', authenticateToken, …)`): no file of this lane imports the
 * guard, so a route added here cannot forget it.
 *
 * Transport only. Each handler turns the request into one service call and the answer into a status: a source that is not one of
 * the three is 404, a shelf that moved under the reader is 409 RULE_CHANGED, a token that is not a rule row is 404, and a doc store
 * door that did not answer is 502 with the door's own sentence. Refusals are AppErrors handed to `next`, so the global handler
 * words them; anything else is a fault and rises as it is.
 *
 * THE HOOKS ARE READ, NEVER WRITTEN: HOOKS.toml is written by `scripts/wire-hook` alone, so `/hooks` answers GET and nothing else;
 * `/links` reads hooks/HOOK_RULES.toml, kept by hand, and writes nothing either.
 */

export type RulesRouterDependencies = {
  readWrittenRules: typeof readWrittenRules;
  removeWrittenRule: typeof removeWrittenRule;
  listDocstoreRules: typeof listDocstoreRules;
  readDocstoreRule: typeof readDocstoreRule;
  retireDocstoreRule: typeof retireDocstoreRule;
  readHookRows: typeof readHookRows;
  readHookLinks: typeof readHookLinks;
  /** Told after each removal that took something away; the module paces it into one `rules_changed` frame. */
  tellRulesChanged: () => void;
};

type RulesHandler = (request: Request, response: Response) => Promise<void> | void;

export function createRulesRouter(dependencies: RulesRouterDependencies): express.Router {
  const router = express.Router();

  router.get('/written', answer((_request, response) => {
    response.json({ sources: dependencies.readWrittenRules() });
  }));

  router.delete('/written/:source/:id', answer((request, response) => {
    const source = paramOf(request, 'source');
    if (!isRuleSource(source)) throw new AppError(`No rule source "${source}"`, { statusCode: 404, code: 'RULE_SOURCE_NOT_FOUND' });
    const outcome = dependencies.removeWrittenRule(source, paramOf(request, 'id'));
    if (!outcome.removed) {
      throw new AppError('The rule had already changed; read the list again.', { statusCode: 409, code: 'RULE_CHANGED' });
    }
    dependencies.tellRulesChanged();
    response.json({ source: outcome.source });
  }));

  router.get('/docstore', answer(async (_request, response) => {
    response.json({ rows: await dependencies.listDocstoreRules() });
  }));

  router.get('/docstore/:token', answer(async (request, response) => {
    const token = paramOf(request, 'token');
    const row = await dependencies.readDocstoreRule(token);
    if (row === null) throw notARuleRow(token);
    response.json({ row });
  }));

  router.delete('/docstore/:token', answer(async (request, response) => {
    const token = paramOf(request, 'token');
    if (!(await dependencies.retireDocstoreRule(token))) throw notARuleRow(token);
    dependencies.tellRulesChanged();
    response.json({ retired: token });
  }));

  router.get('/hooks', answer((_request, response) => {
    response.json({ events: dependencies.readHookRows() });
  }));

  router.get('/links', answer(async (_request, response) => {
    response.json({ hooks: await dependencies.readHookLinks() });
  }));

  return router;
}

/** One handler, its throw (sync or async) handed to `next` with a door failure worded as the 502 it is. */
function answer(handler: RulesHandler): express.RequestHandler {
  return (request: Request, response: Response, next: NextFunction) => {
    Promise.resolve()
      .then(() => handler(request, response))
      .catch((error: unknown) => next(asRouteError(error)));
  };
}

function asRouteError(error: unknown): unknown {
  if (!(error instanceof DocstoreDoorError)) return error;
  return new AppError(error.message, { statusCode: 502, code: 'DOCSTORE_DOOR_FAILED' });
}

/**
 * One named path segment as a string. Express 5's types allow a segment to be an array (a wildcard's pieces), which none of these
 * routes declares; such a value reads as '' and so matches no source, no rule and no token.
 */
function paramOf(request: Request, name: string): string {
  const value: unknown = request.params[name];
  return typeof value === 'string' ? value : '';
}

function isRuleSource(value: string): value is RuleSourceId {
  return (RULE_SOURCE_IDS as readonly string[]).includes(value);
}

function notARuleRow(token: string): AppError {
  return new AppError(`${token} is not a rule row of the doc store`, { statusCode: 404, code: 'RULE_NOT_FOUND' });
}
