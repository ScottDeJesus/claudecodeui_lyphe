import express from 'express';

import type { CommandDependencies } from '@/modules/dispatcher/index.js';
import { bodyOf, isArgText, relayJson, relayLine, routeId, sendBadRequest } from '@/modules/kanban-dispatch/index.js';

import { ARETE_REFUSAL_EXITS, type AretePicture } from './arete-state.service.js';

/**
 * Arete's routes: every write is ONE `dispatcher arete` verb over kanban-dispatch's relay, flags as --flag=value (one argv
 * element each): 200 the verb's answer, 409 a refusal in the dispatcher's own sentence, 502 a fault, 400 a fence that ran
 * nothing. The fences only shape the argv; every range and every name is the verb's to refuse, in its own sentence.
 */

export type AreteRouterDependencies = {
  commands: CommandDependencies;
  /** The lane's picture, waited for up to its first-read bound; `null` while this boot has none. */
  current: () => Promise<AretePicture | null>;
  /** Reads Arete's picture again now (`PolledLane.poke`). */
  poke: () => void;
};

const STATUS_OK = 200;
const BODY_NOT_OBJECT = 'the body must be a JSON object';
const FREQUENCIES = new Set(['off', 'daily', 'weekly', 'monthly']);
const WEEKDAY_FLAGS = new Set(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
/** The last day of the month --day takes for a monthly run: every month has a 28th. */
const MONTH_DAY_LAST = 28;
/** HH:MM on a 24-hour clock, the shape --time takes. */
const CLOCK_TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
/** The verb's list flags join their entries with commas, so an entry holding one could not travel whole. */
const LIST_SEPARATOR = ',';
/** What isNameList holds each entry to (isArgText, then the separator), said whole so the 400 names the real cause. */
const LIST_ENTRY_RULE = 'each one line of at most 500 characters, none empty, starting with a dash or holding a comma';
/** Not a picture, so no client draws an empty station from it; the first landing's frame fills the screen. */
const NOT_READ_YET = { error: "Arete's picture has not been read yet" } as const;

type Relay = typeof relayLine;
/** A body and the route's ticket id (`''` on a route without one) as argv, or the sentence a 400 carries. */
type Compose = (body: Record<string, unknown>, ticket: string) => readonly string[] | { error: string };

export function createAreteRouter(dependencies: AreteRouterDependencies): express.Router {
  const { commands, poke } = dependencies;
  const router = express.Router();

  const relayWrite =
    (relay: Relay, compose: Compose): express.RequestHandler =>
    async (request, response, next) => {
      try {
        const body = bodyOf(request.body);
        if (body === null) {
          sendBadRequest(response, BODY_NOT_OBJECT);
          return;
        }
        const rawTicket = request.params['id'];
        const ticket = rawTicket === undefined ? '' : routeId(rawTicket);
        if (ticket === null) {
          sendBadRequest(response, 'the ticket id must be a positive whole number');
          return;
        }
        const argv = compose(body, ticket);
        if ('error' in argv) {
          sendBadRequest(response, argv.error);
          return;
        }
        await relay(commands, argv, response, ARETE_REFUSAL_EXITS);
        if (response.statusCode === STATUS_OK) poke();
      } catch (error) {
        next(error);
      }
    };

  router.get('/', async (_request, response, next) => {
    try {
      response.json((await dependencies.current()) ?? NOT_READ_YET);
    } catch (error) {
      next(error);
    }
  });

  // The verb prints the config after the write, so the answer is her settings as they now stand.
  router.put('/settings', relayWrite(relayJson, (body) => composeConfig(body)));

  router.post('/go', relayWrite(relayLine, () => ['arete', 'go']));

  router.post('/stop', relayWrite(relayLine, (body) => {
    const { now } = body;
    if (now !== undefined && typeof now !== 'boolean') return { error: 'now must be true or false' };
    return ['arete', 'stop', ...(now === true ? ['--now'] : [])];
  }));

  router.post('/tickets/:id/judge', relayWrite(relayLine, (_body, ticket) => ['arete', 'judge', ticket]));

  return router;
}

/** PUT /settings's body as `arete config ... --json`: at least one field, each shaped as its flag takes it. */
function composeConfig(body: Record<string, unknown>): readonly string[] | { error: string } {
  const { frequency, day, time, minutes, tickets, judges, projects, include } = body;
  if ([frequency, day, time, minutes, tickets, judges, projects, include].every((field) => field === undefined)) {
    return { error: 'the body sets at least one of frequency, day, time, minutes, tickets, judges, projects or include' };
  }
  const flags: string[] = [];
  if (frequency !== undefined) {
    if (typeof frequency !== 'string' || !FREQUENCIES.has(frequency)) return { error: 'frequency must be off, daily, weekly or monthly' };
    flags.push(`--frequency=${frequency}`);
  }
  if (day !== undefined) {
    const dayFlag = dayFlagOf(day);
    if (dayFlag === undefined) return { error: 'day must be a weekday (mon to sun) or a day of the month from 1 to 28' };
    flags.push(`--day=${dayFlag}`);
  }
  if (time !== undefined) {
    if (typeof time !== 'string' || !CLOCK_TIME.test(time)) return { error: 'time must be HH:MM on a 24-hour clock' };
    flags.push(`--time=${time}`);
  }
  for (const [name, value] of [['minutes', minutes], ['tickets', tickets], ['judges', judges]] as const) {
    if (value === undefined) continue;
    if (typeof value !== 'number' || !Number.isInteger(value)) return { error: `${name} must be a whole number` };
    flags.push(`--${name}=${value}`);
  }
  if (projects !== undefined) {
    if (!isNameList(projects) || projects.length === 0) return { error: `projects must be a list of at least one project name, ${LIST_ENTRY_RULE}` };
    flags.push(`--projects=${projects.join(LIST_SEPARATOR)}`);
  }
  if (include !== undefined) {
    // An empty list is a setting of its own: her map takes every file hunts.toml does not exclude.
    if (!isNameList(include)) return { error: `include must be a list of globs, ${LIST_ENTRY_RULE}` };
    flags.push(`--include=${include.join(LIST_SEPARATOR)}`);
  }
  return ['arete', 'config', ...flags, '--json'];
}

function isNameList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => isArgText(entry) && !entry.includes(LIST_SEPARATOR));
}

/** A weekday word, or a day of the month from 1 to MONTH_DAY_LAST, as the verb's --day takes it; undefined for anything else. */
function dayFlagOf(day: unknown): string | undefined {
  if (typeof day === 'string' && WEEKDAY_FLAGS.has(day)) return day;
  if (typeof day === 'number' && Number.isInteger(day) && day >= 1 && day <= MONTH_DAY_LAST) return String(day);
  return undefined;
}
