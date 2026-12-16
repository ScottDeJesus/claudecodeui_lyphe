import { createDispatcherVerbReader, type GateReading, type VerbAnswer } from './dispatcher-board-gate.service.js';

/**
 * The store lanes: the three whose document a command reads from the store's own tables (`rnd show --json`,
 * `arete show --json`, `housekeeping show --json`), each poked only when a table its show reads was written.
 * Consumed by `dispatcher-store-watch.service.ts`.
 */
export const STORE_LANES = ['rnd', 'arete', 'housekeeping'] as const;
export type StoreLane = (typeof STORE_LANES)[number];

/**
 * What `dispatcher lane-fingerprints` printed: the board counter (which the roadmap's own gate follows) and one counter
 * per store lane (`hooks/dispatcher/store_lanes.py`). Each is compared for equality with the last reading, never for order.
 */
export type LaneStamps = Readonly<Record<'board' | StoreLane, number>>;

/** The verb's whole answer: four whole decimal counts on one line. Anything else is no answer, never a guess at a number. */
const LANE_STAMPS_PATTERN = /^board=(\d+) rnd=(\d+) arete=(\d+) housekeeping=(\d+)$/;

const LANE_STAMPS: VerbAnswer<LaneStamps> = {
  verb: 'lane-fingerprints',
  shape: 'board=<n> rnd=<n> arete=<n> housekeeping=<n>',
  parse: (printed) => {
    const words = LANE_STAMPS_PATTERN.exec(printed);
    if (words === null) return null;
    const [board, rnd, arete, housekeeping] = words.slice(1).map(Number);
    if (![board, rnd, arete, housekeeping].every(Number.isSafeInteger)) return null;
    return { board, rnd, arete, housekeeping };
  },
};

/**
 * One `dispatcher lane-fingerprints` per call, never throwing. Consumed by `server/index.ts`, which hands it to the
 * store watch as `readLaneStamps`.
 */
export function createLaneStampsReader(commands: {
  bin: string;
  env: NodeJS.ProcessEnv;
}): () => Promise<GateReading<LaneStamps>> {
  return createDispatcherVerbReader(LANE_STAMPS, commands);
}

/** Whether two readings agree on every counter. */
export function sameLaneStamps(a: LaneStamps, b: LaneStamps): boolean {
  return a.board === b.board && STORE_LANES.every((lane) => a[lane] === b[lane]);
}

/**
 * The store lanes to poke for a reading that moved. No reading, no earlier reading (the gate's first look) or a counter that went
 * BACKWARDS (a store rebuilt from a copy) is a store that may differ everywhere: every lane. Otherwise exactly the lanes whose own
 * counter changed, which for a `card_notes` write is none.
 */
export function lanesToPoke(now: LaneStamps | null, before: LaneStamps | null): readonly StoreLane[] {
  if (now === null || before === null) return STORE_LANES;
  if (STORE_LANES.some((lane) => now[lane] < before[lane])) return STORE_LANES;
  return STORE_LANES.filter((lane) => now[lane] !== before[lane]);
}

/** Whether the board counter moved, which is what the roadmap's gate is asked about; unknown counts as moved. */
export function boardMoved(now: LaneStamps | null, before: LaneStamps | null): boolean {
  return now === null || before === null || now.board !== before.board;
}
