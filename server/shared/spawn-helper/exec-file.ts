/**
 * execFile, run by the spawn helper: the same options, the same answer and the same failure fields
 * (a numeric code for an exit, a string code for a refused spawn or ERR_CHILD_PROCESS_STDIO_MAXBUFFER,
 * signal for a timeout or an outside kill), with the fork made outside this process. `input` is written
 * to the child's stdin and closed; without it stdin is left as execFile leaves it.
 */
import { finishRequest, HELPER_LOST_CODE, startRequest, type HelperReply } from './helper-link.js';

export type HelperExecOptions = {
  timeout?: number;
  killSignal?: NodeJS.Signals;
  maxBuffer?: number;
  env?: NodeJS.ProcessEnv;
  cwd?: string;
  input?: string;
};

export type HelperExecResult = { stdout: string; stderr: string };

type HelperExecFailure = {
  code: number | string | null;
  signal: string | null;
  killed: boolean;
  stdout: string;
  stderr: string;
};

/** The one way execFileViaHelper rejects, carrying execFile's failure fields. */
export class HelperExecError extends Error {
  readonly code: number | string | null;
  readonly signal: string | null;
  readonly killed: boolean;
  readonly stdout: string;
  readonly stderr: string;

  constructor(message: string, failure: HelperExecFailure) {
    super(message);
    this.name = 'HelperExecError';
    this.code = failure.code;
    this.signal = failure.signal;
    this.killed = failure.killed;
    this.stdout = failure.stdout;
    this.stderr = failure.stderr;
  }
}

export function execFileViaHelper(
  file: string,
  args: readonly string[],
  options: HelperExecOptions = {},
): Promise<HelperExecResult> {
  return new Promise((resolve, reject) => {
    let requestId = 0;
    const handler = {
      onReply(reply: HelperReply): void {
        if (reply.op !== 'exec-done') return;
        finishRequest(requestId);
        const stdout = typeof reply.stdout === 'string' ? reply.stdout : '';
        const stderr = typeof reply.stderr === 'string' ? reply.stderr : '';
        if (reply.error === null || reply.error === undefined) {
          resolve({ stdout, stderr });
          return;
        }
        reject(readFailure(reply.error, stdout, stderr));
      },
      onHelperLost(cause: Error): void {
        reject(new HelperExecError(cause.message, { code: HELPER_LOST_CODE, signal: null, killed: false, stdout: '', stderr: '' }));
      },
    };
    try {
      requestId = startRequest(handler, { op: 'exec', file, args: [...args], options: execOptions(options) });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      reject(new HelperExecError(message, { code: null, signal: null, killed: false, stdout: '', stderr: '' }));
    }
  });
}

/** The options as the helper's execFile takes them: no undefined key, env and cwd the caller's own. */
function execOptions(options: HelperExecOptions): Record<string, unknown> {
  const sent: Record<string, unknown> = {
    env: { ...(options.env ?? process.env) },
    cwd: options.cwd ?? process.cwd(),
  };
  if (options.timeout !== undefined) sent.timeout = options.timeout;
  if (options.killSignal !== undefined) sent.killSignal = options.killSignal;
  if (options.maxBuffer !== undefined) sent.maxBuffer = options.maxBuffer;
  if (options.input !== undefined) sent.input = options.input;
  return sent;
}

function readFailure(failure: unknown, stdout: string, stderr: string): HelperExecError {
  const fields: { message?: unknown; code?: unknown; signal?: unknown; killed?: unknown } =
    typeof failure === 'object' && failure !== null ? failure : {};
  const code = typeof fields.code === 'number' || typeof fields.code === 'string' ? fields.code : null;
  return new HelperExecError(typeof fields.message === 'string' ? fields.message : 'the child failed', {
    code,
    signal: typeof fields.signal === 'string' ? fields.signal : null,
    killed: fields.killed === true,
    stdout,
    stderr,
  });
}
