import fs from 'node:fs';
import path from 'node:path';

import { memoryCandidatesDb } from '@/modules/database/index.js';
import { watchSpool } from '@/shared/spool-watch.service.js';
import type { SpoolWatch } from '@/shared/spool-watch.service.js';
import type { MemoryCandidateFull } from '@/shared/types.js';
import { AppError } from '@/shared/utils.js';

import { memoryQueueDir } from './memory-spill.service.js';
import { memoryHint } from './memory.service.js';

/**
 * A session taking back a proposal it queued: the one way OUT of the queue that is not the operator's press.
 *
 * WHY THIS EXISTS. A session that proposed a wrong rule had no way to retract it, so the operator was asked to
 * clean up after it. A withdrawal files nothing and is not his discard: it flips a PENDING row to `withdrawn`
 * and stamps which session asked (`withdrawn_by`, unverified like `session_id`), so the row and the log tell a
 * withdrawal from his ✕. Approving stays his alone — nothing here reaches `assertIntoTarget`.
 *
 * THE DOOR IS A SPOOL, LIKE THE PROPOSAL'S. `memory_queue.py withdraw` drops `<candidate>.json` into
 * `pending-memories/withdrawals/` — a subdir the proposal sweep never reads — and this sweep acts on it as the
 * rename lands. A session holds no token for `/api/memory`; the queue directory is the channel it already
 * writes. A request is one-shot: acted on or refused, it is unlinked. Only a store fault leaves it queued, for
 * the retry pass `watchSpool` arms — the same polarity as the proposal sweep.
 *
 * A proposal still a file (never staged) needs none of this: the script unlinks it itself.
 */

const CANDIDATE_ID = /^mc-\d{1,12}$/;
const SESSION_ID = /^[A-Za-z0-9_.:-]{1,128}$/;
const REQUEST_SUFFIX = '.json';

/** One sweep per process, for the same reason as the proposal sweep's. */
let withdrawalWatch: SpoolWatch | null = null;

type WithdrawalRequest = { candidateId: string; sessionId: string | null };

/** Where `memory_queue.py withdraw` drops a request — a SUBDIR of the queue, read per call. */
export function memoryWithdrawalDir(): string {
  return path.join(memoryQueueDir(), 'withdrawals');
}

/**
 * Withdraw one PENDING candidate on a session's behalf. Null when no row carries the id; a 422 `AppError`
 * when the row is no longer pending (filed, discarded, or already withdrawn).
 */
export function withdrawMemoryCandidate(candidateId: string, sessionId: string | null): MemoryCandidateFull | null {
  if (memoryCandidatesDb.getCandidate(candidateId) === null) return null;

  const withdrawn = memoryCandidatesDb.withdrawCandidate({ id: candidateId, sessionId });
  if (withdrawn === null) {
    const current = memoryCandidatesDb.getCandidate(candidateId);
    throw new AppError(
      `can only withdraw a 'pending' memory; ${candidateId} is '${current?.status ?? 'gone'}'`,
      { code: 'MEMORY_CANDIDATE_NOT_PENDING', statusCode: 422 }
    );
  }
  console.log(
    `[memory-withdraw] ${candidateId} "${withdrawn.name}" withdrawn by session ${sessionId ?? '(unknown)'} — a session's withdrawal, not the operator's discard`
  );
  memoryHint.tell();
  return withdrawn;
}

/** One error, in one line, for a log. */
function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The request a file carries, or the reason it is refused. The file's name must BE the candidate it names. */
function readRequest(file: string): WithdrawalRequest | string {
  let parsed: unknown;
  try {
    // Regular files only, checked before the read: a FIFO would wedge the sweep.
    if (!fs.statSync(file).isFile()) return 'not a regular file';
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    return `unreadable or invalid JSON (${describe(error)})`;
  }
  const data = (typeof parsed === 'object' && parsed !== null ? parsed : {}) as Record<string, unknown>;
  const candidateId = data.candidate;
  if (typeof candidateId !== 'string' || !CANDIDATE_ID.test(candidateId)) return 'no candidate id like mc-<n>';
  if (path.basename(file) !== candidateId + REQUEST_SUFFIX) return `its name does not match ${candidateId}`;
  const sessionId = data.session_id;
  return { candidateId, sessionId: typeof sessionId === 'string' && SESSION_ID.test(sessionId) ? sessionId : null };
}

function unlinkRequest(file: string): void {
  try {
    fs.unlinkSync(file);
  } catch (error) {
    // Left behind, it is re-read on every pass the spool's retry arms and answered "not pending" with a warning
    // each time, until someone removes it: the log keeps saying so rather than the sweep hiding it.
    console.warn(`[memory-withdraw] could not unlink ${path.basename(file)}: ${describe(error)}`);
  }
}

/** One request: refused, acted on, or — on a store fault — left queued for the retry pass. */
function actOnRequest(file: string): void {
  const request = readRequest(file);
  if (typeof request === 'string') {
    console.warn(`[memory-withdraw] refusing ${path.basename(file)}: ${request}`);
    unlinkRequest(file);
    return;
  }
  try {
    if (withdrawMemoryCandidate(request.candidateId, request.sessionId) === null) {
      console.warn(`[memory-withdraw] no candidate ${request.candidateId}; nothing withdrawn`);
    }
  } catch (error) {
    if (!(error instanceof AppError)) {
      console.warn(`[memory-withdraw] deferring ${request.candidateId} (store not ready): ${describe(error)}`);
      return;
    }
    console.warn(`[memory-withdraw] ${error.message}`);
  }
  unlinkRequest(file);
}

/** One pass over the withdrawal requests. Never throws. */
export function sweepWithdrawalsOnce(): void {
  const dir = memoryWithdrawalDir();
  let names: string[];
  try {
    names = fs.readdirSync(dir).filter((name) => name.endsWith(REQUEST_SUFFIX)).sort();
  } catch {
    return; // no request ever dropped: the common case
  }
  for (const name of names) {
    try {
      actOnRequest(path.join(dir, name));
    } catch (error) {
      console.warn(`[memory-withdraw] error on ${name} (continuing): ${describe(error)}`);
    }
  }
}

/** Starts the withdrawal sweep beside the proposal sweep; idempotent. */
export function startMemoryWithdrawalSweep(): void {
  if (withdrawalWatch !== null) return;
  withdrawalWatch = watchSpool({
    dir: memoryWithdrawalDir(),
    isQueued: (name) => name.endsWith(REQUEST_SUFFIX),
    sweep: sweepWithdrawalsOnce,
    logError: (message) => console.warn(`[memory-withdraw] ${message}`),
  });
}
