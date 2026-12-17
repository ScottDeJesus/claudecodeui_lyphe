/**
 * The Lean context section's wire types. The cost comparison is the answer of `lean-turns` (~/.claude/scripts/lean-turns) over
 * the chats' own transcripts: per turn (one model call of the chat's own thread), the median re-reading (cache read), fresh reading
 * (cache write plus uncached input), tokens written and cost in USD at Claude's list price, Lean chats against ordinary chats on the
 * same model. What Lean set aside is the Lean service's own count per chat, null when the service did not answer. No model is
 * called. Moments are epoch seconds.
 */
export type LeanTurnFigures = {
  re_reading: number | null;
  fresh_reading: number | null;
  written: number | null;
  cost_usd: number | null;
};

/** One arm on one model: its chats and turns, and its medians per turn (null over no turns). */
export type LeanArm = LeanTurnFigures & { chats: number; turns: number };

/** One model: Lean chats against ordinary chats, and the signed change ((lean - ordinary) / ordinary, in percent). */
export type LeanModelRow = { model: string; lean: LeanArm; ordinary: LeanArm; change: LeanTurnFigures };

/**
 * One Lean chat on one model. `chat` is the chat's own id, the row's identity and never drawn. `cost_usd` is its median cost per turn. `freed_tokens` and `items_stored` are the service's
 * counts (null when it did not answer); `fetches` is how often the chat fetched stored material back in the window; and
 * `returned_share` the share of what was set aside that came back (null when unknown).
 */
export type LeanChatRow = {
  chat: string;
  title: string;
  model: string;
  turns: number;
  cost_usd: number | null;
  freed_tokens: number | null;
  items_stored: number | null;
  fetches: number | null;
  returned_share: number | null;
};

/** The Lean chats together; null in the answer when the service did not answer. */
export type LeanTotals = {
  chats: number;
  freed_tokens: number | null;
  items_stored: number | null;
  fetches: number;
  returned_share: number | null;
};

/**
 * The whole answer. `service` says whether the Lean service answered; `ordinary_chats` is how many ordinary chats the
 * comparison read (the newest on each model word Lean chats use); `unread` counts transcripts that could not be read.
 */
export type LeanContextAnalytics = {
  days: number;
  generated_at: number;
  since: number;
  service: 'up' | 'down';
  ordinary_chats: number;
  unread: number;
  models: LeanModelRow[];
  chats: LeanChatRow[];
  totals: LeanTotals | null;
};
