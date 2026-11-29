import { execFile } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { userFacingEnv } from '@/shared/child-env.js';
import { AppError } from '@/shared/utils.js';

/**
 * The Code Mode switches are the operator's: one flag file per kind under `~/.claude/state/code_mode/`. The
 * verb `~/.claude/scripts/code-mode` is their ONE reader and writer. `set` is the only writer, and it refuses
 * a soul or a chat at the real flag directory, which is why the card passes `--by app:card` as its door.
 *
 * This module reads and writes NO flag file and holds NO list of kinds. It asks the verb and answers what the
 * verb printed, so a kind a later plan adds reaches the card with no change here. The verb's environment is
 * `userFacingEnv()` whole, so a probe server started with `CODE_MODE_FLAG_DIR` on a scratch folder flips the
 * scratch flags.
 *
 * `settings.service.ts` delegates `getCodeMode` and `setCodeMode` here verbatim, the routes are GET and PUT
 * `/api/settings/code-mode` in `settings.routes.ts`, and the card is `RunnerCodeModeRow.tsx` over
 * `src/shared/hooks/useCodeMode.ts`.
 */

const execFileAsync = promisify(execFile);

/** The verb that owns every Code Mode flag. Absolute, so `PATH` is not consulted. */
const CODE_MODE_VERB = path.join(os.homedir(), '.claude', 'scripts', 'code-mode');

/** The ceiling for one verb call: the status runs the sandbox's selfcheck and folds a week of launch records. */
const VERB_TIMEOUT_MS = 15_000;

/** The `--by` value the card passes to `set`. */
const OPERATOR_DOOR = 'app:card';

/** The verb's exit code for a kind it does not know. It refuses before writing, so nothing moved. */
const UNKNOWN_KIND_EXIT = 2;

/** One kind as the verb states it: its label, its own words, its position, and its report line. */
export type CodeModeKindStatus = { kind: string; label: string; says: string; enabled: boolean; report: string };

/**
 * The card's whole answer. All three `null` means the verb could not be asked, which is neither off nor
 * not ready.
 */
export type CodeModeState = { ready: boolean | null; why: string | null; kinds: CodeModeKindStatus[] | null };

/** The answer when the verb could not be asked: all three fields `null`, never a guessed position. */
const UNASKED: CodeModeState = { ready: null, why: null, kinds: null };

/**
 * Narrow one entry of `kinds` to `CodeModeKindStatus`, or `null` when any of its five fields is missing or
 * mistyped.
 */
function parseKindStatus(entry: unknown): CodeModeKindStatus | null {
  if (typeof entry !== 'object' || entry === null) return null;
  const { kind, label, says, enabled, report } = entry as Record<string, unknown>;
  if (
    typeof kind !== 'string' || typeof label !== 'string' || typeof says !== 'string'
    || typeof enabled !== 'boolean' || typeof report !== 'string'
  ) {
    return null;
  }
  return { kind, label, says, enabled, report };
}

/**
 * Narrow one parsed JSON value to `CodeModeState`, or `null` when any field is missing or mistyped, in any
 * kind entry too. A partly-typed answer is not trusted field by field. Each kind is rebuilt from its five
 * fields alone, so an extra key the verb prints never reaches the card.
 */
function parseCodeModeStatus(parsed: unknown): CodeModeState | null {
  if (typeof parsed !== 'object' || parsed === null) return null;
  const { ready, why, kinds } = parsed as Record<string, unknown>;
  if (typeof ready !== 'boolean' || typeof why !== 'string' || !Array.isArray(kinds)) return null;
  const list: CodeModeKindStatus[] = [];
  for (const entry of kinds) {
    const kind = parseKindStatus(entry);
    if (kind === null) return null;
    list.push(kind);
  }
  return { ready, why, kinds: list };
}

/**
 * Read the verb's typed answer, which is its last line, parsed and narrowed. Anything that is not a typed
 * status throws, and the caller decides what the failure means.
 */
function lastStatusLine(stdout: string | Buffer): CodeModeState {
  const line = String(stdout).trim().split('\n').pop() ?? '';
  const state = parseCodeModeStatus(JSON.parse(line));
  if (state === null) throw new Error('code-mode printed no typed status line');
  return state;
}

/**
 * Run the verb with `args` under the timeout and the whole user-facing environment, and answer its typed
 * status line. Any failure rejects, and the callers decide what it means.
 */
async function runVerb(args: string[]): Promise<CodeModeState> {
  const { stdout } = await execFileAsync(CODE_MODE_VERB, args, {
    timeout: VERB_TIMEOUT_MS,
    env: userFacingEnv(),
    cwd: os.homedir(),
  });
  return lastStatusLine(stdout);
}

/**
 * The exit code and stderr of a failed verb run, read off the error object with each field narrowed by type.
 * `code` is a number only when the child exited with one. `stderr` is text whether execFile handed it over
 * as a string or a Buffer.
 */
function verbExit(error: unknown): { code: number | null; stderr: string } {
  if (typeof error !== 'object' || error === null) return { code: null, stderr: '' };
  const { code, stderr } = error as Record<string, unknown>;
  let text = '';
  if (typeof stderr === 'string') text = stderr;
  else if (Buffer.isBuffer(stderr)) text = stderr.toString();
  return { code: typeof code === 'number' ? code : null, stderr: text };
}

/**
 * The Code Mode state for the card, from `code-mode --status`. Never throws and never caches. A failure is
 * logged and answered as `UNASKED`, a fresh copy each time, so it is never read as off or not ready.
 */
export async function getCodeModeState(): Promise<CodeModeState> {
  try {
    return await runVerb(['--status']);
  } catch (error) {
    console.error('code-mode --status failed:', error instanceof Error ? error.message : error);
    return { ...UNASKED };
  }
}

/**
 * Set one kind on or off through `code-mode set`, and answer with the status the verb printed after the
 * write, never with the input, so the position the card draws is the one on disk. A kind the verb does not
 * know is a 400 carrying the verb's own words, and nothing moved. Any other failure is a 502 and is logged
 * with the kind.
 */
export async function setCodeModeState(kindInput: unknown, enabledInput: unknown): Promise<CodeModeState> {
  if (typeof kindInput !== 'string' || kindInput === '' || typeof enabledInput !== 'boolean') {
    throw new AppError('kind must be a non-empty string and enabled a boolean', {
      code: 'INVALID_CODE_MODE_STATE',
      statusCode: 400,
    });
  }
  try {
    // `--` ends the options: a kind spelled like a flag (`--status`) is read by the verb as a kind it does
    // not know, never as an option.
    return await runVerb(['set', '--by', OPERATOR_DOOR, '--', kindInput, enabledInput ? 'on' : 'off']);
  } catch (error) {
    const exit = verbExit(error);
    if (exit.code === UNKNOWN_KIND_EXIT) {
      throw new AppError(exit.stderr.trim() || `unknown Code Mode kind: ${kindInput}`, {
        code: 'UNKNOWN_CODE_MODE_KIND',
        statusCode: 400,
      });
    }
    const message = error instanceof Error ? error.message : String(error);
    console.error(`code-mode set ${kindInput} failed:`, message);
    throw new AppError(`code-mode set ${kindInput} failed: ${message}`, {
      code: 'CODE_MODE_VERB_FAILED',
      statusCode: 502,
    });
  }
}

/**
 * A diagnosis's Code Mode, answered by `code-mode config --diagnosis` (the house's `code_mode/diagnosis.py`) with the
 * servers map on stdin. On, it is the house's `cm` stanza, its prompt and its env; off is today's launch, unchanged
 * (INV-78). Any fault (the verb failing, an answer later than `VERB_TIMEOUT_MS`, a line that is not the contract) is off,
 * with one log line, as is the house's own off with its reason (the switch off, Haiku, not ready).
 *
 * Consumer: Cerberus's `diagnosis-code-mode.ts`.
 */
export type DiagnosisCodeModeLaunch =
  | { on: false }
  | { on: true; server: unknown; prompt: string; env: Record<string, string> };

/** The most a diagnosis's answer may print: one JSON line holding a prompt of a few kilobytes. */
const DIAGNOSIS_OUTPUT_MAX_BYTES = 1024 * 1024;

export async function diagnosisCodeModeLaunch(input: {
  diagnosisId: string;
  cwd: string;
  model: string;
  servers: Record<string, unknown>;
}): Promise<DiagnosisCodeModeLaunch> {
  // One argv word with =, so a model word can never be read as a flag of its own.
  const argv = ['config', '--diagnosis', input.diagnosisId, '--cwd', input.cwd, `--model=${input.model}`];
  let stdout: string;
  try {
    stdout = await runVerbWithStdin(argv, JSON.stringify(input.servers));
  } catch (error) {
    return launchesAsToday(input.diagnosisId, `the house did not answer: ${error instanceof Error ? error.message : String(error)}`);
  }
  const answer = readDiagnosisAnswer(stdout);
  return answer.on ? answer : launchesAsToday(input.diagnosisId, answer.why);
}

function launchesAsToday(diagnosisId: string, why: string): { on: false } {
  console.log(`[code-mode] diagnosis ${diagnosisId} launches without Code Mode: ${why.slice(0, 300)}`);
  return { on: false };
}

/** The verb's last non-empty line read at the edge, every field checked. */
function readDiagnosisAnswer(stdout: string): Extract<DiagnosisCodeModeLaunch, { on: true }> | { on: false; why: string } {
  const line = stdout.split('\n').map((text) => text.trim()).filter(Boolean).at(-1) ?? '';
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return { on: false, why: `the house's answer is not JSON: ${line.slice(0, 200)}` };
  }
  if (typeof parsed !== 'object' || parsed === null) return { on: false, why: "the house's answer is not an object" };
  const { on, why, server, prompt, env } = parsed as Record<string, unknown>;
  if (on === false) return { on: false, why: typeof why === 'string' && why ? why : 'the house answered off with no reason' };
  if (on !== true || typeof server !== 'object' || server === null || typeof prompt !== 'string' || !isStringRecord(env)) {
    return { on: false, why: "the house's on answer lacks its server, prompt or env" };
  }
  return { on: true, server, prompt, env };
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && Object.values(value).every((item) => typeof item === 'string');
}

/** The verb with `stdin` on its standard input, under the timeout and the whole user-facing environment. */
function runVerbWithStdin(args: string[], stdin: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      CODE_MODE_VERB,
      args,
      { timeout: VERB_TIMEOUT_MS, maxBuffer: DIAGNOSIS_OUTPUT_MAX_BYTES, env: userFacingEnv(), cwd: os.homedir() },
      (error, stdout) => (error ? reject(error) : resolve(stdout))
    );
    // A verb that exits before reading closes the pipe: that error is the answer's, and the exit follows it.
    child.stdin?.on('error', reject);
    child.stdin?.end(stdin);
  });
}
