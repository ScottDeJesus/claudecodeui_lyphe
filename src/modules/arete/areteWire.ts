import { firstLine } from '@/shared/utils';

/** Whether a value is a plain object, not an array or null. */
export const isRecord = (value: unknown): value is Record<string, unknown> => (
  value !== null && typeof value === 'object' && !Array.isArray(value)
);

/**
 * A response's JSON body, or null when it carries none (an empty answer, a proxy's HTML page). Only a body that is not JSON is
 * answered null; a read that fails for any other reason rises to the caller, who says it as the network's word.
 */
export async function readBody(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

/**
 * The sentence an answer carries: the dispatcher's first line (stdout, where every dispatcher verb refuses, then stderr), else the
 * relay's or the board's own error; '' when it carries none.
 */
export function sentenceOf(body: unknown): string {
  if (!isRecord(body)) return '';
  return firstLine(body.stdout) || firstLine(body.stderr) || firstLine(body.error);
}

/** One write, answered as the sentence it was refused with, or null when it landed; a request that never answered is networkWord. */
export async function refusalOf(request: () => Promise<Response>, networkWord: string): Promise<string | null> {
  try {
    const response = await request();
    if (response.ok) return null;
    return sentenceOf(await readBody(response)) || 'HTTP ' + response.status;
  } catch (error) {
    console.warn('[arete] a write did not complete:', error);
    return networkWord;
  }
}
