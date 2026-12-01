/**
 * spawn, run by the spawn helper: a RemoteChild answers what callers read of a ChildProcess — stdout and
 * stderr as Readables, stdin as a Writable, pid, exitCode, signalCode, kill(), and the 'spawn', 'error',
 * 'exit' and 'close' events — while the fork happens outside this process. stdout and stderr are always
 * piped; stdin is piped unless stdio[0] is 'ignore', and with it ignored what is written to stdin is dropped.
 */
import { EventEmitter } from 'node:events';
import { Readable, Writable } from 'node:stream';

import { finishRequest, HELPER_LOST_CODE, sendToRequest, startRequest, type HelperReply } from './helper-link.js';

export type HelperSpawnOptions = {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  stdio?: 'pipe' | readonly ['pipe' | 'ignore', 'pipe', 'pipe'];
};

type ChildError = Error & { code?: string; errno?: number; syscall?: string; path?: string };

export class RemoteChild extends EventEmitter {
  // read() is Node asking for more because the reader drained below its mark: only then are the bytes
  // pushed so far acknowledged, so a paused reader leaves the helper's window full and the child paused.
  readonly stdout = new Readable({ read: () => this.#acknowledge('stdout') });
  readonly stderr = new Readable({ read: () => this.#acknowledge('stderr') });
  readonly stdin: Writable;
  pid: number | undefined;
  exitCode: number | null = null;
  signalCode: string | null = null;
  killed = false;
  #requestId = 0;
  #hasFailedToStart = false;
  readonly #unacknowledged = { stdout: 0, stderr: 0 };

  constructor(file: string, args: readonly string[], options: HelperSpawnOptions) {
    super();
    const requestId = startRequest(
      { onReply: (reply) => this.#receive(reply), onHelperLost: (cause) => this.#lose(cause) },
      {
        op: 'spawn',
        file,
        args: [...args],
        options: {
          cwd: options.cwd ?? process.cwd(),
          env: { ...(options.env ?? process.env) },
          stdin: options.stdio === undefined || options.stdio === 'pipe' || options.stdio[0] === 'pipe',
        },
      },
    );
    this.#requestId = requestId;
    this.stdin = new Writable({
      write(chunk: Buffer, _encoding, callback) {
        sendToRequest(requestId, { op: 'stdin', data: chunk });
        callback();
      },
      final(callback) {
        sendToRequest(requestId, { op: 'stdin-end' });
        callback();
      },
    });
  }

  kill(signal: NodeJS.Signals | number = 'SIGTERM'): boolean {
    if (this.exitCode !== null || this.signalCode !== null) return false;
    this.killed = true;
    sendToRequest(this.#requestId, { op: 'kill', signal });
    return true;
  }

  #receive(reply: HelperReply): void {
    switch (reply.op) {
      case 'spawned':
        this.pid = typeof reply.pid === 'number' ? reply.pid : undefined;
        this.emit('spawn');
        return;
      case 'stdout':
        this.#deliver('stdout', reply.data);
        return;
      case 'stderr':
        this.#deliver('stderr', reply.data);
        return;
      case 'stdin-error':
        this.stdin.destroy(readError(reply.error));
        return;
      case 'error':
        if (this.pid === undefined) this.#hasFailedToStart = true;
        this.emit('error', readError(reply.error));
        return;
      case 'close':
        this.#close(typeof reply.code === 'number' ? reply.code : null, typeof reply.signal === 'string' ? reply.signal : null);
        return;
      default:
        console.error(`[spawn-helper] an unknown reply '${reply.op}' for request ${reply.id}`);
    }
  }

  #close(code: number | null, signal: string | null): void {
    finishRequest(this.#requestId);
    this.exitCode = code;
    this.signalCode = signal;
    this.stdout.push(null);
    this.stderr.push(null);
    // A child that never started gets 'error' then 'close' from Node, and no 'exit'.
    if (!this.#hasFailedToStart) this.emit('exit', code, signal);
    // 'close' follows the streams' own 'end', as Node's does: their end is flushed on a tick before setImmediate.
    setImmediate(() => this.emit('close', code, signal));
  }

  #deliver(streamName: 'stdout' | 'stderr', data: unknown): void {
    const bytes = toBuffer(data);
    if (!bytes) return;
    this.#unacknowledged[streamName] += bytes.length;
    if (this[streamName].push(bytes)) this.#acknowledge(streamName);
  }

  #acknowledge(streamName: 'stdout' | 'stderr'): void {
    const bytes = this.#unacknowledged[streamName];
    if (bytes === 0) return;
    this.#unacknowledged[streamName] = 0;
    sendToRequest(this.#requestId, { op: 'ack', stream: streamName, bytes });
  }

  #lose(cause: Error): void {
    this.stdout.push(null);
    this.stderr.push(null);
    const error: ChildError = new Error(cause.message);
    error.code = HELPER_LOST_CODE;
    if (this.listenerCount('error') > 0) {
      this.emit('error', error);
      return;
    }
    console.error(`[spawn-helper] a child with no error listener lost its helper: ${cause.message}`);
  }
}

export function spawnViaHelper(file: string, args: readonly string[] = [], options: HelperSpawnOptions = {}): RemoteChild {
  return new RemoteChild(file, args, options);
}

function toBuffer(data: unknown): Buffer | null {
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof Uint8Array) return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  return null;
}

function readError(value: unknown): ChildError {
  const fields: { message?: unknown; code?: unknown; errno?: unknown; syscall?: unknown; path?: unknown } =
    typeof value === 'object' && value !== null ? value : {};
  const error: ChildError = new Error(typeof fields.message === 'string' ? fields.message : 'the child failed');
  if (typeof fields.code === 'string') error.code = fields.code;
  if (typeof fields.errno === 'number') error.errno = fields.errno;
  if (typeof fields.syscall === 'string') error.syscall = fields.syscall;
  if (typeof fields.path === 'string') error.path = fields.path;
  return error;
}
