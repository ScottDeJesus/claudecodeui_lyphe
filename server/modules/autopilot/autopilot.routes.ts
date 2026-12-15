import { Router } from 'express';
import type { Response } from 'express';

import { broadcastToAll } from '@/modules/websocket/index.js';

import { AutopilotRefused, isRoutineKey, readAutopilot, setAutopilotMaster, setAutopilotRoutine } from './autopilot.service.js';
import type { AutopilotReading } from './autopilot.service.js';

/**
 * The autopilot's routes (mounted at /api/autopilot, behind sign-in): host-wide like the settings' switches, so no `userId`
 * is read. GET answers the house's reading; each PUT writes through the house's door and answers a fresh reading, then
 * sends `autopilot_changed` so every page that draws a switch reads again. Nothing is decided here: the house judges.
 *
 * Built by server/index.ts.
 */
export function createAutopilotRouter(): Router {
  const router = Router();
  router.get('/', (_req, res) => void answer(res, readAutopilot));
  router.put('/master', (req, res) => {
    const on: unknown = req.body?.on;
    if (typeof on !== 'boolean') return void res.status(400).json({ error: 'on must be true or false' });
    void answer(res, () => setAutopilotMaster(on), true);
  });
  router.put('/routines/:key', (req, res) => {
    const key = req.params.key;
    const on: unknown = req.body?.on;
    if (!isRoutineKey(key)) return void res.status(400).json({ error: `no autopilot routine is named ${key}` });
    if (typeof on !== 'boolean') return void res.status(400).json({ error: 'on must be true or false' });
    void answer(res, () => setAutopilotRoutine(key, on), true);
  });
  return router;
}

async function answer(res: Response, read: () => Promise<AutopilotReading>, wrote = false): Promise<void> {
  try {
    const reading = await read();
    if (wrote) broadcastToAll({ kind: 'autopilot_changed', at: Date.now() });
    res.json(reading);
  } catch (error) {
    const status = error instanceof AutopilotRefused ? error.status : 500;
    const message = error instanceof Error ? error.message : String(error);
    if (status !== 400) console.error(`[Autopilot] ${message}`);
    res.status(status).json({ error: message });
  }
}
