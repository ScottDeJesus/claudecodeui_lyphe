/**
 * Lean context: the service a Qwen chat with its Lean flag on (`sessions.lean_context = 1`) talks to in place of its
 * endpoint (`rust/lean-context`, unit `cloudcli-lean.service`). It forwards each request to the endpoint the
 * `X-Lean-Upstream` header names, with the chat's finished tool calls kept short, and serves the originals back through
 * its MCP server `lean` (fetch and search over that chat's store). A chat is reached at `<LEAN_CONTEXT_URL>/c/<chat id>`;
 * every address is loopback (INV-642).
 *
 * Consumers: `qwen-colab-endpoint.ts` (`qwenColabLaunchEnv`'s Lean launch), `providers/list/claude/claude-runtime.provider.js`
 * (the MCP server, its tools and the pre-flight) and `lean-store-cleanup.ts` (a deleted chat's store).
 */
import { unlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/** Where the service listens. `.env` may move it (`LEAN_CONTEXT_URL`); it stays on this box. */
export const LEAN_CONTEXT_URL = (process.env.LEAN_CONTEXT_URL || 'http://127.0.0.1:8099').replace(/\/+$/, '');

/** The name the service's MCP server goes by in a launch's map; the CLI prefixes its tools with it. */
export const LEAN_MCP_SERVER_NAME = 'lean';

/** The service's two tools as the CLI names them; every Lean chat allows them like a built-in. */
export const LEAN_TOOL_NAMES = ['mcp__lean__fetch', 'mcp__lean__search'] as const;

/** The ids the service accepts at `/c/{chat}` (anything else answers 400), and the only ids whose store files are ever touched here. */
const CHAT_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
/** The request header that names the endpoint the service forwards to. */
const UPSTREAM_HEADER = 'X-Lean-Upstream';
/** The pre-flight's one try, and the delete's wait: the service runs on this box, so three seconds of silence means it is not running (the pre-flight) or busy (the delete, which then leaves the files to it). */
const ANSWER_TIMEOUT_MS = 3_000;
/** The service's `--store-dir`: one SQLite file per chat, beside its WAL pair. */
const STORE_DIR = path.join(os.homedir(), '.cloudcli', 'lean');
const STORE_FILE_SUFFIXES = ['.sqlite', '.sqlite-wal', '.sqlite-shm'] as const;

/** The chat's one plain line when the lean-context service does not answer; the launch it refused starts nothing. */
export class LeanContextOfflineError extends Error {
  /** `status` is the HTTP status of a service that answered but not OK; null when nothing answered at all. */
  constructor(url: string, status: number | null, cause: unknown) {
    super(status === null
      ? `Lean context isn't running — nothing answered at ${url}`
      : `Lean context isn't ready — ${url} answered ${status}`, { cause });
    this.name = 'LeanContextOfflineError';
  }
}

/** The address one chat's CLI talks to in place of its endpoint. */
export function leanBaseUrl(chatId: string): string {
  if (!CHAT_ID_PATTERN.test(chatId)) throw new Error(`Not a chat id the lean-context service accepts: ${JSON.stringify(chatId)}`);
  return `${LEAN_CONTEXT_URL}/c/${chatId}`;
}

/** One chat's MCP server `lean`, over streamable HTTP. */
export function leanMcpServer(chatId: string): { type: 'http'; url: string } {
  return { type: 'http', url: `${leanBaseUrl(chatId)}/mcp` };
}

/** A launch's `ANTHROPIC_CUSTOM_HEADERS` with the upstream line added after the lines it already holds. */
export function withLeanUpstreamHeader(customHeaders: string | undefined, upstreamUrl: string): string {
  const line = `${UPSTREAM_HEADER}: ${upstreamUrl}`;
  return customHeaders ? `${customHeaders}\n${line}` : line;
}

/** Whether a launch env is a Lean one (`qwenColabLaunchEnv` with `lean`). */
export function isLeanLaunch(env: NodeJS.ProcessEnv | undefined): boolean {
  return env?.ANTHROPIC_BASE_URL?.startsWith(`${LEAN_CONTEXT_URL}/c/`) === true;
}

/** Throws `LeanContextOfflineError` unless the service's `/health` answers OK within three seconds. One try, no retry. */
export async function assertLeanAnswers(): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${LEAN_CONTEXT_URL}/health`, { signal: AbortSignal.timeout(ANSWER_TIMEOUT_MS) });
  } catch (error) {
    throw new LeanContextOfflineError(LEAN_CONTEXT_URL, null, error);
  }
  if (!response.ok) throw new LeanContextOfflineError(LEAN_CONTEXT_URL, response.status, new Error(`GET /health answered ${response.status}`));
}

/**
 * Deletes one chat's store. The service closes it and removes its files (`DELETE /c/<chat>`, 204 also when there was none).
 * A refused or broken connection means no service runs and none holds the store, so the three files are unlinked here.
 * A service silent past three seconds is busy and still holds them: that rejects and leaves the files to it, as an answer
 * that is not OK does. An id the service would refuse has no store and nothing is touched for it; only the three named
 * files are ever removed, never a directory.
 */
export async function deleteLeanStore(chatId: string): Promise<void> {
  if (!CHAT_ID_PATTERN.test(chatId)) return;
  let response: Response;
  try {
    response = await fetch(leanBaseUrl(chatId), { method: 'DELETE', signal: AbortSignal.timeout(ANSWER_TIMEOUT_MS) });
  } catch (error) {
    if (!isNoServiceRunning(error)) throw error;
    await unlinkStoreFiles(chatId);
    return;
  }
  if (!response.ok) throw new Error(`lean-context answered ${response.status} to DELETE /c/${chatId}; its store files were left`);
}

async function unlinkStoreFiles(chatId: string): Promise<void> {
  for (const suffix of STORE_FILE_SUFFIXES) {
    try {
      await unlink(path.join(STORE_DIR, `${chatId}${suffix}`));
    } catch (error) {
      if (!isMissingFile(error)) throw error;
    }
  }
}

/** fetch's refused or broken connection (a TypeError): no service is running, so none holds the store. Its timeout is not this. */
function isNoServiceRunning(error: unknown): boolean {
  return error instanceof TypeError;
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}
