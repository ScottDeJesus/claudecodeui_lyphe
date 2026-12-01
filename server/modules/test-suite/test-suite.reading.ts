import type { CaseListed } from '@/shared/cases-door.js';
import type { CasesStats } from '@/shared/cases-stats.js';

/** The stats half of a reading: its own failure stands beside a list that answered. */
export type SuiteStatsPart = { ok: true; value: CasesStats } | { ok: false; error: string };

/** One reading of the cases door: every listed case and the last days' stats, taken when both settled. */
export type SuiteReading = { at: number; cases: CaseListed[]; stats: SuiteStatsPart };

export type SuiteReadingHolder = {
  /** The reading as it stands now: the held one while nothing has gone stale since its read started, else a read. */
  current(): Promise<SuiteReading>;
  /** Something the reading was taken from moved: the next current() reads again. Reads nothing itself. */
  stale(): void;
};

/**
 * The one held reading of the test suite. A read costs seconds (the list alone is about 1.2 s), so it is taken only when someone
 * asks for a reading that has gone stale or was never taken — never on a clock, never on a poke. Staleness is counted in
 * generations: each stale() starts a new one, a read belongs to the generation it STARTED in, and a reading is current while
 * its generation is the latest. So a write that lands while a read is out makes that read's answer stale on arrival.
 *
 * One read runs at a time: a caller that finds an older generation's read still out waits for it to end and then reads,
 * and every caller of the same generation joins the one read. A failed read holds nothing: its callers get its error and
 * the next current() reads again.
 */
export function createSuiteReading(read: () => Promise<SuiteReading>): SuiteReadingHolder {
  let generation = 0;
  let held: { reading: SuiteReading; generation: number } | null = null;
  let inFlight: { promise: Promise<SuiteReading>; generation: number } | null = null;

  const begin = (): Promise<SuiteReading> => {
    const startedIn = generation;
    const promise: Promise<SuiteReading> = read()
      .then((reading) => {
        if (held === null || held.generation <= startedIn) held = { reading, generation: startedIn };
        return reading;
      })
      .finally(() => {
        if (inFlight?.promise === promise) inFlight = null;
      });
    inFlight = { promise, generation: startedIn };
    return promise;
  };

  return {
    async current(): Promise<SuiteReading> {
      for (;;) {
        if (held !== null && held.generation === generation) return held.reading;
        if (inFlight === null) return begin();
        if (inFlight.generation === generation) return inFlight.promise;
        // An older generation's read is still out: one read at a time, so its end is awaited (its outcome is its own callers').
        await inFlight.promise.catch(() => undefined);
      }
    },
    stale(): void {
      generation += 1;
    },
  };
}
