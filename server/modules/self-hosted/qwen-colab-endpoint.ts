/**
 * Qwen4 served from this box: the endpoint and model name a Claude chat runs on when its model is the
 * picker's `Qwen4 (Local)` row (`CLAUDE_MODEL_VALUE_BY_ALIAS.qwen`, MAN-9201).
 *
 * The endpoint is llama.cpp's `llama-server`, which answers Claude's Messages API at `/v1/messages`: this box's own
 * llama-chat.service (`http://127.0.0.1:8090`) as `.env` sets it today, or, as the other option, a Colab GPU reached through an SSH tunnel. All three values may be moved in `.env` (`QWEN_COLAB_BASE_URL`,
 * `QWEN_COLAB_MODEL` and `QWEN_COLAB_CONTEXT_WINDOW`); they are read at each launch. The Colab machine is started by hand, outside this app.
 *
 * Consumers: `providers/list/claude/claude-runtime.provider.js` (the launch env and the pre-flight) and
 * `providers/list/claude/claude-model-options.ts` (the picker row, its thinking levels and the caption of a turn Qwen answered),
 * `providers/list/claude/chat-process.ts` (a chat that picks another thinking level is relaunched at it), and
 * `compaction/compaction-summarizer.ts`: a Qwen chat compacts on Qwen, privately (`qwenColabSummarizeEnv`).
 */

import { leanBaseUrl, withLeanUpstreamHeader } from './lean-context.js';

/** The value a chat on this row stores and sends: the house's word for it, never the served model's name. */
export const QWEN_COLAB_MODEL_VALUE = 'qwen-colab';
export const QWEN_COLAB_LABEL = 'Qwen4 (Local)';

const DEFAULT_BASE_URL = 'http://127.0.0.1:8091';
const DEFAULT_MODEL = 'qwen4-35b-a3b';
/** The served model's context window in tokens (llama-server's `--ctx-size`), told to the CLI so its reading and the house's compaction measure against it. */
const DEFAULT_CONTEXT_WINDOW = 131072;
/** The served window is one read of `/v1/models` per launch, bounded like the `/health` pre-flight. */
const MODELS_TIMEOUT_MS = 3_000;
/** llama-server checks no key, but the CLI will not start against an endpoint with no token. Also how a Qwen launch is told apart. */
const PLACEHOLDER_AUTH_TOKEN = 'qwen-colab-needs-no-key';
const HEALTH_TIMEOUT_MS = 3_000;
/** What llama-server's `/health` answers while the model is still loading. */
const LOADING_STATUS = 503;

/** A launch carries exactly its own endpoint pair, never one it inherited from the server's env. */
const ENDPOINT_ENV_NAMES = ['ANTHROPIC_BASE_URL', 'ANTHROPIC_AUTH_TOKEN'] as const;
/** A Claude account's credentials have no business at a self-hosted endpoint. */
const CLAUDE_CREDENTIAL_ENV_NAMES = ['CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_API_KEY'] as const;
/** Every model the CLI picks on its own (subagents, its small fast calls): all on Qwen, or they would ask the endpoint for a Claude name. */
const MODEL_ROLE_ENV_NAMES = [
  'ANTHROPIC_DEFAULT_OPUS_MODEL',
  'ANTHROPIC_DEFAULT_SONNET_MODEL',
  'ANTHROPIC_DEFAULT_HAIKU_MODEL',
  'ANTHROPIC_SMALL_FAST_MODEL',
] as const;

/**
 * No time limit on Qwen's work (operator, 2026-12-12: "why are you imposing time limits on qwen"). The CLI's own waits
 * are sized for Anthropic's speed. The one that cuts Qwen is the stream-idle wait, `CLAUDE_STREAM_IDLE_TIMEOUT_MS`:
 * llama-server sends its headers at once and then nothing until it has read the prompt, and 300 s after the last byte
 * the CLI cuts the reply as "Request timed out" (ConnectionIdle) and sends it again, which starts the read over, so at
 * ~160 tokens/s a prompt past ~47K tokens never gets through (16 such cuts in three suite runs on 2026-12-12).
 * `API_TIMEOUT_MS` and `CLAUDE_STREAM_FIRST_BYTE_TIMEOUT_MS` bound a server that sends no headers at all, and the CLI's
 * help caps the idle wait at the limit in force, so all three are lifted. The CLI takes no "never": each is the longest
 * a timer holds (2^31-1 ms, about 25 days, past any reply the served window allows). The summarize verb's Qwen child
 * (`hooks/plan_runner/summarize/endpoint.py`) sets only `API_TIMEOUT_MS`, so its idle cut still stands (bug ticket 297).
 */
const NO_TIME_LIMIT_ENV = {
  API_TIMEOUT_MS: '2147483647',
  CLAUDE_STREAM_FIRST_BYTE_TIMEOUT_MS: '2147483647',
  CLAUDE_STREAM_IDLE_TIMEOUT_MS: '2147483647',
} as const;

/**
 * The thinking levels Qwen4's chat template takes as `reasoning_effort`, in the picker's order. The template raises
 * (HTTP 500) on any other word, so the CLI's own `medium` and `max` must never reach it.
 */
export const QWEN_COLAB_EFFORT_LEVELS = ['off', 'low', 'high', 'xhigh'] as const;
export type QwenColabEffort = (typeof QWEN_COLAB_EFFORT_LEVELS)[number];
/** The level a Qwen chat runs at until one is chosen: no thinking. */
export const QWEN_COLAB_DEFAULT_EFFORT: QwenColabEffort = 'off';

export function qwenColabBaseUrl(): string {
  return process.env.QWEN_COLAB_BASE_URL?.trim().replace(/\/+$/, '') || DEFAULT_BASE_URL;
}

/** The model name llama-server serves (its `--alias`), passed to the CLI verbatim. */
export function qwenColabModel(): string {
  return process.env.QWEN_COLAB_MODEL?.trim() || DEFAULT_MODEL;
}

/** The window the endpoint last reported (`readQwenColabServedWindow`); null until one read has succeeded. Kept across failed reads. */
let servedContextWindow: number | null = null;

/**
 * The served model's context window: `QWEN_COLAB_CONTEXT_WINDOW` when it is a positive whole number, else the window the
 * endpoint last reported, else the default.
 */
export function qwenColabContextWindow(): number {
  const fromEnv = Number(process.env.QWEN_COLAB_CONTEXT_WINDOW?.trim());
  if (Number.isInteger(fromEnv) && fromEnv > 0) return fromEnv;
  return servedContextWindow ?? DEFAULT_CONTEXT_WINDOW;
}

/**
 * Reads the endpoint's window once: `GET /v1/models` within three seconds, keeping `data[0].meta.n_ctx` when it is a positive
 * whole number. Called once per launch, before the launch env and the summarize env are made. One try; a failed or odd answer
 * keeps what was there and never refuses a launch (the `/health` pre-flight decides that), so it never throws.
 */
export async function readQwenColabServedWindow(): Promise<void> {
  try {
    const response = await fetch(`${qwenColabBaseUrl()}/v1/models`, { signal: AbortSignal.timeout(MODELS_TIMEOUT_MS) });
    if (!response.ok) return;
    const nCtx = servedWindowOf(await response.json());
    if (nCtx !== null) servedContextWindow = nCtx;
  } catch {
    // Offline, slow or not JSON: the previous window stands. A launch against a dead endpoint is refused by the pre-flight, not here.
  }
}

/** `data[0].meta.n_ctx` of a `/v1/models` body when it is a positive whole number, else null. */
function servedWindowOf(body: unknown): number | null {
  const nCtx = (body as { data?: Array<{ meta?: { n_ctx?: unknown } } | null> } | null)?.data?.[0]?.meta?.n_ctx;
  return typeof nCtx === 'number' && Number.isInteger(nCtx) && nCtx > 0 ? nCtx : null;
}

/** A chat's effort choice as a Qwen level: the level itself, else the default (none chosen, or a level only Claude takes). */
export function qwenColabEffortOf(choice: unknown): QwenColabEffort {
  return QWEN_COLAB_EFFORT_LEVELS.find((level) => level === choice) ?? QWEN_COLAB_DEFAULT_EFFORT;
}

/**
 * The env of one Qwen launch at one thinking level, from the env a Claude launch would have had. With `lean`, the CLI
 * talks to the lean-context service at the chat's own path (`lean-context.ts`), which forwards to this endpoint as its
 * `X-Lean-Upstream` header names it; header lines the env already carried are kept.
 */
export function qwenColabLaunchEnv(env: NodeJS.ProcessEnv, effort: QwenColabEffort, lean?: { chatId: string }): NodeJS.ProcessEnv {
  const launchEnv: NodeJS.ProcessEnv = { ...env };
  for (const name of [...ENDPOINT_ENV_NAMES, ...CLAUDE_CREDENTIAL_ENV_NAMES]) delete launchEnv[name];
  const model = qwenColabModel();
  for (const name of MODEL_ROLE_ENV_NAMES) launchEnv[name] = model;
  launchEnv.ANTHROPIC_BASE_URL = lean ? leanBaseUrl(lean.chatId) : qwenColabBaseUrl();
  if (lean) launchEnv.ANTHROPIC_CUSTOM_HEADERS = withLeanUpstreamHeader(launchEnv.ANTHROPIC_CUSTOM_HEADERS, qwenColabBaseUrl());
  launchEnv.ANTHROPIC_AUTH_TOKEN = PLACEHOLDER_AUTH_TOKEN;
  launchEnv.CLAUDE_CODE_AUTO_COMPACT_WINDOW = String(qwenColabContextWindow());
  // A Qwen chat stays on this box: no usage statistics, error reports or update checks go to Anthropic.
  launchEnv.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC = '1';
  // Qwen runs until it answers: none of the CLI's waits may cut it.
  Object.assign(launchEnv, NO_TIME_LIMIT_ENV);
  Object.assign(launchEnv, thinkingLevelEnv(effort));
  return launchEnv;
}

/**
 * The env that pins a launch's thinking level: every request the CLI sends carries the template's two words, whatever
 * llama-chat's own defaults are (measured against llama-server b13084, 2026-12-13). llama-server hands the template a
 * request's `output_config.effort` as `reasoning_effort`, over any `chat_template_kwargs` one. The CLI's own effort has
 * no `off`, falls through to the operator's Claude `effortLevel` (xhigh) when a chat names none, and anything else that
 * sets it (a subagent's own `effort`) could name a word the template refuses; `CLAUDE_CODE_EXTRA_BODY` is laid over
 * every request body last, so the level written here is the one sent. llama-server also hands the template
 * `enable_thinking=true` unless a request says otherwise, and the template raises on that beside `off` (and on `false`
 * beside any other level), so the request names it too.
 */
function thinkingLevelEnv(effort: QwenColabEffort): Record<string, string> {
  const requestBody = { output_config: { effort }, chat_template_kwargs: { enable_thinking: effort !== 'off' } };
  return { CLAUDE_CODE_EXTRA_BODY: JSON.stringify(requestBody) };
}

/** The thinking level a launch env pins (`qwenColabLaunchEnv`); null for an env that pins none, a Claude launch's. */
export function qwenColabLaunchEffort(env: NodeJS.ProcessEnv | undefined): QwenColabEffort | null {
  const extraBody = env?.CLAUDE_CODE_EXTRA_BODY;
  if (!extraBody) return null;
  return QWEN_COLAB_EFFORT_LEVELS.find((level) => thinkingLevelEnv(level).CLAUDE_CODE_EXTRA_BODY === extraBody) ?? null;
}

/** The share of the served window one summarizer call may fill: the rest is the previous part's summary, the system prompt, the reply, and slack for the verb's estimate reading a code-heavy transcript short of Qwen's own tokenizer. */
const SUMMARIZE_WINDOW_FRACTION = 0.5;

/** Whether a chat's send options pick the Qwen row: the same test the Claude runtime switches a launch onto `qwenColabLaunchEnv` with. */
export function isQwenColabChat(options: { model?: unknown } | undefined): boolean {
  return options?.model === QWEN_COLAB_MODEL_VALUE;
}

/**
 * The env of the one `summarize` call that compacts a Qwen chat: the verb summarizes on this same endpoint and model
 * (its `summarize/endpoint.py`), so nothing of the chat reaches Anthropic, and cuts its parts to fit the served window.
 */
export function qwenColabSummarizeEnv(): Record<string, string> {
  return {
    SUMMARIZE_ENDPOINT: qwenColabBaseUrl(),
    SUMMARIZE_MODEL: qwenColabModel(),
    SUMMARIZE_AUTH_TOKEN: PLACEHOLDER_AUTH_TOKEN,
    SUMMARIZE_CALL_TOKENS: String(Math.floor(qwenColabContextWindow() * SUMMARIZE_WINDOW_FRACTION)),
  };
}

/** Whether a launch env is a Qwen one (`qwenColabLaunchEnv`): it rides no Claude account. */
export function isQwenColabLaunch(env: NodeJS.ProcessEnv | undefined): boolean {
  return env?.ANTHROPIC_AUTH_TOKEN === PLACEHOLDER_AUTH_TOKEN;
}

/** The chat's one plain line when the Colab endpoint does not answer; the launch it refused starts nothing. */
export class QwenColabOfflineError extends Error {
  /** `status` is the HTTP status of an endpoint that answered but is not ready; null when nothing answered at all. */
  constructor(baseUrl: string, status: number | null, cause: unknown) {
    super(status === null
      ? `${QWEN_COLAB_LABEL} isn't running — start it first (nothing answered at ${baseUrl}).`
      : `${QWEN_COLAB_LABEL} isn't ready — ${baseUrl} answered ${status}${status === LOADING_STATUS ? ', still loading the model' : ''}; try again shortly.`, { cause });
    this.name = 'QwenColabOfflineError';
  }
}

/** Throws `QwenColabOfflineError` unless the endpoint's `/health` answers OK within three seconds. One try, no retry. */
export async function assertQwenColabAnswers(): Promise<void> {
  const baseUrl = qwenColabBaseUrl();
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
  } catch (error) {
    throw new QwenColabOfflineError(baseUrl, null, error);
  }
  if (!response.ok) throw new QwenColabOfflineError(baseUrl, response.status, new Error(`GET /health answered ${response.status}`));
}
