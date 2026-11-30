/**
 * Asclepius's size of a cure: the one place `submit_diagnosis`'s `sizing` is described, refused and taught.
 *
 * Ruling 2 (2026-11-28) puts the size in the diagnoser's hands and nothing after him re-sizes; ruling 3 makes
 * "fixable" cover what an automation of the check already cures as well as what a ticket cures. The two sizes are
 * Fixable and Feature-size, nothing else, on screen and in every prompt.
 *
 * Pure: the schema the tool takes, the refusals the submission meets (`sizingRefusal`, handed this check's live
 * catalog entry ids by its caller), the prompt's SIZE IT section, the guard the read model reads a stored size
 * through, and the masking the store applies. No store, no link, no clock.
 *
 * Consumers: `diagnosis-tools.ts` (the schema), `diagnosis-deps.ts` (the refusals), `diagnosis-prompt.ts` (the
 * section), `diagnosis-text.ts` (the masking) and `read-model/diagnosis-views.ts` (the guard).
 */

import { z } from 'zod';

import type { CerberusDiagnosisSubmission, CerberusSizing } from '@/shared/cerberus-types.js';

const WHY_LIMIT = 400;
const ENTRY_ID_LIMIT = 200;
const TITLE_LIMIT = 120;
const PROSE_LIMIT = 1200;
const FEATURE_WORDS_LIMIT = 3000;

const words = (max: number) => z.string().max(max);

/** The `sizing` field of `submit_diagnosis`. Emptiness is refused by `sizingRefusal`, in words, not by the schema. */
export const SIZING_SCHEMA = z
  .union([
    z.object({ size: z.literal('fixable'), by: z.literal('automation'), entry: words(ENTRY_ID_LIMIT), why: words(WHY_LIMIT) }),
    z.object({ size: z.literal('fixable'), by: z.literal('command'), why: words(WHY_LIMIT) }),
    z.object({
      size: z.literal('fixable'),
      by: z.literal('change'),
      why: words(WHY_LIMIT),
      rootCause: words(PROSE_LIMIT),
      fix: words(PROSE_LIMIT),
      establish: words(PROSE_LIMIT).optional(),
    }),
    z.object({
      size: z.literal('feature'),
      kind: z.enum(['too-big', 'design']),
      why: words(WHY_LIMIT),
      title: words(TITLE_LIMIT),
      words: words(FEATURE_WORDS_LIMIT),
    }),
  ])
  .nullable()
  .describe('How big the cure is — see SIZE IT in your instructions. null only when you could not name a cause, with an empty evidence list: a ticket is then filed whose work is to find it.');

/** The prompt's rule for sizing, as the design states it. */
export const SIZE_IT_SECTION = [
  'SIZE IT',
  'Say how big the cure is, in sizing. The size is yours to decide, and nothing after you changes it. A size rests on what you found: it goes beside a non-empty evidence list.',
  'Every diagnosis ends in a fix or a feature. "Nothing needs to be done" is never an answer, and neither is a list of things for the operator to go and look at.',
  'Fixable is one of three:',
  '  - an automation listed under the check\'s fixes cures it — name its id: { "size": "fixable", "by": "automation", "entry": "<its id>", "why": ... }.',
  '  - one command run once on this node cures it — give it as the proposal: { "size": "fixable", "by": "command", "why": ... }.',
  '  - a change one builder makes and one reviewer checks in a sitting cures it — give the root cause as far as you found it and the fix: { "size": "fixable", "by": "change", "why": ..., "rootCause": ..., "fix": ..., "establish": ... }. When the cure hangs on something you can read (a table, a log, a file, a backfill\'s state), read it yourself with your tools first. What you could not read goes in "establish": the builder\'s first step. Leave "establish" out when nothing is left to establish.',
  '  - when the system is healthy and the CHECK is wrong (a stale threshold, a retired engine, a check that can never pass), the cure is the check\'s own: size a change that retunes or retires the check, so it stops being red or amber for nothing.',
  'Feature-size is a change that is large: it builds or redesigns something, spans parts of the system, or changes how a part is meant to work. Give it a title, and say in plain words what would be built and why a fix is not enough: { "size": "feature", "kind": "too-big" (the cure is known and large) or "design" (it changes how a part is meant to work), "why": ..., "title": ..., "words": ... }.',
  '"why" is one sentence saying why this size. Every field holds words; none is empty.',
  'A diagnosis that could not name a cause submits sizing: null with an empty evidence list. A ticket is then filed whose work is to find the cause and cure it, carrying your summary.',
].join('\n');

/**
 * Why `submission`'s sizing cannot be taken, as a sentence the agent acts on (no closing period: the tool adds one),
 * or null when it can. `liveEntryIds` are the ids of this check's live catalog entries.
 */
export function sizingRefusal(submission: CerberusDiagnosisSubmission, liveEntryIds: readonly string[]): string | null {
  const { sizing, evidence, proposal } = submission;
  if (sizing === null) {
    return evidence.length === 0
      ? null
      : 'You listed evidence but sized nothing. A diagnosis that found a cause says its size: Fixable (by automation, command or change) or Feature-size. Only a diagnosis that found no cause submits sizing: null, with an empty evidence list';
  }
  if (evidence.length === 0) {
    return 'A size rests on evidence and you listed none. If you found no cause, submit sizing: null with an empty evidence list and proposal: null; otherwise list what you found and submit again';
  }
  const empty = emptyFieldsOf(sizing);
  if (empty.length > 0) {
    return `sizing.${empty.join(', sizing.')} ${empty.length === 1 ? 'is' : 'are'} empty. Every field of sizing says something: fill ${empty.length === 1 ? 'it' : 'them'} in`;
  }
  if (sizing.size === 'fixable' && sizing.by === 'automation' && !liveEntryIds.includes(sizing.entry)) {
    return liveEntryIds.length === 0
      ? `sizing names the automation "${sizing.entry}", but this check has no automation in its catalog. Size it another way: one command (given as the proposal), a change, or Feature-size`
      : `sizing names the automation "${sizing.entry}", which is not one of this check's automations (${liveEntryIds.join(', ')}). Name one of those ids, or size it another way`;
  }
  if (sizing.size === 'fixable' && sizing.by === 'command' && proposal === null) {
    return 'sizing says one command run once cures it, but proposal is null. Give that command as the proposal (name, cmd, general), or size it another way';
  }
  return null;
}

/** The names of `sizing`'s text fields that hold nothing but space. */
function emptyFieldsOf(sizing: CerberusSizing): string[] {
  return Object.entries(sizing)
    .filter(([, value]) => typeof value === 'string' && value.trim() === '')
    .map(([name]) => name);
}

/** Whether a stored value is a size this center can show. */
export function isSizing(value: unknown): value is CerberusSizing {
  return value !== null && SIZING_SCHEMA.safeParse(value).success;
}

/** `sizing` with every free-text field passed through `mask`; the closed words and an automation's id are kept as they are. */
export function maskedSizing(sizing: CerberusSizing | null, mask: (text: string) => string): CerberusSizing | null {
  if (sizing === null) return null;
  if (sizing.size === 'feature') return { ...sizing, why: mask(sizing.why), title: mask(sizing.title), words: mask(sizing.words) };
  switch (sizing.by) {
    case 'automation':
    case 'command':
      return { ...sizing, why: mask(sizing.why) };
    case 'change':
      return {
        ...sizing,
        why: mask(sizing.why),
        rootCause: mask(sizing.rootCause),
        fix: mask(sizing.fix),
        ...(sizing.establish === undefined ? {} : { establish: mask(sizing.establish) }),
      };
    default: {
      const unhandled: never = sizing;
      return unhandled;
    }
  }
}
