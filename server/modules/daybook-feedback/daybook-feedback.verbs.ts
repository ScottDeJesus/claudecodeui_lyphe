import path from 'node:path';

import { firstLine, runDispatcherCommand } from '@/modules/dispatcher/index.js';
import { kanbanBoardsService } from '@/modules/kanban/index.js';
import { relayRoadmapWrite } from '@/modules/roadmap/index.js';
import type { DispatcherCommandDependencies, DispatcherCommandResult } from '@/shared/dispatcher-command.js';
import type { KanbanBoard } from '@/shared/kanban-types.js';

import type { BugInput, FeatureInput } from './daybook-feedback.inputs.js';

/**
 * The two verbs a note can become, and the one record each leaves. A verb's answer is a decision to write, a refusal
 * (the dispatcher answered and said no: the act's 422) or a failure (it never answered, or answered what this lane
 * cannot read: the act's 502). Both verbs are safe to run twice for one note: the bug's `--key` finds its ticket and the
 * feature's name finds its plan, which is what lets a press whose record failed to land be pressed again.
 */

/** The record the Daybook keeps of a decision (`POST /notes/{id}/outcome`); `ref` and `title` are null for an aside only. */
// Consumer: `daybook-feedback.acts.ts`, which writes it upstream and answers it.
export type Decision = {
  act: 'bug' | 'feature' | 'aside';
  ref: string | null;
  title: string | null;
  note: string | null;
};

// Consumer: `daybook-feedback.acts.ts`, which answers 201 on a decision, 422 on a refusal and 502 on a failure.
export type VerbOutcome =
  | { kind: 'decided'; decision: Decision }
  | { kind: 'refused'; line: string }
  | { kind: 'failed'; line: string };

/** What a verb runs against: the Daybook's folder and the dispatcher's door, composed once by the module. */
export type VerbWorld = { folder: string; commands: DispatcherCommandDependencies };

/** The name Gina's board is made under when no board holds the Daybook's folder. */
const GINA_BOARD_NAME = 'Gina';

/** The first line of `bug file`'s answer: the ticket's number follows `FILED`, `ALREADY FILED` or `REOPENED` (the last may wrap it in brackets). */
const BUG_TICKET_LINE = /^(?:FILED|ALREADY FILED|REOPENED)\s+\(?ticket (\d+)\)?/;

/**
 * Files the note's bug on the house's bug line, for the Daybook's folder, and answers the ticket's number as the
 * decision's `ref`. The key `daybook-note:<id>` is what makes a second press find the first one's ticket. No `--source`:
 * `bug file` takes only nightly or cerberus there, and cerberus would land the card on the Cerberus board.
 */
// Consumer: `daybook-feedback.acts.ts`, for POST /notes/:id/bug.
export async function fileBug(world: VerbWorld, id: string, input: BugInput, operator: string | null): Promise<VerbOutcome> {
  try {
    ginaBoard(world.folder, operator);
  } catch (error) {
    return { kind: 'failed', line: `Gina's board could not be read or made: ${error instanceof Error ? error.message : String(error)}` };
  }
  const result = await runDispatcherCommand(world.commands, [
    'bug', 'file', '--path', world.folder, `--title=${input.title}`, '--priority', input.priority,
    '--key', `daybook-note:${id}`, '--', input.words,
  ]);
  const line = firstLine(result.stdout);
  const ticket = result.exit === 0 ? BUG_TICKET_LINE.exec(line)?.[1] : undefined;
  if (ticket === undefined) return notDecided('bug file', result);
  return { kind: 'decided', decision: { act: 'bug', ref: ticket, title: input.title, note: null } };
}

/**
 * Makes the note's feature: a plan named for the note under the chosen epic, as an idea. When the plan already stands
 * (an earlier press made it and its record failed to land) it is recorded and nothing is added. The add is the
 * roadmap's own write path, fences and relay as its POST runs them.
 */
// Consumer: `daybook-feedback.acts.ts`, for POST /notes/:id/feature.
export async function makeFeature(world: VerbWorld, input: FeatureInput): Promise<VerbOutcome> {
  const decision: Decision = { act: 'feature', ref: input.name, title: input.title, note: null };
  const standing = await runDispatcherCommand(world.commands, ['show', input.name]);
  if (standing.exit === 0) return { kind: 'decided', decision };
  const added = await relayRoadmapWrite('add', input.argv, input.addBody, world.commands);
  if (added.exit === 0 && firstLine(added.stdout).startsWith(`ADDED ${input.name} (plan)`)) return { kind: 'decided', decision };
  const refused = notDecided('roadmap add', added);
  // A press that ran at the same moment may have added the plan between our show and our add; then ours is refused for a
  // plan that stands, and the note's feature is that plan.
  if (refused.kind === 'refused' && (await runDispatcherCommand(world.commands, ['show', input.name])).exit === 0) {
    return { kind: 'decided', decision };
  }
  return refused;
}

/**
 * Gina's board: the live board no detector owns whose folders include the Daybook's own, else a board made for it.
 * The ticket the bug files is placed on it by the placing pass (`boardForPath`). Synchronous end to end, so two presses
 * in one process cannot both find none.
 */
function ginaBoard(folder: string, operator: string | null): KanbanBoard {
  const home = path.resolve(folder);
  const standing = kanbanBoardsService
    .listBoards()
    .boards.find((board) => board.detector === null && board.repos.some((repo) => path.resolve(repo) === home));
  return standing ?? kanbanBoardsService.createBoard({ name: GINA_BOARD_NAME, repos: [home] }, operator === null ? {} : { actor: operator });
}

/**
 * A command that did not decide: the dispatcher answered a refusal (a non-zero exit with its line on stdout, as it
 * refuses) or it did not answer at all, or answered what this lane does not know how to read.
 */
function notDecided(command: string, result: Pick<DispatcherCommandResult, 'exit' | 'stdout' | 'stderr'>): VerbOutcome {
  const line = firstLine(result.stdout);
  if (result.exit !== null && result.exit !== 0 && line !== '') return { kind: 'refused', line };
  const said = line || firstLine(result.stderr) || `${command} did not answer`;
  return { kind: 'failed', line: `${command}: ${said}` };
}
