import { readApiJson } from '@/shared/api';

/**
 * One write of the Fixes page, answered as the sentence it was refused with, or null when it landed. The server's own sentence is
 * kept whole (readApiJson raises it), so a refusal is shown as it came; a request that never answered says why in the same place.
 */
export async function refusalOf(request: () => Promise<Response>): Promise<string | null> {
  try {
    const response = await request();
    if (response.ok) return null;
    try {
      await readApiJson(response);
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
    return `HTTP ${response.status}`;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}
