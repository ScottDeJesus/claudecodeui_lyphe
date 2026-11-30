//----------------- CERBERUS FIX CONTRACTS ------------
// The shapes of Cerberus's fix pipeline, a sibling of `cerberus-types.ts` because that file is far past the house
// ceiling. `cerberus-types.ts` re-exports every one, so the contract keeps one address; nothing here is defined twice.
// The browser half is `src/shared/cerberus-fix-types.ts`, edited together with this file, field for field.

/**
 * How big the cure of a check's trouble is, as Asclepius sized it in a diagnosis (rulings 2 and 3, 2026-11-28; every swept
 * check ends in a fix or a suggested feature, 2026-11-29). `fixable` is one of three: `automation` — a live catalog entry
 * of the check cures it (`entry` its id); `command` — one command run once on the node cures it (the diagnosis's
 * `proposal` is that command); `change` — a change one builder makes and one reviewer checks in a sitting (`rootCause`
 * as far as it was found, `fix`, and `establish` when something the diagnoser could not read is the builder's first
 * step). A check that is wrong while the system is healthy is a `change` to the check itself. `feature` is a large
 * change: `too-big` when the cure is known and large, `design` when it changes how a part is meant to work; `title` and
 * `words` say what would be built and why a fix is not enough. `why` is always one sentence saying why this size. On
 * screen the sizes read "Fixable" and "Feature-size".
 */
export type CerberusSizing =
  | { size: 'fixable'; by: 'automation'; entry: string; why: string }
  | { size: 'fixable'; by: 'command'; why: string }
  | { size: 'fixable'; by: 'change'; why: string; rootCause: string; fix: string; establish?: string }
  | { size: 'feature'; kind: 'too-big' | 'design'; why: string; title: string; words: string };

/**
 * Where a problem stands in the fix pipeline (`server/modules/cerberus/fix/`): `words` is its one line, `why` the
 * reason beneath it (a card's hold, a refusal's sentence, what the operator does), `can` the one thing a person can do
 * about a problem not being worked — start it again, or close a ticket whose check is no longer red.
 */
export type CerberusFixStanding = {
  kind:
    | 'watching'
    | 'diagnosing'
    | 'queued'
    | 'fixing'
    | 'asking'
    | 'offered'
    | 'suggested'
    | 'not_worked'
    | 'fixed';
  words: string;
  why: string | null;
  can: 'restart' | 'close' | null;
};

/**
 * One problem of the Fixes page: a check that is not passing (a red the watch counts, a red under its hour, a warning), an open Cerberus ticket whose check is no longer red, or
 * an open Cerberus proposal. `since` is when its red began (center's clock), null for one no longer red. `ticket` is its
 * open ticket's card on its board; `entryId` the automation its diagnosis named.
 */
export type CerberusFixProblem = {
  node: string;
  key: string;
  label: string;
  status: string;
  since: number | null;
  standing: CerberusFixStanding;
  sizing: CerberusSizing | null;
  /** Whether the trouble holds a sized diagnosis, the one `sizing` comes from and the plan judges: false when every diagnosis was made before sizes, failed or is still running, so a null `sizing` reads "No cause found" only when this is true. */
  sized: boolean;
  diagnosisId: string | null;
  ticket: { id: number; boardId: string; boardName: string; cardId: string } | null;
  proposalId: number | null;
  entryId: string | null;
};

/** What `GET /api/cerberus/fix` answers: Cerberus's board, the diagnosed lane's width, the problems, and what turned green lately. */
export type CerberusFixView = {
  board: { id: string; name: string; autonomy: boolean };
  fixers: number;
  problems: CerberusFixProblem[];
  /** How many problems a press of Sweep would take up now. */
  sweepable: number;
  fixedLately: CerberusFixProblem[];
};

/** Why the sweep left a problem alone (`server/modules/cerberus/fix/fix-sweep-plan.ts`). */
export type CerberusFixSweepSkip =
  'muted' | 'diagnosing' | 'waiting' | 'ticket' | 'offered' | 'nothing';

/**
 * What `POST /api/cerberus/fix/sweep` answers; every key is `<node>/<service>/<check>`. `takenUp`: taken up by this
 * press. `waiting`: held behind a diagnosis running on the same node, taken up when it ends. `failed`: a take-up that
 * was refused, with its sentence. `skipped`: left alone, by reason.
 */
export type CerberusFixSweep = {
  takenUp: string[];
  waiting: string[];
  failed: { key: string; why: string }[];
  skipped: Record<CerberusFixSweepSkip, string[]>;
};
