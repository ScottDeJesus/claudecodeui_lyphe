import { runDispatcherCommand } from '@/shared/dispatcher-command.js';
import type { DispatcherCommandDependencies } from '@/shared/dispatcher-command.js';
import { sessionlessEnv } from '@/shared/child-env.js';
import { expandHome } from '@/shared/utils.js';

/** The house's autopilot door (`hooks/autopilot`), unless `AUTOPILOT_BIN` points a check at another. */
const DEFAULT_AUTOPILOT_BIN = '~/.claude/scripts/autopilot';
/** A read answers in about a second; a routine's switch may write its schedule through the dispatcher's crontab door first. */
const READ_TIMEOUT_MS = 30_000;
const WRITE_TIMEOUT_MS = 120_000;
/** Reads arriving this soon after a check began are one burst (a page's frame fans out in milliseconds) and share it; later ones get the next. */
const JOIN_WINDOW_MS = 100;

/** The seven routines, as the house names them: the only keys a write may name. */
export const AUTOPILOT_ROUTINE_KEYS = ['bug-hunters', 'bug-fixers', 'test-suite', 'rnd-scouts', 'optimizations', 'housekeeping', 'heals'] as const;
type RoutineKey = (typeof AUTOPILOT_ROUTINE_KEYS)[number];

type RoutineReading = { key: RoutineKey; name: string; on: boolean | null; effective: boolean; running: number | null; next: string | null };
/** What GET /api/autopilot answers and every write answers afresh: the house's own reading, field by field. */
export type AutopilotReading = { master: boolean; stillRunning: number; routines: RoutineReading[] };

/** A write the house refused (its own `REFUSED autopilot: …` line), or a door that never answered. */
export class AutopilotRefused extends Error {
  constructor(message: string, readonly status: 400 | 502) {
    super(message);
  }
}

/** Is `key` one of the seven routines? Used by the routes to refuse an unknown key before anything runs. */
export function isRoutineKey(key: unknown): key is RoutineKey {
  return typeof key === 'string' && (AUTOPILOT_ROUTINE_KEYS as readonly string[]).includes(key);
}

function door(timeoutMs: number): DispatcherCommandDependencies {
  return { bin: expandHome(process.env.AUTOPILOT_BIN || DEFAULT_AUTOPILOT_BIN), door: 'autopilot', timeoutMs, env: sessionlessEnv() };
}

type ReadFlight = { generation: number; startedAt: number; promise: Promise<AutopilotReading> };

/** Bumped when a write begins and again when it ends: a read never joins a check begun before the write it would have to see. */
let writeGeneration = 0;
/** The check now out, and the one shared check waiting behind it for readers who arrived after the first burst. */
let flight: ReadFlight | null = null;
let followUp: Promise<AutopilotReading> | null = null;

/**
 * The switches as they stand: `autopilot --json`. Single-flight: a burst of reads shares the check already out, and
 * readers arriving after it shares one fresh check, so a burst starts at most two processes. Nothing is kept once a
 * check ends (the switches can change outside this server), and a failed check is handed to every reader of it, then forgotten.
 */
export function readAutopilot(): Promise<AutopilotReading> {
  if (!flight || flight.generation !== writeGeneration) return startRead().promise;
  if (Date.now() - flight.startedAt <= JOIN_WINDOW_MS) return flight.promise;
  return followUpRead(flight);
}

function startRead(): ReadFlight {
  const started: ReadFlight = {
    generation: writeGeneration,
    startedAt: Date.now(),
    promise: run(['show', '--json'], READ_TIMEOUT_MS),
  };
  flight = started;
  const clear = (): void => {
    if (flight === started) flight = null;
  };
  started.promise.then(clear, clear);
  return started;
}

function followUpRead(current: ReadFlight): Promise<AutopilotReading> {
  followUp ??= current.promise
    .then(() => undefined, () => undefined)
    .then(() => {
      followUp = null;
      return startRead().promise;
    });
  return followUp;
}

/** The master: `autopilot master on|off --json`. Each routine's own value is kept underneath. */
export function setAutopilotMaster(on: boolean): Promise<AutopilotReading> {
  return write(['master', on ? 'on' : 'off', '--json']);
}

/** One routine's own switch, written through its own home by the house: `autopilot set <key> on|off --json`. */
export function setAutopilotRoutine(key: RoutineKey, on: boolean): Promise<AutopilotReading> {
  return write(['set', key, on ? 'on' : 'off', '--json']);
}

async function write(argv: string[]): Promise<AutopilotReading> {
  writeGeneration += 1;
  try {
    return await run(argv, WRITE_TIMEOUT_MS);
  } finally {
    writeGeneration += 1;
  }
}

async function run(argv: string[], timeoutMs: number): Promise<AutopilotReading> {
  const result = await runDispatcherCommand(argv, door(timeoutMs));
  const lines = result.stdout.split('\n').map((line) => line.trim()).filter(Boolean);
  const last = lines.at(-1) ?? '';
  if (!result.ok) {
    const refused = lines.find((line) => line.startsWith('REFUSED autopilot:'));
    if (refused) throw new AutopilotRefused(refused, 400);
    throw new AutopilotRefused(`autopilot ${argv[0]} exited ${result.exit ?? result.reason}: ${last || result.stderr.trim().split('\n').at(-1) || 'no answer'}`, 502);
  }
  return readingOf(JSON.parse(last) as unknown);
}

/** The door's JSON, checked field by field; a field it cannot read is a sentence naming it. */
function readingOf(body: unknown): AutopilotReading {
  const found = body as { master?: unknown; still_running?: unknown; routines?: unknown } | null;
  if (!found || typeof found.master !== 'boolean' || typeof found.still_running !== 'number' || !Array.isArray(found.routines)) {
    throw new AutopilotRefused('autopilot --json answered without master, still_running or routines', 502);
  }
  const routines = found.routines.map((row: unknown): RoutineReading => {
    const each = row as Record<string, unknown>;
    if (!isRoutineKey(each.key) || typeof each.name !== 'string' || typeof each.effective !== 'boolean') {
      throw new AutopilotRefused(`autopilot --json answered a routine it cannot read: ${JSON.stringify(row).slice(0, 120)}`, 502);
    }
    return {
      key: each.key,
      name: each.name,
      on: typeof each.on === 'boolean' ? each.on : null,
      effective: each.effective,
      running: typeof each.running === 'number' ? each.running : null,
      next: typeof each.next === 'string' ? each.next : null,
    };
  });
  return { master: found.master, stillRunning: found.still_running, routines };
}
