import { useEffect, useState } from 'react';

import { api } from '@/shared/api';

/** How often the bench reads the box's load while it is on screen, in ms: often enough to watch the line, seldom enough to cost nothing. */
const LOAD_EVERY_MS = 4000;
/** How often it reads the line itself again: the operator may move it in Settings while the floor is open. */
const LIMIT_EVERY_MS = 30000;

/** The box's CPU as the bench draws it: how busy it is now (0 to 1), and the line agents wait at (whole percent, or `off`); null until read. */
type CpuReading = { busy: number | null; limit: number | 'off' | null };

/** One JSON body, or null for anything that is not one. */
async function bodyOf(response: Response): Promise<unknown> {
  return response.ok ? response.json() as Promise<unknown> : null;
}

/**
 * THE BOX'S CPU FOR THE BENCH: its load now (`GET /api/settings/cpu-load`, every few seconds while the floor is on screen and the
 * page is shown) and the line the runner holds new agents at (`GET /api/settings/cpu-limit`, the same file Settings writes). A read
 * that fails leaves the last figure standing until one answers, and a figure never read is null: the meter then draws nothing.
 *
 * Called once, by `AtWorkBench`.
 */
export function useCpuReading(): CpuReading {
  // The two figures as last read. Essential: both are fetched, on clocks of their own.
  const [busy, setBusy] = useState<number | null>(null);
  const [limit, setLimit] = useState<number | 'off' | null>(null);

  useEffect(() => {
    let live = true;
    const readLoad = () => {
      if (document.visibilityState !== 'visible') return;
      void api.settings.cpuLoad().then(bodyOf).catch(() => null).then((body) => {
        const value = (body as { busy?: unknown } | null)?.busy;
        if (live && typeof value === 'number' && Number.isFinite(value)) setBusy(Math.min(1, Math.max(0, value)));
      });
    };
    const readLimit = () => {
      void api.settings.cpuLimit().then(bodyOf).catch(() => null).then((body) => {
        if (!live || body === null || typeof body !== 'object' || !('percent' in body)) return;
        const percent = (body as { percent: unknown }).percent;
        setLimit(percent === null ? 'off' : typeof percent === 'number' ? percent : null);
      });
    };
    readLoad();
    readLimit();
    const load = window.setInterval(readLoad, LOAD_EVERY_MS);
    const line = window.setInterval(readLimit, LIMIT_EVERY_MS);
    return () => {
      live = false;
      window.clearInterval(load);
      window.clearInterval(line);
    };
  }, []);

  return { busy, limit };
}
