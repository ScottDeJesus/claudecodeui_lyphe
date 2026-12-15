import type { Response } from 'express';

/** Anything with an `error(message, detail)` method: `console`, or a module's own logger. */
export type ServerErrorLogger = { error(message: string, error: unknown): void };

export type UnexpectedServerError = {
  logger: ServerErrorLogger;
  /** Names the failing operation on the log line. */
  logMessage: string;
  /** The fixed sentence the browser reads in place of the thrown text. */
  publicMessage: string;
};

/**
 * Answers a failure nobody declared as a 500 carrying one fixed sentence, and keeps the whole error in the log.
 *
 * A thrown value's own text is not fit for the browser: Node's fs errors name the absolute server path
 * (`ENOENT: no such file or directory, open '/home/…'`), a failed git child echoes its arguments and the
 * folder it ran in, and a provider error may quote the request. The caller names the operation and the
 * sentence; the error itself goes only to `logger.error`, so the log still says what failed.
 * Shared by File Tree (`file-tree-route-handler.ts`) and Git (`git.routes.ts`).
 */
export function answerUnexpectedServerError(response: Response, error: unknown, failure: UnexpectedServerError): void {
  failure.logger.error(failure.logMessage, error);
  response.status(500).json({ error: failure.publicMessage });
}
