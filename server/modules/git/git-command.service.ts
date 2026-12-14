import spawn from 'cross-spawn';

type GitCommandResult = {
  stdout: string;
  stderr: string;
  /** True when stdout reached `maxStdoutBytes`: the command was stopped and `stdout` holds only its head. */
  isStdoutTruncated: boolean;
};

type GitCommandOptions = {
  cwd?: string;
  /** Keep at most this many bytes of stdout, then stop the command; unset keeps all of it. */
  maxStdoutBytes?: number;
};

/**
 * What a failed git command carries: the exit code and both streams ride on the Error so callers can classify it.
 * Used by git-repository.service.ts, which reads `stderr` to tell "not a git repository" from a real failure.
 */
export type GitCommandFailure = Error & {
  code?: number | null;
  stdout?: string;
  stderr?: string;
};

/**
 * Runs a command without a shell and resolves with both streams once it exits 0; any other exit rejects
 * with an Error that carries `code`, `stdout` and `stderr`. A caller that prints a file's contents passes
 * `maxStdoutBytes`: output past it is never held, the command is stopped, and the head resolves with
 * `isStdoutTruncated` set (a committed blob can be any size, and unbounded output is held whole in the server).
 * Used by git.routes.ts for every git command its handlers run, and by git-repository.service.ts and
 * git-status.service.ts for the commands under the status and diff readers.
 */
export function spawnAsync(
  command: string,
  args: string[],
  options: GitCommandOptions = {},
): Promise<GitCommandResult> {
  const { maxStdoutBytes = Number.POSITIVE_INFINITY, ...spawnOptions } = options;
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      ...spawnOptions,
      shell: false,
    });

    const stdoutChunks: Buffer[] = [];
    let stdoutBytes = 0;
    let isStdoutTruncated = false;
    let stderr = '';

    child.stdout?.on('data', (data: Buffer) => {
      if (isStdoutTruncated) return;
      const room = maxStdoutBytes - stdoutBytes;
      if (data.length <= room) {
        stdoutChunks.push(data);
        stdoutBytes += data.length;
        return;
      }
      stdoutChunks.push(data.subarray(0, room));
      stdoutBytes += room;
      isStdoutTruncated = true;
      // The head is all the caller asked for; the rest is never produced.
      child.kill();
    });

    child.stderr?.on('data', (data) => {
      stderr += data.toString();
    });

    child.on('error', (error) => {
      reject(error);
    });

    child.on('close', (code) => {
      // Decoded once at the end, so a character split across two chunks is not mangled.
      const stdout = Buffer.concat(stdoutChunks).toString('utf8');
      // A command stopped for its size ends by signal; its head is still the answer.
      if (code === 0 || isStdoutTruncated) {
        resolve({ stdout, stderr, isStdoutTruncated });
        return;
      }

      const error: GitCommandFailure = new Error(`Command failed: ${command} ${args.join(' ')}`);
      error.code = code;
      error.stdout = stdout;
      error.stderr = stderr;
      reject(error);
    });
  });
}
