// The spawn helper: a small Node process that forks every child the CloudCLI server asks it for.
//
// Why it exists: child_process.spawn forks on the thread that runs the caller's event loop, and the kernel copies
// the caller's page tables before fork returns. In the server (hundreds of MB, 900 MB after a day) that holds every
// chat socket for milliseconds per child; here, in a process of a few tens of MB with no server module loaded, the
// same fork costs a fraction of that and blocks nobody. It imports Node built-ins only, on purpose: anything heavier
// would grow the very page tables this process exists to keep small.
//
// The server's side is helper-link.ts: one message per request over the IPC channel (advanced serialization, so
// output travels as bytes), every message naming its request id. The server going away is an event, never polled:
// on 'disconnect' the helper ends its children and exits.
import { execFile, spawn } from 'node:child_process';

const children = new Map();

// How many bytes of one child stream may be relayed and not yet taken by the server's reader. Past it the
// child's pipe is paused, so a reader that pauses stops the child as a native pipe would (64 KiB there),
// instead of piling the child's whole output into the server's heap.
const STREAM_WINDOW_BYTES = 256 * 1024;

function send(message) {
  if (process.connected) process.send(message);
}

/** An Error as plain fields: an Error's own properties do not survive the channel whole. */
function describe(error) {
  return {
    message: String(error?.message ?? error),
    code: error?.code,
    errno: error?.errno,
    syscall: error?.syscall,
    path: error?.path,
    signal: error?.signal,
    killed: error?.killed,
  };
}

/** execFile, answered once with its stdout, stderr and error: the server's door keeps execFile's own semantics. */
function runExec({ id, file, args, options }) {
  const { input, ...execOptions } = options;
  try {
    const child = execFile(file, args, { ...execOptions, encoding: 'utf8', windowsHide: true }, (error, stdout, stderr) => {
      children.delete(id);
      send({ op: 'exec-done', id, stdout, stderr, error: error ? describe(error) : null });
    });
    children.set(id, child);
    if (input !== undefined) {
      // A child that exits before reading its input leaves an EPIPE here; its exit is the answer, not this.
      child.stdin?.on('error', () => {});
      child.stdin?.end(input);
    }
  } catch (error) {
    // A refused spawn (an argument with a NUL byte) throws before any child exists.
    send({ op: 'exec-done', id, stdout: '', stderr: '', error: describe(error) });
  }
}

/** spawn, relayed as events: stdout, stderr, stdin and kill cross the channel while the child runs. */
function runSpawn({ id, file, args, options }) {
  let child;
  try {
    child = spawn(file, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: [options.stdin ? 'pipe' : 'ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
  } catch (error) {
    send({ op: 'error', id, error: describe(error) });
    send({ op: 'close', id, code: null, signal: null });
    return;
  }
  children.set(id, child);
  child.on('spawn', () => send({ op: 'spawned', id, pid: child.pid }));
  child.on('error', (error) => send({ op: 'error', id, error: describe(error) }));
  child.windows = { stdout: relay(id, child.stdout, 'stdout'), stderr: relay(id, child.stderr, 'stderr') };
  child.stdin?.on('error', (error) => send({ op: 'stdin-error', id, error: describe(error) }));
  child.on('close', (code, signal) => {
    children.delete(id);
    send({ op: 'close', id, code, signal });
  });
}

/** Relays one stream's chunks, pausing it while the server holds a full window unread; answers its window. */
function relay(id, stream, op) {
  const window = { unacknowledged: 0, stream };
  stream.on('data', (data) => {
    send({ op, id, data });
    window.unacknowledged += data.length;
    if (window.unacknowledged >= STREAM_WINDOW_BYTES) stream.pause();
  });
  return window;
}

/** The server's reader took `bytes` of a stream: the window reopens and a paused stream flows again. */
function acknowledge(child, streamName, bytes) {
  const window = child?.windows?.[streamName];
  if (!window || typeof bytes !== 'number') return;
  window.unacknowledged = Math.max(0, window.unacknowledged - bytes);
  if (window.unacknowledged < STREAM_WINDOW_BYTES && window.stream.isPaused()) window.stream.resume();
}

process.on('message', (message) => {
  switch (message?.op) {
    case 'exec':
      runExec(message);
      return;
    case 'spawn':
      runSpawn(message);
      return;
    case 'stdin':
      children.get(message.id)?.stdin?.write(message.data);
      return;
    case 'stdin-end':
      children.get(message.id)?.stdin?.end();
      return;
    case 'kill':
      children.get(message.id)?.kill(message.signal);
      return;
    case 'ack':
      acknowledge(children.get(message.id), message.stream, message.bytes);
      return;
    default:
      console.error('[spawn-helper] an unknown request: ' + String(message?.op));
  }
});

process.on('disconnect', () => {
  for (const child of children.values()) child.kill('SIGTERM');
  process.exit(0);
});
