import { readDispatcherJson, type DispatcherCommandDependencies } from '@/shared/dispatcher-command.js';

/**
 * The R&D picture: `dispatcher rnd show --json` read and checked field by field at this edge, so everything past it
 * trusts the type. The dispatcher owns every word in it (a candidate's word is derived there at each read); this side
 * decides none and keeps only the keys the contract names. A field it cannot read throws a sentence naming its path,
 * and the lane keeps its last good picture.
 */

/** The ceiling on one document: a candidate carries at most about seven kilobytes of text, so this holds hundreds. */
export const RND_MAX_BUFFER = 4 * 1024 * 1024;

const DOCUMENT = 'dispatcher rnd show --json';

/** The exits on which a `dispatcher rnd` verb's first line is its refusal, in the roadmap verbs' form: 2 refused, 1 no such name. */
export const RND_REFUSAL_EXITS: readonly number[] = [1, 2];

export const RND_WORDS = ['waiting', 'spiking', 'unsettled', 'proved', 'adopted', 'rejected'] as const;
export type RndWord = (typeof RND_WORDS)[number];
const VERDICT_WORDS = ['yes', 'no', 'unsettled'] as const;
/** An Adopt's placing as the document carries it: out while Opus places it, failed with why while it stands proved. */
const PLACING_STATES = ['out', 'failed'] as const;
const SCOUT_TRIGGERS = ['weekly', 'now'] as const;
const SCOUT_OUTCOMES = ['done', 'failed', 'lost'] as const;
const SCOUTS_RUN = ['one_at_a_time', 'all_at_once'] as const;
const FREQUENCIES = ['off', 'daily', 'weekly', 'monthly'] as const;
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const SOURCE_SCOUT_STATES = ['waiting', 'out', 'ended'] as const;
const RANKER_STATES = ['waiting', 'out', 'ended', 'skipped'] as const;

export type RndSource = { url: string; label: string | null; added_at: string | null };
/** The words a source's index check reads (the dispatcher's rnd_check.WORDS): nothing_new ends that source's part of a run with no scout. */
const CHECK_WORDS = ['nothing_new', 'changed', 'first', 'unsteady', 'unchecked'] as const;
/** One source's index check in a run: its word, whether it launched a scout, why, and when (the dispatcher's rnd_report). */
export type RndSourceCheck = {
  run: number; source: string; word: (typeof CHECK_WORDS)[number]; launched: boolean; scout: number | null; why: string;
  fingerprint: string | null; items: number; checked_at: string;
};
/** One source's scout in a run, and the run's ranker (the dispatcher's rnd_report). */
export type RndSourceScout = {
  id: number;
  source: string;
  state: (typeof SOURCE_SCOUT_STATES)[number];
  outcome: (typeof SCOUT_OUTCOMES)[number] | null;
  launch: string | null;
  started_at: string | null;
  ended_at: string | null;
  suggested: number;
  read: number;
};
export type RndRanker = {
  state: (typeof RANKER_STATES)[number];
  launch: string | null;
  outcome: (typeof SCOUT_OUTCOMES)[number] | null;
  suggestions: number;
  filed: number;
  declined: number;
};
export type RndScoutOut = {
  scouts: RndSourceScout[];
  checks: RndSourceCheck[];
  ranker: RndRanker; id: number; launch: string | null; trigger: (typeof SCOUT_TRIGGERS)[number]; started_at: string };
export type RndScoutLast = RndScoutOut & {
  ended_at: string | null;
  outcome: (typeof SCOUT_OUTCOMES)[number] | null;
  filed: number;
};
export type RndCandidate = {
  name: string;
  title: string;
  what: string;
  why: string;
  question: string;
  source_url: string;
  source: string | null;
  word: RndWord;
  /** Never null: rnd_candidates.filed_at is NOT NULL, and the client's mark reads it on every page. */
  filed_at: string;
  filed_by: string | null;
  scout: number | null;
  spike: { session: string | null; launched_from: string | null; launched_from_name: string | null; started_at: string | null } | null;
  verdict: { word: (typeof VERDICT_WORDS)[number]; evidence: string | null; dir: string | null; at: string | null } | null;
  rejected: { why: string | null; at: string | null; by: string | null } | null;
  adopted: {
    plan: string;
    epic: string | null;
    at: string | null;
    word: string | null;
    why: string | null;
    measure: { says: string; promised: string } | null;
  } | null;
  placing: { state: (typeof PLACING_STATES)[number]; at: string | null; why: string | null } | null;
};
/** How often the scout goes out by itself: a day only where one applies, and the crontab line's expression derived from it (none when off). */
type RndSchedule =
  | { frequency: 'off'; day: null; time: string; cron: null }
  | { frequency: 'daily'; day: null; time: string; cron: string }
  | { frequency: 'weekly'; day: (typeof WEEKDAYS)[number]; time: string; cron: string }
  | { frequency: 'monthly'; day: number; time: string; cron: string };

export type RndPicture = {
  generated_at: string;
  settings: { web_search: boolean; schedule: RndSchedule; scouts_run: (typeof SCOUTS_RUN)[number]; sources: RndSource[] };
  scout: { out: RndScoutOut | null; last: RndScoutLast | null; sources: RndSourceCheck[] };
  standing: Record<RndWord, number>;
  candidates: RndCandidate[];
};
/** The lane's frame: the picture whole, under its kind, with the moment it was sent. */
export type RndStateEvent = { kind: 'rnd_state'; at: number } & RndPicture;

/** One `dispatcher rnd show --json`, read and checked. Throws a sentence naming the field or the failure. */
export async function readRndState(dependencies: DispatcherCommandDependencies): Promise<RndPicture> {
  return readPicture(await readDispatcherJson(['rnd', 'show', '--json'], dependencies, RND_MAX_BUFFER));
}

function readPicture(value: unknown): RndPicture {
  const document = record(value, 'the document');
  const settings = record(document['settings'], 'settings');
  const scout = record(document['scout'], 'scout');
  const standing = record(document['standing'], 'standing');
  return {
    generated_at: text(document['generated_at'], 'generated_at'),
    settings: {
      web_search: flag(settings['web_search'], 'settings.web_search'),
      schedule: readSchedule(settings['schedule'], 'settings.schedule'),
      scouts_run: oneOf(settings['scouts_run'], SCOUTS_RUN, 'settings.scouts_run'),
      sources: list(settings['sources'], 'settings.sources').map((source, at) => readSource(source, `settings.sources[${at}]`)),
    },
    scout: {
      out: orNull(scout['out'], 'scout.out', readScoutOut),
      last: orNull(scout['last'], 'scout.last', readScoutLast),
      sources: list(scout['sources'], 'scout.sources').map((one, at) => readSourceCheck(one, `scout.sources[${at}]`)),
    },
    standing: {
      waiting: count(standing['waiting'], 'standing.waiting'),
      spiking: count(standing['spiking'], 'standing.spiking'),
      unsettled: count(standing['unsettled'], 'standing.unsettled'),
      proved: count(standing['proved'], 'standing.proved'),
      adopted: count(standing['adopted'], 'standing.adopted'),
      rejected: count(standing['rejected'], 'standing.rejected'),
    },
    candidates: list(document['candidates'], 'candidates').map((candidate, at) => readRndCandidate(candidate, `candidates[${at}]`)),
  };
}

function readSchedule(value: unknown, where: string): RndSchedule {
  const fields = record(value, where);
  const time = text(fields['time'], `${where}.time`);
  const frequency = oneOf(fields['frequency'], FREQUENCIES, `${where}.frequency`);
  if (frequency === 'off') return { frequency, day: null, time, cron: null };
  const cron = text(fields['cron'], `${where}.cron`);
  if (frequency === 'daily') return { frequency, day: null, time, cron };
  if (frequency === 'weekly') return { frequency, day: oneOf(fields['day'], WEEKDAYS, `${where}.day`), time, cron };
  return { frequency, day: count(fields['day'], `${where}.day`), time, cron };
}

function readSource(value: unknown, path: string): RndSource {
  const source = record(value, path);
  return {
    url: text(source['url'], `${path}.url`),
    label: textOrNull(source['label'], `${path}.label`),
    added_at: textOrNull(source['added_at'], `${path}.added_at`),
  };
}

function readScoutOut(value: unknown, path: string): RndScoutOut {
  const scout = record(value, path);
  return {
    id: count(scout['id'], `${path}.id`),
    launch: textOrNull(scout['launch'], `${path}.launch`),
    trigger: oneOf(scout['trigger'], SCOUT_TRIGGERS, `${path}.trigger`),
    started_at: text(scout['started_at'], `${path}.started_at`),
    scouts: list(scout['scouts'], `${path}.scouts`).map((one, index) => readSourceScout(one, `${path}.scouts[${index}]`)),
    checks: list(scout['checks'], `${path}.checks`).map((one, index) => readSourceCheck(one, `${path}.checks[${index}]`)),
    ranker: readRanker(scout['ranker'], `${path}.ranker`),
  };
}

function readScoutLast(value: unknown, path: string): RndScoutLast {
  const scout = record(value, path);
  return {
    ...readScoutOut(value, path),
    ended_at: textOrNull(scout['ended_at'], `${path}.ended_at`),
    outcome: orNull(scout['outcome'], `${path}.outcome`, (word, at) => oneOf(word, SCOUT_OUTCOMES, at)),
    filed: count(scout['filed'], `${path}.filed`),
  };
}

function readSourceCheck(value: unknown, path: string): RndSourceCheck {
  const check = record(value, path);
  return {
    run: count(check['run'], `${path}.run`),
    source: text(check['source'], `${path}.source`),
    word: oneOf(check['word'], CHECK_WORDS, `${path}.word`),
    launched: flag(check['launched'], `${path}.launched`),
    scout: orNull(check['scout'], `${path}.scout`, count),
    why: text(check['why'], `${path}.why`),
    fingerprint: textOrNull(check['fingerprint'], `${path}.fingerprint`),
    items: count(check['items'], `${path}.items`),
    checked_at: text(check['checked_at'], `${path}.checked_at`),
  };
}

function readSourceScout(value: unknown, path: string): RndSourceScout {
  const scout = record(value, path);
  return {
    id: count(scout['id'], `${path}.id`),
    source: text(scout['source'], `${path}.source`),
    state: oneOf(scout['state'], SOURCE_SCOUT_STATES, `${path}.state`),
    outcome: orNull(scout['outcome'], `${path}.outcome`, (word, at) => oneOf(word, SCOUT_OUTCOMES, at)),
    launch: textOrNull(scout['launch'], `${path}.launch`),
    started_at: textOrNull(scout['started_at'], `${path}.started_at`),
    ended_at: textOrNull(scout['ended_at'], `${path}.ended_at`),
    suggested: count(scout['suggested'], `${path}.suggested`),
    read: count(scout['read'], `${path}.read`),
  };
}

function readRanker(value: unknown, path: string): RndRanker {
  const ranker = record(value, path);
  return {
    state: oneOf(ranker['state'], RANKER_STATES, `${path}.state`),
    launch: textOrNull(ranker['launch'], `${path}.launch`),
    outcome: orNull(ranker['outcome'], `${path}.outcome`, (word, at) => oneOf(word, SCOUT_OUTCOMES, at)),
    suggestions: count(ranker['suggestions'], `${path}.suggestions`),
    filed: count(ranker['filed'], `${path}.filed`),
    declined: count(ranker['declined'], `${path}.declined`),
  };
}

/** One candidate as the document and `rnd show --json <name>` print it. Used by the spike route too. */
export function readRndCandidate(value: unknown, path: string): RndCandidate {
  const candidate = record(value, path);
  const at = (key: string): string => `${path}.${key}`;
  return {
    name: text(candidate['name'], at('name')),
    title: text(candidate['title'], at('title')),
    what: text(candidate['what'], at('what')),
    why: text(candidate['why'], at('why')),
    question: text(candidate['question'], at('question')),
    source_url: text(candidate['source_url'], at('source_url')),
    source: textOrNull(candidate['source'], at('source')),
    word: oneOf(candidate['word'], RND_WORDS, at('word')),
    filed_at: text(candidate['filed_at'], at('filed_at')),
    filed_by: textOrNull(candidate['filed_by'], at('filed_by')),
    scout: orNull(candidate['scout'], at('scout'), count),
    spike: orNull(candidate['spike'], at('spike'), (spike, where) => {
      const fields = record(spike, where);
      return {
        session: textOrNull(fields['session'], `${where}.session`),
        launched_from: textOrNull(fields['launched_from'], `${where}.launched_from`),
        // The launching chat's name is the relay's to add (rnd.module.ts withSpikeChats): the document never carries it.
        launched_from_name: null,
        started_at: textOrNull(fields['started_at'], `${where}.started_at`),
      };
    }),
    verdict: orNull(candidate['verdict'], at('verdict'), (verdict, where) => {
      const fields = record(verdict, where);
      return {
        word: oneOf(fields['word'], VERDICT_WORDS, `${where}.word`),
        evidence: textOrNull(fields['evidence'], `${where}.evidence`),
        dir: textOrNull(fields['dir'], `${where}.dir`),
        at: textOrNull(fields['at'], `${where}.at`),
      };
    }),
    rejected: orNull(candidate['rejected'], at('rejected'), (rejected, where) => {
      const fields = record(rejected, where);
      return {
        why: textOrNull(fields['why'], `${where}.why`),
        at: textOrNull(fields['at'], `${where}.at`),
        by: textOrNull(fields['by'], `${where}.by`),
      };
    }),
    adopted: orNull(candidate['adopted'], at('adopted'), (adopted, where) => {
      const fields = record(adopted, where);
      return {
        plan: text(fields['plan'], `${where}.plan`),
        epic: textOrNull(fields['epic'], `${where}.epic`),
        at: textOrNull(fields['at'], `${where}.at`),
        word: textOrNull(fields['word'], `${where}.word`),
        why: textOrNull(fields['why'], `${where}.why`),
        measure: orNull(fields['measure'], `${where}.measure`, (measure, inner) => {
          const said = record(measure, inner);
          return { says: text(said['says'], `${inner}.says`), promised: text(said['promised'], `${inner}.promised`) };
        }),
      };
    }),
    placing: orNull(candidate['placing'], at('placing'), (placing, where) => {
      const fields = record(placing, where);
      return {
        state: oneOf(fields['state'], PLACING_STATES, `${where}.state`),
        at: textOrNull(fields['at'], `${where}.at`),
        why: textOrNull(fields['why'], `${where}.why`),
      };
    }),
  };
}

type Fields = Record<string, unknown>;

function refuse(path: string, expected: string): never {
  throw new Error(`${DOCUMENT}: ${path} is not ${expected}`);
}

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function record(value: unknown, path: string): Fields {
  if (!isFields(value)) refuse(path, 'an object');
  return value;
}

function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) refuse(path, 'a list');
  return value;
}

function text(value: unknown, path: string): string {
  if (typeof value !== 'string') refuse(path, 'text');
  return value;
}

function textOrNull(value: unknown, path: string): string | null {
  return value === null ? null : text(value, path);
}

function flag(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') refuse(path, 'true or false');
  return value;
}

function count(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) refuse(path, 'a whole count');
  return value;
}

function oneOf<T extends string>(value: unknown, words: readonly T[], path: string): T {
  const word = words.find((candidate) => candidate === value);
  if (word === undefined) refuse(path, `one of ${words.join(', ')}`);
  return word;
}

function orNull<T>(value: unknown, path: string, read: (value: unknown, path: string) => T): T | null {
  return value === null ? null : read(value, path);
}
