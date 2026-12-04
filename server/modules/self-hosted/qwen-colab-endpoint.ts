/**
 * Qwen4 served from a Google Colab GPU: the endpoint and model name a Claude chat runs on when its model is the
 * picker's `Qwen4 (Colab)` row (`CLAUDE_MODEL_VALUE_BY_ALIAS.qwen`, MAN-9201).
 *
 * The Colab machine runs llama.cpp's `llama-server`, which answers Claude's Messages API at `/v1/messages`, and is
 * reached from this box through an SSH tunnel. Both values may be moved in `.env` (`QWEN_COLAB_BASE_URL`,
 * `QWEN_COLAB_MODEL`); they are read at each launch. The Colab machine is started by hand, outside this app.
 *
 * Consumers: `providers/list/claude/claude-runtime.provider.js` (the launch env and the pre-flight) and
 * `providers/list/claude/claude-model-options.ts` (the picker row and the caption of a turn Qwen answered).
 */

/** The value a chat on this row stores and sends: the house's word for it, never the served model's name. */
export const QWEN_COLAB_MODEL_VALUE = 'qwen-colab';
export const QWEN_COLAB_LABEL = 'Qwen4 (Colab)';

const DEFAULT_BASE_URL = 'http://127.0.0.1:8091';
const DEFAULT_MODEL = 'qwen4-35b-a3b';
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

export function qwenColabBaseUrl(): string {
  return process.env.QWEN_COLAB_BASE_URL?.trim().replace(/\/+$/, '') || DEFAULT_BASE_URL;
}

/** The model name llama-server serves (its `--alias`), passed to the CLI verbatim. */
export function qwenColabModel(): string {
  return process.env.QWEN_COLAB_MODEL?.trim() || DEFAULT_MODEL;
}

/** The env of one Qwen launch, from the env a Claude launch would have had. */
export function qwenColabLaunchEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const launchEnv: NodeJS.ProcessEnv = { ...env };
  for (const name of [...ENDPOINT_ENV_NAMES, ...CLAUDE_CREDENTIAL_ENV_NAMES]) delete launchEnv[name];
  const model = qwenColabModel();
  for (const name of MODEL_ROLE_ENV_NAMES) launchEnv[name] = model;
  launchEnv.ANTHROPIC_BASE_URL = qwenColabBaseUrl();
  launchEnv.ANTHROPIC_AUTH_TOKEN = PLACEHOLDER_AUTH_TOKEN;
  return launchEnv;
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
      ? `Qwen4 on Colab isn't running — start it first (nothing answered at ${baseUrl}).`
      : `Qwen4 on Colab isn't ready — ${baseUrl} answered ${status}${status === LOADING_STATUS ? ', still loading the model' : ''}; try again shortly.`, { cause });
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
