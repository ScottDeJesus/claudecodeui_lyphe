//----------------- DOC STORE RULES ------------
// The Rules screen's reader of the doc store's rule rows. The store's one door is its CLI: run with execFile and an argument array
// (never a shell), it answers one JSON line on stdout and says a refusal on stderr. A door that does not answer (program missing,
// out of time, exiting non-zero) is a `DocstoreDoorError` carrying the door's own sentence; the routes turn it into 502.

import { execFile, type ExecFileException } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

import type { DocstoreRule, DocstoreRuleBody } from '@/shared/rules-types.js';

/** The store row kind the Rules screen cites: every list, read and retire here is of this kind alone. */
const CITED_KIND = 'rule';

const DOOR_TIMEOUT_MS = 30_000;
const DOOR_MAX_BUFFER_BYTES = 64 * 1024 * 1024;
// The store refuses `get` of an unknown or retired token with exit 2: that is "no such rule", not a door that failed.
const REFUSED_EXIT_CODE = 2;
const RULE_TOKEN_PATTERN = /^INV-\d+$/;
const RETIRE_REASON = 'Removed by the operator on the Rules screen';
const RETIRE_ACTOR = 'operator:rules-screen';

export class DocstoreDoorError extends Error {
  readonly exitCode: number | null;

  constructor(message: string, exitCode: number | null) {
    super(message);
    this.name = 'DocstoreDoorError';
    this.exitCode = exitCode;
  }
}

/** Every rule row of the store (`docstore list --kind rule`), in the store's order. */
export async function listDocstoreRules(): Promise<DocstoreRule[]> {
  const answer = parseAnswer(await runDocstore(['list', '--kind', CITED_KIND]), 'list');
  const rows = answer.rows;
  if (!Array.isArray(rows)) throw new DocstoreDoorError('docstore list answered no rows array', null);
  return rows.map((row) => toRule(requireRecord(row, 'a list row')));
}

/** One rule row read whole, or null when the token is not a rule row (malformed, unknown, retired or of another kind). */
export async function readDocstoreRule(token: string): Promise<DocstoreRuleBody | null> {
  if (!RULE_TOKEN_PATTERN.test(token)) return null;
  let stdout: string;
  try {
    stdout = await runDocstore(['get', token]);
  } catch (error) {
    if (error instanceof DocstoreDoorError && error.exitCode === REFUSED_EXIT_CODE) return null;
    throw error;
  }
  const row = requireRecord(parseAnswer(stdout, 'get').row, 'the get row');
  if (row.invariant_kind !== CITED_KIND) return null;
  return {
    ...toRule(row),
    body: requireString(row, 'body'),
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : null,
  };
}

/**
 * Retires a rule row on the operator's word; false when the token is not a rule row, so nothing else can be retired here. A row
 * retired by another press between the read and the retire is refused with exit 2, and that too is "not a rule row" (false).
 */
export async function retireDocstoreRule(token: string): Promise<boolean> {
  if ((await readDocstoreRule(token)) === null) return false;
  try {
    await runDocstore(['retire', token, '--reason', RETIRE_REASON, '--actor', RETIRE_ACTOR]);
  } catch (error) {
    if (error instanceof DocstoreDoorError && error.exitCode === REFUSED_EXIT_CODE) return false;
    throw error;
  }
  return true;
}

// Read at each call, so a stand-in named for one run (DOCSTORE_BIN) never outlives it.
function docstoreProgram(): string {
  return process.env.DOCSTORE_BIN || path.join(os.homedir(), '.claude', 'scripts', 'docstore');
}

function runDocstore(args: readonly string[]): Promise<string> {
  const program = docstoreProgram();
  return new Promise((resolve, reject) => {
    execFile(
      program,
      [...args],
      { timeout: DOOR_TIMEOUT_MS, maxBuffer: DOOR_MAX_BUFFER_BYTES, encoding: 'utf8' },
      (error, stdout, stderr) => {
        if (error) {
          reject(describeDoorFailure(program, args[0] ?? '', error, stderr));
          return;
        }
        resolve(stdout);
      },
    );
  });
}

function describeDoorFailure(program: string, verb: string, error: ExecFileException, stderr: string): DocstoreDoorError {
  const exitCode = typeof error.code === 'number' ? error.code : null;
  const sentence = stderr.trim();
  if (sentence) return new DocstoreDoorError(sentence, exitCode);
  if (error.killed) return new DocstoreDoorError(`docstore ${verb} did not answer within ${DOOR_TIMEOUT_MS / 1000} s`, exitCode);
  return new DocstoreDoorError(`docstore ${verb} (${program}) failed: ${error.message}`, exitCode);
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseAnswer(stdout: string, verb: string): JsonRecord {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new DocstoreDoorError(`docstore ${verb} answered no JSON: ${stdout.trim().slice(0, 200)}`, null);
  }
  return requireRecord(parsed, `the ${verb} answer`);
}

function requireRecord(value: unknown, what: string): JsonRecord {
  if (!isRecord(value)) throw new DocstoreDoorError(`docstore answered ${what} that is not an object`, null);
  return value;
}

function requireString(row: JsonRecord, key: string): string {
  const value = row[key];
  if (typeof value !== 'string') throw new DocstoreDoorError(`docstore row ${String(row.token)} has no string ${key}`, null);
  return value;
}

function toRule(row: JsonRecord): DocstoreRule {
  const pkg = requireRecord(row.package, `the package of ${String(row.token)}`);
  const governs = Array.isArray(row.governs) ? row.governs.filter((file): file is string => typeof file === 'string') : [];
  return {
    token: requireString(row, 'token'),
    title: requireString(row, 'title'),
    repo: requireString(pkg, 'repo'),
    packagePath: requireString(pkg, 'path'),
    packageName: requireString(pkg, 'name'),
    governs,
  };
}
