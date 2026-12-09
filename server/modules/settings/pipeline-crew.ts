import { runDispatcherVerb, type DispatcherVerbDependencies } from '@/modules/dispatcher/index.js';
import { sessionlessEnv } from '@/shared/child-env.js';
import { dispatcherBin } from '@/shared/dispatcher-command.js';
import { AppError } from '@/shared/utils.js';

/**
 * WHO PICKS THE CREW OF A PHASE — Odysseus as he cuts a plan, or the pipeline file from the phase's type of work — relayed, never held.
 *
 * The switch is the dispatcher's: `dispatcher pipeline switch [word] --json` reads or sets it, and `dispatcher pipeline picks --json`
 * counts, per project, the launches whose two crews were recorded and how many of them agreed. This file runs those two acts through the
 * dispatcher module's verb relay and keeps nothing (INV-5703: CloudCLI parses no file and keeps no copy of a word). The switch's answer also
 * names its flag's path; that path is dropped here, so no answer of this server carries it.
 *
 * Used by `settings.service.ts` (`getPipelineCrew` / `setPipelineCrew`, behind `GET` and `PUT /api/settings/pipeline-crew`); the row is
 * `src/modules/settings/tabs/agents-settings/sections/content/RunnerCrewRow.tsx`, through `useCrewSwitch`.
 */

/** The dispatcher's two words (`pipelines.switch.WORDS`), the only bodies a PUT may carry. */
const CREW_WORDS = ['odysseus', 'script'] as const;

type CrewBy = (typeof CREW_WORDS)[number];

/** Launches recorded with both crews, summed over every project, and how many of them the two pickers agreed on. */
type CrewPicks = { recorded: number; same: number };

/** `picks` is `null` when the count could not be read: the switch still answers, and none recorded is `{ recorded: 0, same: 0 }`. */
type PipelineCrew = { by: CrewBy; picks: CrewPicks | null };

/** Wall-clock ceiling for one act: both read one flag or the store and answer at once. */
const PIPELINE_TIMEOUT_MS = 15_000;

/** GET: the live word and the agreement count. */
export async function getPipelineCrewState(): Promise<PipelineCrew> {
  const [by, picks] = await Promise.all([readSwitch(['switch']), readPicks()]);
  return { by, picks };
}

/**
 * PUT: set the word, and answer with what the dispatcher reads back after the write — never with the input. Anything but one of the two
 * words is a 400 before the dispatcher is asked.
 */
export async function setPipelineCrewState(byInput: unknown): Promise<PipelineCrew> {
  if (!isCrewBy(byInput)) {
    throw new AppError(`by must be one of ${CREW_WORDS.join(', ')}`, { code: 'INVALID_PIPELINE_CREW', statusCode: 400 });
  }
  const [by, picks] = await Promise.all([readSwitch(['switch', byInput]), readPicks()]);
  return { by, picks };
}

function isCrewBy(value: unknown): value is CrewBy {
  return CREW_WORDS.some((word) => word === value);
}

/** The switch's word after the act; a dispatcher that did not answer one is a 502 naming the act, since the row has nothing honest to draw. */
async function readSwitch(act: readonly string[]): Promise<CrewBy> {
  const body = await runPipelineAct(act);
  const word = typeof body === 'object' && body !== null && 'crew_by' in body ? body.crew_by : undefined;
  if (!isCrewBy(word)) {
    throw new AppError(`dispatcher pipeline ${act.join(' ')} --json answered no crew word`, { code: 'PIPELINE_CREW_UNANSWERED', statusCode: 502 });
  }
  return word;
}

/** The agreement count, or `null` when it could not be read: logged with its reason, and never a reason to fail the switch beside it. */
async function readPicks(): Promise<CrewPicks | null> {
  try {
    return picksOf(await runPipelineAct(['picks']));
  } catch (error) {
    console.warn(`[settings] pipeline crew: the picks count was not read: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

/** `{ projects: [{ launches, same, … }] }` summed; any project not in that shape makes the whole count unknown rather than short. */
function picksOf(body: unknown): CrewPicks | null {
  if (typeof body !== 'object' || body === null || !('projects' in body) || !Array.isArray(body.projects)) return null;
  let recorded = 0;
  let same = 0;
  for (const project of body.projects) {
    if (typeof project !== 'object' || project === null) return null;
    const launches: unknown = project.launches;
    const agreed: unknown = project.same;
    if (!isCount(launches) || !isCount(agreed)) return null;
    recorded += launches;
    same += agreed;
  }
  return { recorded, same };
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/** One `dispatcher pipeline <act> --json`, parsed. A refusal, a timeout or a body that is not JSON is a 502 carrying the dispatcher's first line. */
async function runPipelineAct(act: readonly string[]): Promise<unknown> {
  const command = `dispatcher pipeline ${act.join(' ')} --json`;
  const dependencies: DispatcherVerbDependencies = { bin: dispatcherBin(), timeoutMs: PIPELINE_TIMEOUT_MS, env: sessionlessEnv() };
  const answer = await runDispatcherVerb('pipeline', '', dependencies, [...act, '--json']);
  if (!answer.ok) {
    const said = (answer.stdout || answer.stderr).trim().split('\n')[0];
    const ending = answer.exit === null ? String(answer.reason) : `exit ${answer.exit}`;
    throw new AppError(`${command} failed (${ending}): ${said}`, { code: 'PIPELINE_CREW_UNANSWERED', statusCode: 502 });
  }
  try {
    return JSON.parse(answer.stdout);
  } catch {
    throw new AppError(`${command} did not answer JSON`, { code: 'PIPELINE_CREW_UNANSWERED', statusCode: 502 });
  }
}
