import { runDispatcherCommand } from '@/shared/dispatcher-command.js';
import type { DispatcherCommandDependencies } from '@/shared/dispatcher-command.js';
import { sessionlessEnv } from '@/shared/child-env.js';
import { expandHome } from '@/shared/utils.js';

/** The house's autopilot door (`hooks/autopilot`), unless `AUTOPILOT_BIN` points a check at another. */
const DEFAULT_AUTOPILOT_BIN = '~/.claude/scripts/autopilot';
/** A read answers in about a second; a routine's switch may write its schedule through the dispatcher's crontab door first. */
const READ_TIMEOUT_MS = 30_000;
const WRITE_TIMEOUT_MS = 120_000;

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

/** The switches as they stand: `autopilot --json`. */
export async function readAutopilot(): Promise<AutopilotReading> {
  return run(['show', '--json'], READ_TIMEOUT_MS);
}

/** The master: `autopilot master on|off --json`. Each routine's own value is kept underneath. */
export async function setAutopilotMaster(on: boolean): Promise<AutopilotReading> {
  return run(['master', on ? 'on' : 'off', '--json'], WRITE_TIMEOUT_MS);
}

/** One routine's own switch, written through its own home by the house: `autopilot set <key> on|off --json`. */
export async function setAutopilotRoutine(key: RoutineKey, on: boolean): Promise<AutopilotReading> {
  return run(['set', key, on ? 'on' : 'off', '--json'], WRITE_TIMEOUT_MS);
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
