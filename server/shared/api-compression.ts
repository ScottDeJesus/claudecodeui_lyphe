import compression from 'compression';
import type { Request, Response } from 'express';

/**
 * Compresses API responses for clients that accept it. A chat's first page of history is 1.7 to
 * 2.0 MB of JSON and was sent raw to both clients (measured 2026-11-28; gzip takes 1.7 MB to about
 * 1.0 MB). Both clients reach the API through Vite's proxy, which streams the body through with its
 * Content-Encoding intact, so the dev client's own compressResponses plugin never frames it twice.
 *
 * A streamed response is left alone: compressing it would hold its events in zlib's buffer until the
 * buffer fills, and a server-sent event or an NDJSON line must reach the reader the moment it is written.
 */
const STREAMED_CONTENT_TYPE = /^(?:text\/event-stream|application\/x-ndjson)\b/i;

function isCompressibleApiResponse(req: Request, res: Response): boolean {
  const contentType = String(res.getHeader('Content-Type') ?? '');
  if (STREAMED_CONTENT_TYPE.test(contentType)) return false;
  return compression.filter(req, res);
}

export const apiCompression = compression({ filter: isCompressibleApiResponse });
