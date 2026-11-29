/**
 * The resident engine: one `transcript-engine serve` process the door keeps, answering each verb its
 * header lists, one request per stdin line. Its other side is rust/transcript-engine/src/serve.rs.
 *
 * Before every call the launch key is read: the binary (TRANSCRIPT_ENGINE_BIN, else the default),
 * TRANSCRIPT_ENGINE_THREADS, and the binary's mtime and size from one stat. A key that differs from the
 * running resident's retires it (its stdin is closed, so it answers what it was sent and exits) and a
 * new resident serves the call, so a rebuilt binary and a changed width are live at the next call.
 * Nothing watches the resident on a clock: its close event and the next call are the only triggers. A
 * resident that closes with calls unanswered hands each to a fresh resident once; a second loss rejects.
 * The child and its pipes are ref'd only while a call is pending, so a script that imports the door exits.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import { Socket } from 'node:net';

import type { AnyRecord } from '@/shared/types.js';
import { AppError } from '@/shared/utils.js';

import {
  TRANSCRIPT_ENGINE_PROTOCOL,
  engineBinaryPath,
  lastLineOf,
  parseJsonObject,
  protocolFailure,
  spawnRefusal,
  stale,
  threadArguments,
  unavailable,
} from './engine-process.js';
import { SERVE_VERB, parseControl, readLines, serveHeaderOf, type ServeHeader } from './engine-serve-lines.js';
import { recordEngineBroken, recordEngineReady } from './engine-status.js';
import type { ResidentEngineVerb } from './transcript-engine.types.js';

/** A call is sent once, and once more to a fresh resident when the first one closes before answering it. */
const MAX_SENDS_PER_CALL = 2;

export type EngineRequest = { args?: string[]; job?: unknown };

type PendingCall = {
  id: number;
  verb: ResidentEngineVerb;
  line: string;
  sends: number;
  records: AnyRecord[];
  /** A record the door could not read; the call rejects with it when its done line arrives. */
  failure: AppError | null;
  resolve: (records: AnyRecord[]) => void;
  reject: (error: Error) => void;
};

type LaunchKey = { key: string; binary: string; threads: string[] };

type Resident = {
  key: string;
  binary: string;
  child: ChildProcessWithoutNullStreams;
  header: ServeHeader | null;
  /** Calls held until the header arrives, so each is checked against its verbs before it is sent. */
  waiting: PendingCall[];
  /** Calls written to stdin and not yet answered, in the order sent, which is the order they are answered. */
  sent: PendingCall[];
  isRetired: boolean;
  spawnError: Error | null;
  lastStderrLine: string;
};

let current: Resident | null = null;
let lastRequestId = 0;
/** Set when a resident closed unexpectedly: until an answer arrives, a new resident's header alone does not read as a recovery. */
let isRecoveringFromLoss = false;

/** One request to the resident; resolves with its records, in order, when its done line arrives. */
export function callEngine(verb: ResidentEngineVerb, request: EngineRequest): Promise<AnyRecord[]> {
  lastRequestId += 1;
  const id = lastRequestId;
  const line = JSON.stringify({ id, verb, args: request.args ?? [], job: request.job ?? null }) + '\n';
  return new Promise((resolve, reject) => {
    dispatch({ id, verb, line, sends: 0, records: [], failure: null, resolve, reject });
  });
}

/** Starts a resident when none is alive for the current launch key. Never throws: a refusal goes to the status. */
export function launchResident(): void {
  const launch = readLaunchKey();
  if (launch instanceof AppError) {
    return;
  }
  residentFor(launch);
}

function dispatch(call: PendingCall): void {
  const launch = readLaunchKey();
  if (launch instanceof AppError) {
    call.reject(launch);
    return;
  }
  const resident = residentFor(launch);
  call.sends += 1;
  // A resend starts clean: a resident that died mid-answer leaves partial records that are not this answer's.
  call.records = [];
  call.failure = null;
  if (resident.header === null) {
    resident.waiting.push(call);
  } else {
    send(resident, resident.header, call);
  }
  holdWhileBusy(resident);
}

function readLaunchKey(): LaunchKey | AppError {
  const binary = engineBinaryPath();
  const stat = fs.statSync(binary, { throwIfNoEntry: false });
  if (stat === undefined) {
    return unavailable(`There is no transcript engine at ${binary}.`);
  }
  const threads = threadArguments();
  if (threads instanceof AppError) {
    return threads;
  }
  return { binary, threads, key: JSON.stringify([binary, threads, stat.mtimeMs, stat.size]) };
}

/** The resident for this key: the running one, or a new one after the old is retired. Calls the old still held move over. */
function residentFor(launch: LaunchKey): Resident {
  let handedOver: PendingCall[] = [];
  if (current !== null && current.key !== launch.key) {
    handedOver = retire(current);
  }
  current ??= spawnResident(launch);
  current.waiting.push(...handedOver);
  return current;
}

/** Closes the resident's stdin: it answers what it was sent and exits. Returns the calls it was never sent. */
function retire(resident: Resident): PendingCall[] {
  resident.isRetired = true;
  resident.child.stdin.end();
  if (current === resident) {
    current = null;
  }
  return resident.waiting.splice(0);
}

function spawnResident(launch: LaunchKey): Resident {
  const child = spawn(launch.binary, [...launch.threads, SERVE_VERB]);
  const resident: Resident = {
    key: launch.key,
    binary: launch.binary,
    child,
    header: null,
    waiting: [],
    sent: [],
    isRetired: false,
    spawnError: null,
    lastStderrLine: '',
  };
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk: string) => {
    resident.lastStderrLine = lastLineOf(chunk) ?? resident.lastStderrLine;
  });
  // A resident that dies closes stdin under a write; its close event judges it, so the pipe's error only fills a missing stderr line.
  child.stdin.on('error', (error: Error) => {
    resident.lastStderrLine = resident.lastStderrLine || `its stdin closed: ${error.message}`;
  });
  // A child that cannot start emits error and then close; close judges it with the reason kept here.
  child.once('error', (error: Error) => {
    resident.spawnError = error;
  });
  readLines(child.stdout, (line) => onLine(resident, line));
  child.once('close', (code: number | null, signal: NodeJS.Signals | null) => onClose(resident, code, signal));
  holdWhileBusy(resident);
  return resident;
}

function onLine(resident: Resident, line: string): void {
  if (resident.header === null) {
    acceptHeader(resident, line);
    return;
  }
  if (line.startsWith('[')) {
    acceptControl(resident, line);
    return;
  }
  const call = resident.sent[0];
  if (call === undefined) {
    breakResident(resident, `wrote a record with no request open: ${line.slice(0, 200)}`);
    return;
  }
  const record = parseJsonObject(line);
  if (record === null) {
    call.failure ??= protocolFailure(call.verb, `it wrote a line that is not a JSON object: ${line.slice(0, 200)}`);
    return;
  }
  if (call.failure === null) {
    call.records.push(record);
  }
}

function acceptHeader(resident: Resident, line: string): void {
  const header = serveHeaderOf(line);
  if (header === null) {
    const refusal = stale(`The transcript engine at ${resident.binary} answered serve with ${line.slice(0, 200)}; this server speaks protocol ${TRANSCRIPT_ENGINE_PROTOCOL}.`);
    for (const call of retire(resident)) {
      call.reject(refusal);
    }
    holdWhileBusy(resident);
    return;
  }
  resident.header = header;
  // Only the current resident speaks for the status: a retired one's version is no longer the binary's.
  if (!isRecoveringFromLoss && resident === current) {
    recordEngineReady(header.version, TRANSCRIPT_ENGINE_PROTOCOL);
  }
  for (const call of resident.waiting.splice(0)) {
    send(resident, header, call);
  }
  holdWhileBusy(resident);
}

function send(resident: Resident, header: ServeHeader, call: PendingCall): void {
  if (!header.verbs.has(call.verb)) {
    call.reject(stale(`The transcript engine at ${resident.binary} (version ${header.version}) serves ${[...header.verbs].join(', ')}, not ${call.verb}.`));
    return;
  }
  resident.sent.push(call);
  resident.child.stdin.write(call.line);
}

function acceptControl(resident: Resident, line: string): void {
  const control = parseControl(line);
  const call = resident.sent[0];
  const [word, id, refusalCode, reason] = control ?? [];
  if (call === undefined || id !== call.id || (word !== 'done' && word !== 'refused')) {
    breakResident(resident, `wrote ${line.slice(0, 200)} where the answer to request ${call?.id ?? '(none)'} was due`);
    return;
  }
  resident.sent.shift();
  holdWhileBusy(resident);
  // Any answer proves the resident alive: it sets ok again after a refusal the resident outlived, or after a loss.
  if (resident.header !== null && resident === current) {
    isRecoveringFromLoss = false;
    recordEngineReady(resident.header.version, TRANSCRIPT_ENGINE_PROTOCOL);
  }
  if (word === 'refused') {
    // A refusal is one call's input (2) or its file (3), never the engine's health: the status stays as it is.
    const message = `The transcript engine refused its ${call.verb} request: ${String(reason)}`;
    call.reject(new AppError(message, { code: 'TRANSCRIPT_ENGINE_FAILED', statusCode: 503, details: { verb: call.verb, exitCode: refusalCode, stderr: reason } }));
    return;
  }
  if (call.failure !== null) {
    call.reject(call.failure);
    return;
  }
  call.resolve(call.records);
}

/** The resident and the door disagree: it is ended, and its close hands the open calls to a fresh one. */
function breakResident(resident: Resident, reason: string): void {
  recordEngineBroken(`The transcript engine's resident ${reason}`);
  resident.child.kill('SIGTERM');
}

function onClose(resident: Resident, code: number | null, signal: NodeJS.Signals | null): void {
  if (current === resident) {
    current = null;
  }
  const unanswered = [...resident.waiting.splice(0), ...resident.sent.splice(0)];
  if (resident.isRetired && unanswered.length === 0) {
    return;
  }
  const how = signal !== null ? `was killed by ${signal}` : `exited ${code}`;
  const stderr = resident.lastStderrLine || '(nothing on stderr)';
  if (resident.spawnError !== null) {
    rejectEach(unanswered, spawnRefusal(resident.binary, resident.spawnError));
    return;
  }
  if (resident.header === null && signal === null) {
    rejectEach(unanswered, stale(`The transcript engine at ${resident.binary} ${how} on serve before its header (${stderr}): it is older than this server.`));
    return;
  }
  const message = `The transcript engine's resident ${how} with ${unanswered.length} request(s) unanswered: ${stderr}`;
  recordEngineBroken(message);
  isRecoveringFromLoss = true;
  for (const call of unanswered) {
    if (call.sends < MAX_SENDS_PER_CALL) {
      dispatch(call);
      continue;
    }
    call.reject(new AppError(message, {
      code: 'TRANSCRIPT_ENGINE_FAILED',
      statusCode: 503,
      details: { verb: call.verb, exitCode: code, signal, stderr: resident.lastStderrLine },
    }));
  }
}

function rejectEach(calls: PendingCall[], refusal: AppError): void {
  for (const call of calls) {
    call.reject(refusal);
  }
}

/** Ref'd while a call is pending, unref'd while none is: an idle resident never keeps the process alive. */
function holdWhileBusy(resident: Resident): void {
  const isBusy = resident.waiting.length + resident.sent.length > 0;
  const { child } = resident;
  for (const stream of [child.stdin, child.stdout, child.stderr]) {
    if (!(stream instanceof Socket)) {
      continue;
    }
    if (isBusy) {
      stream.ref();
    } else {
      stream.unref();
    }
  }
  if (isBusy) {
    child.ref();
  } else {
    child.unref();
  }
}
