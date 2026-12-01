import type { Router } from 'express';

import { createMemoryRoutes } from './memory.routes.js';
import { startMemorySpillSweep } from './memory-spill.service.js';
import { startMemoryWithdrawalSweep } from './memory-withdraw.service.js';
import { memoryIntakeService } from './memory.service.js';

/**
 * Builds the memory-intake lane's router for the server entrypoint, which mounts it at
 * `/api/memory` behind `authenticateToken`.
 *
 * There is nothing to read here: no environment, no path, no database handle. The lane keeps its rows
 * in the same database as everything else, reached through the repository barrel, and its write
 * targets are derived from a candidate at approve time. So this composition root names the one
 * service instance and hands it over.
 *
 * It is mounted at exactly ONE place, `/api/memory`, as a lane of its own beside the board rather than
 * a route of the board's: the memory lane is not a board table, and a mount of its own is impossible to
 * reach by accident through another router.
 *
 * IT ALSO STARTS THE LANE'S QUEUE DOOR — the sweep over the spill files a session without any verb of
 * its own drops for review. That is a timer rather than a request, and its own module owns every rule
 * it applies; this root only decides when it begins, and starting it twice is a no-op. Beside it runs the
 * withdrawal sweep (`memory-withdraw.service.ts`), the one way a session takes its own proposal back out.
 */
export function createMemoryIntakeModule(): Router {
  startMemorySpillSweep();
  startMemoryWithdrawalSweep();

  return createMemoryRoutes(memoryIntakeService);
}
