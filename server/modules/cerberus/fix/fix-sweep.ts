import { cerberusDiagnosesDb } from '@/modules/database/index.js';
import { kanbanBoardsService } from '@/modules/kanban/index.js';
import type {
  CerberusFixProblem,
  CerberusFixSweep,
  CerberusReadInputs,
} from '@/shared/cerberus-types.js';

import { onDiagnosisEnded } from '../diagnosis/diagnosis.service.js';

import { pipelineSettled, replan } from './fix-pipeline.service.js';
import { restartProblem } from './fix-restart.js';
import { sweepVerdict, type SweepTake, type SweepUnderWay } from './fix-sweep-plan.js';

/**
 * THE SWEEP (`POST /api/cerberus/fix/sweep`): every check that is not passing — failing and warn — with no fix yet, taken
 * up at one press, so each ends in a ticket on Cerberus's board, a suggested feature, or a one-command cure offered.
 * It loops the acts that already exist and is no engine of its own: Start again (`restartProblem`) for a problem that
 * offers it, the pipeline's own plan (`replan`) for a diagnosis that did not start. `fix-sweep-plan.ts` judges each.
 *
 * ONE DIAGNOSIS PER NODE: a warden holds one diagnosis session, and nothing else bounds how many run at once. So the
 * take-ups run one after another, and a take-up that may start a diagnosis (`startsDiagnosis`) whose node already runs one (one that was running, or one this
 * sweep just started) is HELD, not started: when a diagnosis on that node ends (`onDiagnosisEnded`), the next one held
 * for it is taken up. After each take-up the sweep waits for the pipeline's chain, so a diagnosis the plan starts after
 * a closed ticket is seen before the next take-up on that node. Held take-ups live in memory: a restart of the server
 * forgets them, and they stay not worked for the next press.
 *
 * One failing take-up never stops the rest: it is counted and named in the answer, and a held one's failure is a
 * `[fix] sweep:` line. Every take-up is a `[fix] sweep:` line, and the answer is one.
 *
 * Consumers: `fix.routes.ts` (the route), `fix-view.ts` (`sweepableCount`).
 */

type HeldTake = { problem: CerberusFixProblem; how: SweepTake; askedBy: string };

/** The take-ups held behind a diagnosis running on their node, by node, in the order they were pressed. */
const held = new Map<string, HeldTake[]>();
/** One sweep or one advance at a time, so two presses and a diagnosis's end never take up one problem twice. */
let sweepChain: Promise<unknown> = Promise.resolve();
let readInputs: (() => CerberusReadInputs) | null = null;
let isListening = false;

const log = (line: string): void => console.log(`[fix] sweep: ${line}`);
const describe = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
const slotOf = (check: { node: string; key: string }): string => `${check.node}/${check.key}`;
const cerberusBoardId = (): string => kanbanBoardsService.detectorBoard('cerberus').id;

/** Takes up every problem nobody is working, asked by `askedBy`, and answers what it did. */
export function sweepFixes(
  problems: CerberusFixProblem[],
  askedBy: string,
  read: () => CerberusReadInputs,
): Promise<CerberusFixSweep> {
  readInputs = read;
  hearDiagnosisEnds();
  const run = sweepChain.then(() => sweep(problems, askedBy, read));
  sweepChain = run.catch(() => undefined);
  return run;
}

/** How many of these problems a press would take up now: the view's `sweepable`. */
export function sweepableCount(problems: CerberusFixProblem[]): number {
  const running = runningSlots();
  const boardId = cerberusBoardId();
  return problems.filter((problem) => 'take' in sweepVerdict(problem, underWayOf(problem, running), boardId))
    .length;
}

async function sweep(
  problems: CerberusFixProblem[],
  askedBy: string,
  read: () => CerberusReadInputs,
): Promise<CerberusFixSweep> {
  const answer: CerberusFixSweep = {
    takenUp: [],
    waiting: [],
    failed: [],
    skipped: { muted: [], diagnosing: [], waiting: [], ticket: [], offered: [], nothing: [] },
  };
  const running = runningSlots();
  const busyNodes = new Set(cerberusDiagnosesDb.running().map((row) => row.node));
  const boardId = cerberusBoardId();
  for (const problem of problems) {
    const slot = slotOf(problem);
    const verdict = sweepVerdict(problem, underWayOf(problem, running), boardId);
    if ('skip' in verdict) {
      answer.skipped[verdict.skip].push(slot);
      continue;
    }
    const take: HeldTake = { problem, how: verdict.take, askedBy };
    if (busyNodes.has(problem.node) && startsDiagnosis(take)) {
      hold(take);
      answer.waiting.push(slot);
      continue;
    }
    const failure = await takeUp(take, read);
    if (failure !== null) {
      answer.failed.push({ key: slot, why: failure });
      continue;
    }
    answer.takenUp.push(slot);
    if (await isNodeBusy(problem.node)) busyNodes.add(problem.node);
  }
  log(`asked by ${askedBy}: ${JSON.stringify(answer)}`);
  return answer;
}

async function takeUp(take: HeldTake, read: () => CerberusReadInputs): Promise<string | null> {
  const { node, key } = take.problem;
  try {
    if (take.how === 'restart') {
      const did = await restartProblem(node, key, take.askedBy, read);
      log(`${slotOf(take.problem)}: ${did}`);
    } else {
      replan(node, key);
      log(`${slotOf(take.problem)}: planned again`);
    }
    return null;
  } catch (error) {
    return describe(error);
  }
}

/**
 * Whether a take-up may start a diagnosis — Start again on a trouble with no ticket, or a diagnosis that did not start —
 * and so waits for its node's one session. Filing, suggesting and a stranded ticket's stop start none and go at once.
 */
function startsDiagnosis(take: HeldTake): boolean {
  return take.problem.ticket === null && (take.how === 'restart' || take.problem.standing.kind === 'diagnosing');
}

function hold(take: HeldTake): void {
  const queue = held.get(take.problem.node) ?? [];
  queue.push(take);
  held.set(take.problem.node, queue);
}

function hearDiagnosisEnds(): void {
  if (isListening) return;
  isListening = true;
  onDiagnosisEnded((node) => {
    sweepChain = sweepChain
      .then(() => takeNextOn(node))
      .catch((error: unknown) => log(`${node}'s held take-ups stopped: ${describe(error)}`));
  });
}

/** A diagnosis ended on `node`: take up what is held for it, one at a time, until one leaves the node busy again. */
async function takeNextOn(node: string): Promise<void> {
  const read = readInputs;
  const queue = held.get(node);
  if (read === null || queue === undefined) return;
  while (queue.length > 0) {
    if (await isNodeBusy(node)) return;
    const take = queue.shift();
    if (take === undefined) break;
    const failure = await takeUp(take, read);
    if (failure !== null) log(`${slotOf(take.problem)} was not taken up: ${failure}`);
  }
  held.delete(node);
}

/** Whether a diagnosis runs on `node` once every plan already on the pipeline's chain has acted. */
async function isNodeBusy(node: string): Promise<boolean> {
  await pipelineSettled();
  return cerberusDiagnosesDb.running(node).length > 0;
}

function runningSlots(): Set<string> {
  return new Set(cerberusDiagnosesDb.running().map((row) => `${row.node}/${row.check_key}`));
}

function underWayOf(problem: CerberusFixProblem, running: Set<string>): SweepUnderWay {
  const slot = slotOf(problem);
  if (running.has(slot)) return 'diagnosing';
  const queue = held.get(problem.node) ?? [];
  return queue.some((take) => slotOf(take.problem) === slot) ? 'waiting' : null;
}
