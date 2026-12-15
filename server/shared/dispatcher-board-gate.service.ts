import { performance } from 'node:perf_hooks';

import {
  runDispatcherCommand,
  type DispatcherCommandDependencies,
  type DispatcherCommandResult,
} from './dispatcher-command.js';

/**
 * The gate the store watch asks before it pokes the dispatcher's lanes for a write to the store's database, and the
 * reader every gate verb is read through.
 *
 * WHY. A write to `dispatcher.db` used to poke both lanes, and a poke costs a whole re-read of the board:
 * `status --json` (about 3 s of CPU and 10 MB) and the roadmap's reads (about 1.2 s). Most writes are case runs
 * (on 2026-11-11 the store took 7,217 `case_runs` rows and 452 rows in every other table together), and no board
 * screen's picture moves for one. The dispatcher keeps one number for the tables the board is drawn from,
 * `meta.board_version`, and one per store lane (`rnd`, `arete`, `housekeeping`) for the tables that lane's show reads: SQLite
 * triggers move them on every write to those tables and on none to `intents`, `case_runs` or `case_triage`
 * (`hooks/dispatcher/store_board.py`, `store_lanes.py`), and `dispatcher lane-fingerprints` prints them
 * (`dispatcher-lane-stamps.service.ts`). This gate runs its verb first and lets a poke through only when the reading moved
 * since the last poke it let through; what moved is told to `onMoved`, which decides which lanes to poke.
 *
 * UNKNOWN COUNTS AS MOVED. Every case where the gate cannot tell pokes, exactly as the watch did before it existed:
 * the first check after the gate is made, a verb that fails, times out or prints anything but one whole number, and
 * a reading that went backwards (a store rebuilt from a copy). The gate may be too eager; it is never blind.
 *
 * WHEN IT ASKS. The first write after a quiet spell is asked about once its commit's events have gathered
 * (`GATHER_MS`). While writes keep coming, checks start at least `minGapMs` after the last one ended, however many
 * events arrive, so a sweep of case runs costs about two cheap verbs a second and not a read of the board per run.
 * A write that lands DURING a check is not lost: the check may have read the counter before that commit, so one
 * more check follows. Writes that arrive while a check is only waiting its turn are one check with them: it reads
 * the counter after all of them.
 *
 * The gate decides nothing about which lanes to poke or when: `onMoved` is the watch's own decision, whose poke waits out
 * the watch's settle window like any other and so joins a poke another source already has waiting (a daemon
 * settling a walk writes the store and the chain record in one breath: one read, not two). The gate reads no file and
 * opens no socket; the verb is the only way it learns anything, which keeps the chat server out of the dispatcher's
 * store (`dispatcher-command.ts`).
 */

/**
 * How long one gate verb (`lane-fingerprints`, `roadmap-fingerprint`) may take. The verb is the dispatcher's own start-up and one row read, about 0.05 s CPU (measured 2026-12-02: the verb index loads only its own module);
 * this is a bound on a wedged one, short enough that a check which never answers delays the pokes it gates by
 * seconds and not by the lanes' backstop. A check past it is killed with SIGKILL, not asked to stop: the gate stays
 * shut for as long as a check is out, so a child that ignored SIGTERM must not be waited on until it chose to die.
 */
const GATE_VERB_TIMEOUT_MS = 5000;

/**
 * How long the first write after a quiet spell waits before the check. A commit announces itself as a few events within
 * milliseconds of each other (the WAL, and the database at a checkpoint); this is long enough to take those as one write,
 * and short enough that the check — which the watch's own settle window then follows — adds little to a press's latency.
 */
const GATHER_MS = 50;

/** How much of a failed verb's own words a log line carries. */
const WHY_CHARS = 120;

/**
 * What one run of the verb came to: the counter, or why there is none.
 * Consumed by this file's gate and by the store watch's composition in `server/index.ts`.
 */
export type GateReading<T> = { ok: true; version: T } | { ok: false; why: string };

/** A dispatcher verb a gate reads: its name, how its printed answer becomes a value (null: no answer), and that shape in words. */
export type VerbAnswer<T> = { verb: string; parse: (printed: string) => T | null; shape: string };

/** The verb's own first words, trimmed to one short line for a log. */
function firstWords(text: string): string {
  return text.trim().split('\n')[0]?.slice(0, WHY_CHARS) ?? '';
}

/** What the verb's result means: the counter when it printed one whole number and exited 0, else the reason it did not. */
function readingOf<T>(answer: VerbAnswer<T>, result: DispatcherCommandResult): GateReading<T> {
  const { verb } = answer;
  if (result.reason === 'timeout') {
    return { ok: false, why: `dispatcher ${verb} was stopped before it answered` };
  }
  if (result.reason === 'spawn-failed') {
    return { ok: false, why: `dispatcher ${verb} could not be started` };
  }
  if (!result.ok) {
    const said = firstWords(result.stderr) || firstWords(result.stdout);
    return { ok: false, why: `dispatcher ${verb} exited ${result.exit}${said ? `: ${said}` : ''}` };
  }
  const printed = result.stdout.trim();
  const version = answer.parse(printed);
  if (version === null) {
    return { ok: false, why: `dispatcher ${verb} printed ${JSON.stringify(firstWords(printed))}, not ${answer.shape}` };
  }
  return { ok: true, version };
}

/**
 * A reader for any gate verb: one run per call, never throwing, killed with SIGKILL past `GATE_VERB_TIMEOUT_MS`.
 * Consumed by `dispatcher-lane-stamps.service.ts` and `dispatcher-roadmap-fingerprint.service.ts`.
 */
export function createDispatcherVerbReader<T>(
  answer: VerbAnswer<T>,
  commands: { bin: string; env: NodeJS.ProcessEnv },
): () => Promise<GateReading<T>> {
  const dependencies: DispatcherCommandDependencies = {
    ...commands,
    timeoutMs: GATE_VERB_TIMEOUT_MS,
    killSignal: 'SIGKILL',
  };
  return async () => readingOf(answer, await runDispatcherCommand([answer.verb], dependencies));
}

type VersionGateDependencies<T> = {
  /** What the gate's value is, for its log lines ("board counter", "roadmap fingerprint"). */
  subject: string;
  /** One reading of the counter; a rejection is read as no answer. */
  read: () => Promise<GateReading<T>>;
  /**
   * Called when the reading moved since the last time the gate called it, or could not be read. `now` is the new reading
   * (null: it could not be read) and `before` the one it is compared with (null: there was none, the gate's first look).
   */
  onMoved: (now: T | null, before: T | null) => void;
  /** Whether two readings are the same; `===` unless the value is a record. */
  same?: (a: T, b: T) => boolean;
  /** The least time from the end of one check to the start of the next: a stream of writes is checked about twice a second and no faster. */
  minGapMs: number;
  /** Said once per distinct sentence, for the life of the gate. */
  logError: (message: string) => void;
};

/**
 * What the store watch holds of a gate: it is told of each write to the store's database and spent when the watch stops.
 * Consumed by `dispatcher-store-watch.service.ts`.
 */
export type VersionGate = {
  /** Something the value is read from was written: it may have moved. */
  noteChange(): void;
  /** Drops a check not yet started and the answer of one in flight; the gate is spent. */
  stop(): void;
};

/**
 * One gate for one start of the store watch: it begins knowing nothing, so its first check always lets a poke through.
 * Consumed by `dispatcher-store-watch.service.ts`, which feeds it the store's file events.
 */
export function createVersionGate<T>(dependencies: VersionGateDependencies<T>): VersionGate {
  const { subject, read, onMoved, minGapMs, logError } = dependencies;
  const same = dependencies.same ?? ((a: T, b: T): boolean => a === b);

  /** The counter as of the last poke let through; `null` is unknown, which reads as moved. */
  let lastPoked: T | null = null;
  let waiting: NodeJS.Timeout | null = null;
  let checking = false;
  /**
   * When the last check ended, for the gap the next one keeps from it. On the monotonic clock (`performance.now()`),
   * never `Date.now()`: a step of the wall clock back would stretch the gap by the whole step and leave the board
   * unchecked for that long. Before the first check there is nothing to keep a gap from.
   */
  let lastCheckEndedAt = Number.NEGATIVE_INFINITY;
  /** A write landed while a check was out: that check may have read the counter before it. */
  let writtenDuringCheck = false;
  let stopped = false;
  const said = new Set<string>();

  const sayOnce = (message: string): void => {
    if (said.has(message)) return;
    said.add(message);
    logError(message);
  };

  const schedule = (): void => {
    if (waiting !== null) return;
    const wait = Math.max(GATHER_MS, lastCheckEndedAt + minGapMs - performance.now());
    waiting = setTimeout(() => {
      waiting = null;
      void check();
    }, wait);
    waiting.unref();
  };

  const readSafely = async (): Promise<GateReading<T>> => {
    try {
      return await read();
    } catch (error) {
      return { ok: false, why: `${subject} read threw: ${error instanceof Error ? error.message : String(error)}` };
    }
  };

  const check = async (): Promise<void> => {
    checking = true;
    writtenDuringCheck = false;
    const reading = await readSafely();
    checking = false;
    lastCheckEndedAt = performance.now();
    if (stopped) return;

    const before = lastPoked;
    if (!reading.ok) {
      sayOnce(`${subject} unreadable, so the lanes are poked: ${reading.why}`);
      lastPoked = null;
      onMoved(null, before);
    } else if (before === null || !same(reading.version, before)) {
      // Different, not greater: a counter that went backwards is a different store, and moved just the same.
      lastPoked = reading.version;
      onMoved(reading.version, before);
    }
    if (writtenDuringCheck) schedule();
  };

  return {
    noteChange(): void {
      if (stopped) return;
      if (checking) {
        writtenDuringCheck = true;
        return;
      }
      schedule();
    },

    stop(): void {
      stopped = true;
      if (waiting !== null) clearTimeout(waiting);
      waiting = null;
    },
  };
}
