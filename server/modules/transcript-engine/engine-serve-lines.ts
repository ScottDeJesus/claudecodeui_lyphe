/**
 * The resident's wire, as engine-resident.ts reads it: stdout split at newline bytes, the serve header and
 * the control lines. The engine's side is rust/transcript-engine/src/serve.rs.
 */
import type { Readable } from 'node:stream';

import { ENGINE_NAME, TRANSCRIPT_ENGINE_PROTOCOL, parseJsonObject } from './engine-process.js';

export const SERVE_VERB = 'serve';
const NEWLINE = 0x0a;

/** What a resident's header says: its version and the verbs it answers over serve. */
export type ServeHeader = { version: string; verbs: ReadonlySet<string> };

/** Splits the stream at newline bytes and decodes each whole line once. */
export function readLines(stream: Readable, onWholeLine: (line: string) => void): void {
  const unfinished: Buffer[] = [];
  stream.on('data', (chunk: Buffer) => {
    let start = 0;
    for (let end = chunk.indexOf(NEWLINE); end !== -1; end = chunk.indexOf(NEWLINE, start)) {
      const piece = chunk.subarray(start, end);
      const whole = unfinished.length === 0 ? piece : Buffer.concat([...unfinished.splice(0), piece]);
      start = end + 1;
      const line = whole.toString('utf8').trim();
      if (line) {
        onWholeLine(line);
      }
    }
    if (start < chunk.length) {
      unfinished.push(chunk.subarray(start));
    }
  });
}

/** The header of a resident speaking this door's protocol; null for anything else. */
export function serveHeaderOf(line: string): ServeHeader | null {
  const header = parseJsonObject(line);
  if (header === null) {
    return null;
  }
  const { engine, protocol, verb, version, verbs } = header;
  if (engine !== ENGINE_NAME || verb !== SERVE_VERB || protocol !== TRANSCRIPT_ENGINE_PROTOCOL || typeof version !== 'string') {
    return null;
  }
  if (!Array.isArray(verbs) || !verbs.every((name): name is string => typeof name === 'string')) {
    return null;
  }
  return { version, verbs: new Set(verbs) };
}

/** A control line, `["done",id]` or `["refused",id,code,reason]`, as an array; null when it is not one. */
export function parseControl(line: string): unknown[] | null {
  try {
    const value: unknown = JSON.parse(line);
    return Array.isArray(value) ? value : null;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return null;
    }
    throw error;
  }
}
