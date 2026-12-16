import type { ChatLeanLaunch } from '@/shared/lean-context-types.js';
import type { ProviderRuntimeContext } from '@/shared/types.js';

import { leanModelAllowed } from './claude-model-options.js';

type LeanContext = Pick<ProviderRuntimeContext, 'lean'>;

export const LEAN_SERVER_NAME = 'lean';
export const LEAN_TOOLS: readonly string[] = ['mcp__lean__fetch', 'mcp__lean__search'];

const DEFAULT_UPSTREAM = 'https://api.anthropic.com';

// The service builds its store file name from the chat id, so only an id of this shape ever reaches it.
const CHAT_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

// A hook that fails the same way on every message says so once, not on every message of every chat.
const loggedFailures = new Set<string>();

function logFailureOnce(message: string): void {
  if (loggedFailures.has(message)) return;
  loggedFailures.add(message);
  console.warn(`[Claude SDK] ${message}; the chat launches without Lean context`);
}

/** The plain line a chat that must not start ends its turn with. */
export class LeanLaunchRefusedError extends Error {
  constructor(line: string) {
    super(line);
    this.name = 'LeanLaunchRefusedError';
  }
}

/** The service's address as a base URL with no trailing slash, or null when it is not an http(s) URL. */
function serviceBaseOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const { protocol, search, hash, username, password } = new URL(value);
    // A query, fragment or userinfo would end up inside the "/c/<id>" route built from this base.
    if (search !== '' || hash !== '' || username !== '' || password !== '') return null;
    return protocol === 'http:' || protocol === 'https:' ? value.replace(/\/+$/, '') : null;
  } catch {
    return null;
  }
}

/** The hook's answer rebuilt field by field, or null when it is not a launch. */
function rebuildLaunch(answer: unknown): ChatLeanLaunch | null {
  if (!isRecord(answer)) return null;
  if (answer.on === false) {
    return typeof answer.refusal === 'string' && answer.refusal.trim() !== '' ? { on: false, refusal: answer.refusal } : { on: false };
  }
  if (answer.on !== true) return null;
  const serviceUrl = serviceBaseOf(answer.serviceUrl);
  if (serviceUrl === null || typeof answer.dropThinking !== 'boolean') return null;
  return { on: true, serviceUrl, dropThinking: answer.dropThinking };
}

/**
 * Asks the lean-context hook what this message's launch gets. No hook call is made for a run with no app session id, an id
 * the service could not take as a chat id, or a model Lean does not serve. A hook that throws, rejects or answers something
 * that is not a launch yields `{ on: false }`, each distinct cause logged once, so a failure of Lean never breaks the message
 * it rides on.
 */
export async function askLeanLaunch(
  context: LeanContext,
  input: { appSessionId: string | null; onNode: boolean; model: string }
): Promise<ChatLeanLaunch> {
  const { appSessionId, onNode, model } = input;
  if (typeof appSessionId !== 'string' || !CHAT_ID_PATTERN.test(appSessionId) || !leanModelAllowed(model)) return { on: false };
  const off = (message: string): ChatLeanLaunch => {
    logFailureOnce(message);
    return { on: false };
  };
  try {
    const launch = rebuildLaunch(await context.lean.launchFor({ appSessionId, onNode }));
    return launch ?? off('The Lean hook answered something that is not a launch');
  } catch (error) {
    return off(`The Lean hook failed (${reasonOf(error)})`);
  }
}

type LeanOptionsShape = {
  env?: Record<string, string | undefined>;
  mcpServers?: Record<string, unknown>;
  allowedTools?: string[];
};

/** The API origin the chat used before Lean: the environment's base URL as built, else Anthropic's. */
function upstreamOf(env: LeanOptionsShape['env']): string {
  const configured = env?.ANTHROPIC_BASE_URL;
  // A value with a line break would become a second header line; it is not a URL, so the default stands.
  if (typeof configured !== 'string' || configured === '' || /[\r\n]/.test(configured)) return DEFAULT_UPSTREAM;
  return configured.replace(/\/+$/, '');
}

/**
 * Puts a Lean launch on the chat's options and answers the upstream it named, or null for an off launch (nothing changes).
 * The CLI's API traffic goes through the service's per-chat route, with the real upstream and the drop-thinking word in
 * custom headers; the service's MCP server joins the map as it stands and both its tools are pre-allowed.
 */
export function applyLeanLaunch(sdkOptions: LeanOptionsShape, launch: ChatLeanLaunch, appSessionId: string): string | null {
  if (launch.on === false) return null;
  const upstream = upstreamOf(sdkOptions.env);
  const chatBase = `${launch.serviceUrl}/c/${appSessionId}`;
  const headerLines = [
    ...(sdkOptions.env?.ANTHROPIC_CUSTOM_HEADERS ? [sdkOptions.env.ANTHROPIC_CUSTOM_HEADERS.replace(/\n+$/, '')] : []),
    `X-Lean-Upstream: ${upstream}`,
    ...(launch.dropThinking ? ['X-Lean-Drop-Thinking: 1'] : [])
  ];
  sdkOptions.env = {
    ...sdkOptions.env,
    ANTHROPIC_BASE_URL: chatBase,
    ANTHROPIC_CUSTOM_HEADERS: headerLines.join('\n'),
    CLAUDE_CODE_GATEWAY_HINT_HEADERS: '1',
    CLAUDE_CODE_ENABLE_FINE_GRAINED_TOOL_STREAMING: '1'
  };
  sdkOptions.mcpServers = { ...sdkOptions.mcpServers, [LEAN_SERVER_NAME]: { type: 'http', url: `${chatBase}/mcp` } };
  const allowed = sdkOptions.allowedTools ?? [];
  sdkOptions.allowedTools = [...allowed, ...LEAN_TOOLS.filter((tool) => !allowed.includes(tool))];
  return upstream;
}

/**
 * The plain line a spawn ends its turn with instead of starting the CLI, or null when the launch may go ahead: an off launch
 * carrying a refusal, or an on launch whose service is not ready for `upstream`. A spawn asks; a join never does.
 */
export async function leanRefusalOf(context: LeanContext, launch: ChatLeanLaunch, upstream: string | null): Promise<string | null> {
  if (launch.on === false) return launch.refusal ?? null;
  try {
    const answer: unknown = await context.lean.ready({ upstream: upstream ?? DEFAULT_UPSTREAM });
    if (isRecord(answer) && answer.ok === true) return null;
    return isRecord(answer) && typeof answer.line === 'string' && answer.line.trim() !== '' ? answer.line : 'Lean context could not be checked for this chat. Turn Lean off for this chat.';
  } catch (error) {
    console.warn(`[Claude SDK] The Lean readiness check failed (${reasonOf(error)}); the chat is not started`);
    return 'Lean context could not be checked for this chat. Turn Lean off for this chat.';
  }
}
