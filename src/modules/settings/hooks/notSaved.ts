import { attemptWrite } from '@/shared/api';

/**
 * A setting's write that did not land: the server's own sentence for it, or `null` when it sent none (no answer at all, or a refusal
 * with no words). Its row says "Not saved" under its control from it, until that setting's next write.
 */
export type NotSaved = { sentence: string | null };

/** What one write came to: the reading the server read back (`null` when the answer held none), and why it did not land when it did not. */
export type Written<T> = { truth: T | null; notSaved: NotSaved | null };

/**
 * One settings write, judged through the shared `attemptWrite`: a 2xx is read with `readingOf`; a refusal, an unanswered request and a
 * thrown fetch are all "not saved", with the server's sentence when it wrote one. A 2xx whose body is no reading is NOT called "not
 * saved": the write may well have landed, and the caller's re-read draws what the file holds.
 *
 * Used by `useBugBoardSettings`, `useCrewSwitch` and `useGeminiPlanCap`, whose rows snap back to the file's truth after a refusal: the
 * sentence is what tells a snap-back from a save that worked.
 */
export async function writeSetting<T>(request: () => Promise<Response>, readingOf: (body: unknown) => T | null): Promise<Written<T>> {
  const attempt = await attemptWrite(request);
  if (!attempt.landed) return { truth: null, notSaved: { sentence: attempt.sentence } };
  const body: unknown = await attempt.response.json().catch(() => null);
  return { truth: readingOf(body), notSaved: null };
}
