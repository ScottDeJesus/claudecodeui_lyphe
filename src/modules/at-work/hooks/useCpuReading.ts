import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '@/shared/api';
import { useServerFrame } from '@/shared/hooks/useServerFrame';

/** How often the bench reads the box's load while it is on screen, in ms: often enough to watch the line, seldom enough to cost nothing. */
const LOAD_EVERY_MS = 4000;
/** The server's hint that `PUT /api/settings/cpu-limit` wrote the line (`server/modules/settings/cpu-limit.ts`). */
const CPU_LIMIT_FRAMES = ['cpu_limit_changed'] as const;

/** The box's CPU as the bench draws it: how busy it is now (0 to 1), and the line agents wait at (whole percent, or `off`); null until read. */
type CpuReading = { busy: number | null; limit: number | 'off' | null };

/** One JSON body, or null for anything that is not one. */
async function bodyOf(response: Response): Promise<unknown> {
  return response.ok ? response.json() as Promise<unknown> : null;
}

/**
 * THE BOX'S CPU FOR THE BENCH: its load now (`GET /api/settings/cpu-load`, every few seconds while the floor is on screen and the
 * page is shown — a sampled measurement with no event behind it) and the line the runner holds new agents at
 * (`GET /api/settings/cpu-limit`, the same file Settings writes), read at mount, on the server's `cpu_limit_changed` hint and on a
 * reconnect, never on a clock. A read that fails leaves the last figure standing until one answers, and a figure never read is null:
 * the meter then draws nothing.
 *
 * Called once, by `AtWorkBench`.
 */
export function useCpuReading(): CpuReading {
  // The two figures as last read. Essential: the load is sampled on a clock, the line is read when the server says it moved.
  const [busy, setBusy] = useState<number | null>(null);
  const [limit, setLimit] = useState<number | 'off' | null>(null);
  const mountedRef = useRef(true);

  const readLimit = useCallback(() => {
    void api.settings.cpuLimit().then(bodyOf).catch(() => null).then((body) => {
      if (!mountedRef.current || body === null || typeof body !== 'object' || !('percent' in body)) return;
      const percent = (body as { percent: unknown }).percent;
      setLimit(percent === null ? 'off' : typeof percent === 'number' ? percent : null);
    });
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    readLimit();
    return () => {
      mountedRef.current = false;
    };
  }, [readLimit]);

  // Settings (this tab or another) moved the line, or the socket came back after missing that frame.
  useServerFrame(CPU_LIMIT_FRAMES, readLimit);

  useEffect(() => {
    let live = true;
    const readLoad = () => {
      if (document.visibilityState !== 'visible') return;
      void api.settings.cpuLoad().then(bodyOf).catch(() => null).then((body) => {
        const value = (body as { busy?: unknown } | null)?.busy;
        if (live && typeof value === 'number' && Number.isFinite(value)) setBusy(Math.min(1, Math.max(0, value)));
      });
    };
    readLoad();
    const load = window.setInterval(readLoad, LOAD_EVERY_MS);
    return () => {
      live = false;
      window.clearInterval(load);
    };
  }, []);

  return { busy, limit };
}
