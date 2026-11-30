import { cerberusFixActsDb, type CerberusFixActKind } from '@/modules/database/index.js';
import { clearTicket, fileTicket, proposeFeature } from '@/modules/kanban-dispatch/index.js';
import { spanText, type CerberusRedItem } from '@/modules/notifications/index.js';
import type { CerberusReadInputs } from '@/shared/cerberus-types.js';

import { runOnItsOwn } from '../auto-run.js';
import { hintChanged } from '../cerberus-broadcast.js';
import { onDiagnosisEnded, startDiagnosis } from '../diagnosis/diagnosis.service.js';
import { checkDetail } from '../read-model/check-detail.js';

import { factsOf, readWorld, redChecks, ticketKeyOf, troubleOf } from './fix-facts.js';
import { newestSized, planFix, type FixAct, type FixFacts } from './fix-plan.js';
import { keepStanding } from './fix-standings.js';
import { NOT_RUN_SAID, proposalTitle, proposalWords, serviceOf, ticketTitle, ticketWords } from './fix-words.js';

/**
 * The fix pipeline: what Cerberus does about a check red past its hour, and about any check not passing (a warning, a red
 * under its hour) once a press — the sweep, or Start again — asked (`troubleOf`). The red watch hands it each tick it applied
 * (`takeTick`, where it once filed every red check as it stood): each red check is planned (`fix-plan.ts`) and acted
 * on, one after another, in tick order across ticks, then each recovered check's ticket is cleared. A diagnosis that
 * ends for a trouble still past its hour plans and acts again (`onDiagnosisEnded`), so a size is acted on at once, and
 * arming the pipeline plans every incident the watch holds open.
 *
 * The acts: a diagnosis (`startDiagnosis`, asked by `cerberus`, `by: 'auto'` — the hour's diagnosis does not ask the
 * check's own auto-diagnosis switch); an automation run (`runOnItsOwn`, the auto-run rule's own door); a ticket
 * (`fileTicket`, on Cerberus's board, with the diagnosis in its words); a suggested feature (`proposeFeature`). Every act
 * and its answer is one `fix_acts` row and one line `[fix] <act>: <answer>`, then `hintChanged` for the check.
 *
 * Never awaited by the tick and never throwing into it: one chain for the module, each link catching its own failure,
 * so a clear never overtakes its own filing. Armed with the sole duties (`cerberus.module.ts`), stopped by `stop`.
 */

/** The groups of a tick the pipeline hears about: what `applyPlan` answered, never what the plan merely held. */
export type TicketedTick = { opened: CerberusRedItem[]; reminded: CerberusRedItem[]; recovered: CerberusRedItem[] };

const MINUTE_MS = 60_000;

let chain: Promise<void> = Promise.resolve();
let readInputs: (() => CerberusReadInputs) | null = null;
let stopListening: () => void = () => {};
/** The last red item the watch handed in for each check: the reason and label a ticket's words carry. */
const lastItems = new Map<string, CerberusRedItem>();

const log = (line: string): void => console.log(`[fix] ${line}`);
const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const checkId = (node: string, key: string): string => `${node}/${key}`;

/** Arms the pipeline with the module's read inputs and hears every diagnosis that ends. */
export function startFixPipeline(read: () => CerberusReadInputs): void {
  readInputs = read;
  stopListening();
  stopListening = onDiagnosisEnded((node, check) => replan(node, check));
  // A start (a boot, a handover) plans every incident the watch holds open, so none waits up to a reminder's six hours.
  try {
    for (const red of redChecks()) replan(red.node, red.key);
  } catch (error) {
    log(`the open incidents were not planned at start: ${describe(error)}`);
  }
}

/** Stops hearing; a link already on the chain finds no inputs and plans nothing. */
export function stopFixPipeline(): void {
  stopListening();
  stopListening = () => {};
  readInputs = null;
}

/** Plans and acts on the tick's red checks, then clears its recovered ones, in the background. Never awaited, never throws. */
export function takeTick(applied: TicketedTick): void {
  try {
    const red = [...applied.opened, ...applied.reminded];
    const green = [...applied.recovered];
    if (red.length === 0 && green.length === 0) return;
    for (const item of red) lastItems.set(checkId(item.node, item.key), item);
    enqueue(async () => {
      for (const item of red) await planAndAct(item.node, item.key);
      for (const item of green) await clearRecovered(item);
    });
  } catch (error) {
    log(`the tick was not taken: ${describe(error)}`);
  }
}

/** Plans one check afresh on the chain: a diagnosis ended, or a person took its ticket up again. */
export function replan(node: string, key: string): void {
  enqueue(() => planAndAct(node, key));
}

/** Resolves once every link already on the chain has run: the sweep waits on it before it reads whether a take-up started a diagnosis. */
export function pipelineSettled(): Promise<void> {
  return chain;
}

/** Records one act and its answer: a `fix_acts` row, the log line, the hint. Answers when it was recorded. */
export function recordFixAct(node: string, key: string, since: number, act: CerberusFixActKind, said: string): number {
  const at = Date.now();
  cerberusFixActsDb.insert({ node, check_key: key, since, at, act, said });
  log(`${act}: ${said}`);
  hintChanged({ nodes: [node], checks: [checkId(node, key)] });
  return at;
}

function enqueue(work: () => Promise<void>): void {
  chain = chain.then(work).catch((error: unknown) => log(`the plan stopped: ${describe(error)}`));
}

async function planAndAct(node: string, key: string): Promise<void> {
  const read = readInputs;
  if (read === null) return;
  const look = sheetLook(node, key, read);
  const trouble = troubleOf(node, key, look.status);
  if (trouble === null) {
    keepStanding(node, key, null);
    return;
  }
  const world = await readWorld();
  if (typeof world === 'string') {
    log(`plan: ${checkId(node, key)} was not planned: ${world}`);
    return;
  }
  const item = itemOf(node, key, trouble.redSince, look);
  const facts = factsOf({ node, key, label: item.label }, trouble, world);
  const planned = planFix(facts, Date.now());
  keepStanding(node, key, planned.standing);
  if (planned.act === null) return;

  const said = await perform(planned.act, item, facts, read);
  const at = recordFixAct(node, key, trouble.redSince, planned.act.kind, said);
  keepStanding(node, key, planFix({ ...facts, lastAct: { act: planned.act.kind, at, said } }, at).standing);
}

/** The check's label and status as its sheet reads them now; a sheet that cannot be read names it by its key, failing. */
function sheetLook(node: string, key: string, read: () => CerberusReadInputs): { label: string; status: CerberusRedItem['status'] } {
  try {
    const { check } = checkDetail(node, key, {}, read());
    return { label: check.label ?? key, status: check.status };
  } catch (error) {
    log(`plan: ${checkId(node, key)} is named by its key: its sheet could not be read: ${describe(error)}`);
    return { label: key, status: 'failing' };
  }
}

/** The red item for a check: the one the watch last handed in, or one made from its sheet; its status is today's. */
function itemOf(node: string, key: string, redSince: number, look: { label: string; status: CerberusRedItem['status'] }): CerberusRedItem {
  const minutes = Math.round((Date.now() - redSince) / MINUTE_MS);
  const remembered = lastItems.get(checkId(node, key));
  if (remembered !== undefined) return { ...remembered, minutes, status: look.status };
  return { node, key, label: look.label, status: look.status, minutes, reason: '' };
}

async function perform(act: FixAct, item: CerberusRedItem, facts: FixFacts, read: () => CerberusReadInputs): Promise<string> {
  switch (act.kind) {
    case 'diagnose':
      return diagnose(item, read);
    case 'run':
      return (await runOnItsOwn(act.entryId)) ?? NOT_RUN_SAID;
    case 'file':
      return file(item, facts);
    case 'propose':
      return propose(item, facts);
    default:
      return assertNever(act);
  }
}

async function diagnose(item: CerberusRedItem, read: () => CerberusReadInputs): Promise<string> {
  try {
    const id = await startDiagnosis({ node: item.node, check: item.key, askedBy: 'cerberus', by: 'auto' }, read());
    return `diagnosis ${id} started for ${checkId(item.node, item.key)}`;
  } catch (error) {
    return `the diagnosis of ${checkId(item.node, item.key)} did not start: ${describe(error)}`;
  }
}

async function file(item: CerberusRedItem, facts: FixFacts): Promise<string> {
  const sized = newestSized(facts);
  if (sized === null) return `${checkId(item.node, item.key)} was not filed: it has no sized diagnosis`;
  const { sizing } = sized;
  // A change files its fix; a diagnosis that named no cause files the work of finding it.
  const change = sizing === null ? null : sizing.size === 'fixable' && sizing.by === 'change' ? sizing : undefined;
  if (change === undefined) {
    return `${checkId(item.node, item.key)} was not filed: its newest diagnosis is sized neither a change nor a cause still to find`;
  }
  return fileTicket({
    source: 'cerberus',
    key: ticketKeyOf(item.node, item.key),
    service: serviceOf(item.key),
    title: ticketTitle(item),
    words: ticketWords(item, sized, change),
    priority: 'high',
  });
}

async function propose(item: CerberusRedItem, facts: FixFacts): Promise<string> {
  const sized = newestSized(facts);
  if (sized === null || sized.sizing === null || sized.sizing.size !== 'feature') {
    return `${checkId(item.node, item.key)} was not suggested: its newest diagnosis is not feature-size`;
  }
  return proposeFeature({
    source: 'cerberus',
    unit: ticketKeyOf(item.node, item.key),
    service: serviceOf(item.key),
    title: proposalTitle(sized.sizing),
    words: proposalWords(item, sized, sized.sizing),
    kind: sized.sizing.kind,
    priority: 'high',
  });
}

/** A check green again: its ticket is cleared, the note saying how long it was red, and its standing forgotten. */
async function clearRecovered(item: CerberusRedItem): Promise<void> {
  const said = await clearTicket(ticketKeyOf(item.node, item.key), `green again after ${spanText(item.minutes)}`);
  recordFixAct(item.node, item.key, Date.now() - Math.round(item.minutes * MINUTE_MS), 'clear', said);
  keepStanding(item.node, item.key, null);
  lastItems.delete(checkId(item.node, item.key));
}

function assertNever(value: never): never {
  throw new Error(`an unknown act reached the fix pipeline: ${JSON.stringify(value)}`);
}
