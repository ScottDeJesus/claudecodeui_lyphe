/**
 * The Prompt cache section's wire types: the answer of `prompt-cache --days N` (~/.claude/scripts/prompt-cache), read
 * from the launch records. Tokens are summed over a group of launches; a share is of the group's input tokens (the
 * cache's included), 0 to 1, null when it had none. Missed is written plus neither: input the cache did not serve.
 */
export type PromptCacheFigures = {
  launches: number;
  tokens_in: number;
  tokens_read: number;
  tokens_written: number;
  tokens_uncached: number;
  tokens_missed: number;
  tokens_out: number;
  read_share: number | null;
  written_share: number | null;
  uncached_share: number | null;
  turns_mean: number | null;
};

/** A soul's roll-up over every role, model and start. */
export type PromptCacheSoulRow = PromptCacheFigures & { soul: string };

/** One soul in one role on one model, its fresh launches or its resumed ones (a resume re-reads its session). */
export type PromptCacheRow = PromptCacheSoulRow & { role: string; model: string; resumed: boolean };

/** The whole answer (moments are epoch seconds). `counted` plus every `left_out` count is `launches_seen`; rows come most missed first. */
export type PromptCacheAnalytics = {
  days: number;
  generated_at: number;
  since: number;
  launches_seen: number;
  counted: number;
  left_out: { not_ended: number; no_tokens: number; inconsistent: number; unreadable: number };
  overall: PromptCacheFigures;
  fresh: PromptCacheFigures;
  resumed: PromptCacheFigures;
  souls: PromptCacheSoulRow[];
  rows: PromptCacheRow[];
};
