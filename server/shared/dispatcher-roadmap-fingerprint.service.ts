import { createDispatcherVerbReader, type GateReading, type VerbAnswer } from './dispatcher-board-gate.service.js';

/**
 * The roadmap's fingerprint: what the store watch's roadmap gate asks before it lets a poke re-run
 * `dispatcher roadmap show --json` (about 0.7 s CPU and a 1 MB document, card b-157-c-1880).
 *
 * `dispatcher roadmap-fingerprint` (`hooks/dispatcher/cmd/roadmap_fingerprint.py`) prints one line built from what the
 * roadmap reads beyond the board: the board counter, the daemon's lock and socket stamps, and each walking phase's chain
 * id, chain record mtime and liveness. The gate compares the line whole; it never looks inside it.
 */
const ROADMAP_FINGERPRINT: VerbAnswer<string> = {
  verb: 'roadmap-fingerprint',
  shape: 'one line',
  parse: (printed) => (printed !== '' && !printed.includes('\n') ? printed : null),
};

/**
 * One `dispatcher roadmap-fingerprint` per call, never throwing. Consumed by `server/index.ts`, which hands it to the
 * store watch as `readRoadmapFingerprint`.
 */
export function createRoadmapFingerprintReader(commands: {
  bin: string;
  env: NodeJS.ProcessEnv;
}): () => Promise<GateReading<string>> {
  return createDispatcherVerbReader(ROADMAP_FINGERPRINT, commands);
}
