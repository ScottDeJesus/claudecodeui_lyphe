import type { Request, RequestHandler, Response } from 'express';

import type { FileTreeLogger } from '@/shared/types.js';
import { answerUnexpectedServerError } from '@/shared/unexpected-server-error.js';
import { AppError } from '@/shared/utils.js';

/**
 * Wraps a File Tree route operation so every refusal leaves as its declared answer.
 *
 * The one error boundary of the module's HTTP surface, shared by both routers in
 * `file-tree.routes.ts` and by `file-tree-edit.routes.ts`: a thrown `AppError` becomes its own
 * status and message, and anything else is logged and answered as a pathless 500 rather than escaping
 * to Express's default handler with a stack trace.
 */
export function createRouteHandler(
  operation: (request: Request, response: Response) => void | Promise<void>,
  logger: FileTreeLogger,
): RequestHandler {
  return async (request, response) => {
    try {
      await operation(request, response);
    } catch (error) {
      if (error instanceof AppError) {
        response.status(error.statusCode).json({ error: error.message });
        return;
      }

      answerUnexpectedError(response, error, logger);
    }
  };
}

/**
 * Answers a failure nobody declared as a 500 with one fixed sentence, and keeps the detail in the log.
 *
 * The thrown value's own message never reaches the browser: Node's fs errors name the absolute
 * server path (`ENOTDIR: not a directory, open '/home/…'`), and this module promises the browser
 * never sees one (`file-tree-errors.ts`, `file-tree-edit.routes.ts`, `resolvePathInsideProject`'s
 * pathless 403). The whole error goes to `logger.error` through the shared `answerUnexpectedServerError`.
 * Shared by `createRouteHandler` and the upload router's own multer callback in `file-tree.routes.ts`.
 */
export function answerUnexpectedError(response: Response, error: unknown, logger: FileTreeLogger): void {
  answerUnexpectedServerError(response, error, {
    logger,
    logMessage: 'File Tree API error',
    publicMessage: 'The file operation failed on the server',
  });
}
