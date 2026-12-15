import {
  assertQwenColabAnswers,
  isQwenColabChat,
  QwenColabOfflineError,
  qwenColabModel,
  qwenColabSummarizeEnv,
  readQwenColabServedWindow,
} from '@/modules/self-hosted/index.js';
import { summarizerStatus } from '@/modules/settings/index.js';
import type { AnyRecord } from '@/shared/types.js';

import { noteSummarizerStatus } from './compaction-mode.js';

/**
 * Which summarizer one compaction runs on, and whether it can run now: step 3 of `compaction-procedure.ts`.
 *
 * A chat on the Qwen row compacts on Qwen, privately (operator, 2026-12-08: "fully private ... same rules as haiku"):
 * the same verb, procedure, seed and rules as every other chat, with the verb pointed at the chat's own endpoint
 * (`qwenColabSummarizeEnv`), its readiness that endpoint's `/health`, and never a fallback to the house's Claude
 * summarizer. Every other chat asks the verb's status, as before.
 */
export type SummarizerChoice =
  | { ready: true; statusLine: string; verbEnv: Record<string, string> }
  | { ready: false; why: string };

export async function chooseSummarizer(options: AnyRecord): Promise<SummarizerChoice> {
  if (isQwenColabChat(options)) return chooseQwen();
  const status = await summarizerStatus();
  noteSummarizerStatus(status);
  if (status && !status.ready) return { ready: false, why: status.why };
  return { ready: true, statusLine: status ? `Compacting with ${status.model} · ${status.effort}…` : 'Compacting…', verbEnv: {} };
}

/** The Qwen endpoint answers, or the plain sentence it was refused with. A Qwen status is never cached as the house summarizer's. */
async function chooseQwen(): Promise<SummarizerChoice> {
  try {
    await assertQwenColabAnswers();
  } catch (error) {
    if (error instanceof QwenColabOfflineError) return { ready: false, why: error.message };
    throw error;
  }
  await readQwenColabServedWindow();
  return { ready: true, statusLine: `Compacting privately with ${qwenColabModel()}…`, verbEnv: qwenColabSummarizeEnv() };
}
