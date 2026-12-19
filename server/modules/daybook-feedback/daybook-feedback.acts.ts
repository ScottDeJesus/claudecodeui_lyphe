import express from 'express';

import { relayBudgetOf } from '@/shared/gemini-budget-relay.js';
import type { DispatcherCommandDependencies } from '@/shared/dispatcher-command.js';
import type { LaneAnswer, ShadowConnectorLane } from '@/shared/shadow-connector-lane.js';

import { readAsideInput, readBugInput, readFeatureInput } from './daybook-feedback.inputs.js';
import type { Parsed } from './daybook-feedback.inputs.js';
import { NOTE_ID_RULE, UPSTREAM_PREFIX } from './daybook-feedback.routes.js';
import { fileBug, makeFeature } from './daybook-feedback.verbs.js';
import type { Decision, VerbOutcome, VerbWorld } from './daybook-feedback.verbs.js';

/** The reads and the record are one table's: room for a slow database, no more. */
const UPSTREAM_TIMEOUT_MS = 30_000;

/** The status of a lane fault, as the router answers it: unreadable is a bad answer, the others a Daybook this server cannot reach. */
const STATUS_FOR_FAULT = { unreachable: 503, unreadable: 502, no_secret: 503 } as const;

/** What one press runs (null for an act with no verb) and the 201 it answers; built from a validated body. */
type Press = (operator: string | null) => Promise<VerbOutcome>;

type ActsDependencies = Pick<ShadowConnectorLane, 'forward'> & VerbWorld;

type AuthenticatedRequest = express.Request & { user?: { username?: unknown } };

/** A reply to hand the browser as it stands: the Daybook's own answer, or this lane's word for a fault. */
type Reply = { status: number; body: unknown };

/**
 * The three acts that decide a note: POST /notes/:id/bug, /feature and /aside. Mounted BEFORE the lane's rows, so a
 * POST here is the act's and everything else falls through to the rows. Each act reads the note through the lane
 * (a 404 passes through; a note that already holds an outcome is a 409 and runs no verb), runs its verb, writes the
 * decision through the lane's forward to `POST /notes/:id/outcome` as the operator, and answers 201 `{ outcome }`.
 *
 * A verb that ran whose record did not land answers 502 with what was made; pressing again records it, because the
 * verbs find their own earlier work (`daybook-feedback.verbs.ts`). Auth is the mount's `authenticateToken`.
 * Consumer: `daybook-feedback.module.ts`.
 */
export function createDaybookFeedbackActsRouter(dependencies: ActsDependencies): express.Router {
  const router = express.Router();
  const world: VerbWorld = { folder: dependencies.folder, commands: dependencies.commands };

  router.post('/notes/:id/bug', actRoute(dependencies, (body, id) => {
    const input = readBugInput(body);
    return input.ok ? ok((operator) => fileBug(world, id, input.value, operator)) : input;
  }));
  router.post('/notes/:id/feature', actRoute(dependencies, (body, id) => {
    const input = readFeatureInput(body, `daybook-note-${id}`, world.folder);
    return input.ok ? ok(() => makeFeature(world, input.value)) : input;
  }));
  router.post('/notes/:id/aside', actRoute(dependencies, (body) => {
    const input = readAsideInput(body);
    const decision: Decision = { act: 'aside', ref: null, title: null, note: input.ok ? input.value.note : null };
    return input.ok ? ok(async () => ({ kind: 'decided', decision })) : input;
  }));
  return router;
}

function ok(press: Press): Parsed<Press> {
  return { ok: true, value: press };
}

/** One act's handler: the id is held to the lane's rule and the body to the act's own before anything is asked of the Daybook. */
function actRoute(
  dependencies: ActsDependencies,
  readPress: (body: unknown, id: string) => Parsed<Press>,
): express.RequestHandler {
  return async (request, response, next) => {
    try {
      const id = String(request.params.id);
      if (!NOTE_ID_RULE.test(id)) {
        response.status(422).json({ error: `id must be ${NOTE_ID_RULE.expects}` });
        return;
      }
      const press = readPress(request.body, id);
      if (!press.ok) {
        response.status(422).json({ error: press.error });
        return;
      }
      const reply = await decide(dependencies.forward, request, id, press.value);
      response.status(reply.status).json(reply.body);
    } catch (error) {
      next(error);
    }
  };
}

/** The press end to end: read the note, run the verb, write the decision. */
async function decide(forward: ShadowConnectorLane['forward'], request: express.Request, id: string, press: Press): Promise<Reply> {
  const operator = operatorOf(request);
  const call = { actingUser: operator, budget: relayBudgetOf(request), timeoutMs: UPSTREAM_TIMEOUT_MS, expect: 'json' } as const;
  const standing = await readStandingNote(forward, id, call);
  if (standing !== null) return standing;

  const ran = await press(operator);
  if (ran.kind === 'refused') return { status: 422, body: { error: ran.line } };
  if (ran.kind === 'failed') return { status: 502, body: { error: ran.line } };

  const { act, ref, title } = ran.decision;
  const recorded = await forward({ ...call, method: 'POST', path: `${UPSTREAM_PREFIX}/notes/${id}/outcome`, body: ran.decision });
  if (recorded.ok && recorded.kind === 'json' && recorded.status === 201) return { status: 201, body: { outcome: recorded.body } };
  // Someone decided the note between the read and the record: their decision stands and is the answer.
  if (recorded.ok && recorded.kind === 'json' && recorded.status === 409) return { status: 409, body: recorded.body };
  const why = recorded.ok ? `the Daybook answered ${recorded.status} to the record` : recorded.message;
  console.error(`[daybook-feedback] note ${id}: the ${act} was made (${ref ?? 'no ref'}) and its record did not land: ${why}`);
  return { status: 502, body: { error: `the ${act} was made but its record did not land: ${why}`, made: { act, ref, title } } };
}

/** Reads the note; null when it is open to decide, else the reply that ends the press (404 as the Daybook said it, 409 when decided, a fault). */
async function readStandingNote(
  forward: ShadowConnectorLane['forward'],
  id: string,
  call: { actingUser: string | null; budget: string | null; timeoutMs: number; expect: 'json' },
): Promise<Reply | null> {
  const read = await forward({ ...call, method: 'GET', path: `${UPSTREAM_PREFIX}/notes/${id}` });
  const fault = faultReply(read);
  if (fault !== null) return fault;
  if (!read.ok || read.kind !== 'json') return { status: 502, body: { error: 'the Daybook did not answer with a note' } };
  if (read.status !== 200) return { status: read.status, body: read.body };
  const note = typeof read.body === 'object' && read.body !== null ? Object.fromEntries(Object.entries(read.body)) : null;
  if (note === null || !('outcome' in note)) return { status: 502, body: { error: 'the Daybook sent a note this lane cannot read' } };
  return note.outcome === null ? null : { status: 409, body: { error: 'decided', outcome: note.outcome } };
}

function faultReply(answer: LaneAnswer): Reply | null {
  return answer.ok ? null : { status: STATUS_FOR_FAULT[answer.reason], body: { error: answer.message } };
}

/** The signed-in operator's login (the mount's `authenticateToken` put it on the request), or null. */
function operatorOf(request: express.Request): string | null {
  const username = (request as AuthenticatedRequest).user?.username;
  return typeof username === 'string' && username !== '' ? username : null;
}
