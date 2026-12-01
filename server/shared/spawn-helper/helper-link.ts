/**
 * The server's one link to its spawn helper (helper-process.js), the process that forks every child for it.
 *
 * The helper starts on the first request and is replaced on the first request after it dies: its exit is
 * the event that drops it, every request it left unanswered is told, and nothing polls it. While no
 * request is in flight the helper's handle and channel are unref'd, so a short-lived caller (a probe, a
 * case) still exits on its own; the helper follows on its channel's 'disconnect'.
 *
 * The helper is started WITHOUT the parent's NODE_OPTIONS: a loader flag (tsx) would load the very
 * modules whose weight this process exists to avoid. Each child still gets the env its request names.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** The code a request carries when the helper died before answering it. */
export const HELPER_LOST_CODE = 'SPAWN_HELPER_LOST';

/** One message from the helper; every one names the request it answers. */
export type HelperReply = { op: string; id: number; [field: string]: unknown };

export type HelperRequestHandler = {
  onReply(reply: HelperReply): void;
  onHelperLost(cause: Error): void;
};

const HELPER_SCRIPT = fileURLToPath(new URL('./helper-process.js', import.meta.url));

let helper: ChildProcess | null = null;
let lastRequestId = 0;
const pending = new Map<number, HelperRequestHandler>();

/** Sends one request to the helper (starting it if none runs) and answers the id its replies carry. */
export function startRequest(handler: HelperRequestHandler, request: Record<string, unknown>): number {
  const link = helper ?? startHelper();
  lastRequestId += 1;
  const id = lastRequestId;
  pending.set(id, handler);
  // Both handles hold the loop while a request waits: the channel for its replies, the process for the
  // 'exit' that tells it the helper died (an unref'd process handle can miss that exit in a short-lived caller).
  if (pending.size === 1) {
    link.ref();
    link.channel?.ref();
  }
  sendTo(link, { ...request, id });
  return id;
}

/** A follow-up message for a request still in flight (stdin, kill); dropped once the request is over. */
export function sendToRequest(id: number, message: Record<string, unknown>): void {
  if (helper && pending.has(id)) sendTo(helper, { ...message, id });
}

/** The request's last reply has arrived: its handler is dropped, and an idle helper no longer holds the loop. */
export function finishRequest(id: number): void {
  if (!pending.delete(id)) return;
  if (pending.size > 0 || !helper) return;
  helper.unref();
  helper.channel?.unref();
}

function startHelper(): ChildProcess {
  const env = { ...process.env };
  delete env.NODE_OPTIONS;
  const started = spawn(process.execPath, [HELPER_SCRIPT], {
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    serialization: 'advanced',
    env,
  });
  started.on('message', (message: unknown) => route(message));
  started.once('exit', (code, signal) => loseHelper(started, `exited (code ${code}, signal ${signal})`));
  started.on('error', (error) => loseHelper(started, `failed: ${error.message}`));
  started.unref();
  started.channel?.unref();
  helper = started;
  return started;
}

function sendTo(link: ChildProcess, message: Record<string, unknown>): void {
  // The callback takes a refused send; without it the failure would be an 'error' event on the helper.
  link.send(message, (error) => {
    if (error) loseHelper(link, `refused a message: ${error.message}`);
  });
}

function route(message: unknown): void {
  if (!isReply(message)) {
    console.error('[spawn-helper] a reply without an op and a request id was dropped');
    return;
  }
  pending.get(message.id)?.onReply(message);
}

function isReply(message: unknown): message is HelperReply {
  if (typeof message !== 'object' || message === null) return false;
  const fields: { op?: unknown; id?: unknown } = message;
  return typeof fields.op === 'string' && typeof fields.id === 'number';
}

function loseHelper(lost: ChildProcess, how: string): void {
  if (helper !== lost) return;
  helper = null;
  const cause = new Error(`the spawn helper (pid ${lost.pid ?? 'none'}) ${how} with ${pending.size} request(s) unanswered`);
  console.error(`[spawn-helper] ${cause.message}; the next request starts a new one`);
  const orphans = [...pending.values()];
  pending.clear();
  for (const orphan of orphans) orphan.onHelperLost(cause);
}
