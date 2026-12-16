import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '@/shared/api';
import { useServerFrame } from '@/shared/hooks/useServerFrame';

/** How often the bench reads the box's load while it is on screen, in ms: often enough to watch the line, seldom enough to cost nothing. */
const LOAD_EVERY_MS = 4000;
/** How many load samples in a row may bring no figure before the bench says the CPU could not be read: fewer leave the last figure standing. */
const LOAD_MISSES_SAID = 3;
/** The server's hint that `PUT /api/settings/cpu-limit` wrote the line (`server/modules/settings/cpu-limit.ts`). */
const CPU_LIMIT_FRAMES = ['cpu_limit_changed'] as const;

/**
 * The box's CPU as the bench draws it: how busy it is now (0 to 1), and the line agents wait at (whole percent, or `off`). Each is null
 * until read, and null again when it could not be read (the load only after its run of missed samples): `loadFailed` and `limitFailed`
 * tell a read that failed from one still out.
 * `reread` reads both again now, because a person asked.
 */
type CpuReading = { busy: number | null; limit: number | 'off' | null; loadFailed: boolean; limitFailed: boolean; reread: () => void };

/** One JSON body, or null for anything that is not one. */
async function bodyOf(response: Response): Promise<unknown> {
  return response.ok ? response.json() as Promise<unknown> : null;
}

/**
 * THE BOX'S CPU FOR THE BENCH: its load now (`GET /api/settings/cpu-load`, every few seconds while the floor is on screen and the
 * page is shown — a sampled measurement with no event behind it) and the line the runner holds new agents at
 * (`GET /api/settings/cpu-limit`, the same file Settings writes), read at mount, on the server's `cpu_limit_changed` hint and on a
 * reconnect, never on a clock. A read that fails is said. A limit that could not be read goes back to null with `limitFailed` true at
 * once: it is read on an event, so nothing reads it again by itself. One missed load sample leaves the last figure standing; with
 * none ever read, or `LOAD_MISSES_SAID` missed in a row, the figure goes back to null with `loadFailed` true. `reread` reads both
 * again now, for the bench's Try again.
 *
 * Called once, by `AtWorkBench`.
 */
export function useCpuReading(): CpuReading {
  // The two figures as last read. Essential: the load is sampled on a clock, the line is read when the server says it moved.
  const [busy, setBusy] = useState<number | null>(null);
  const [limit, setLimit] = useState<number | 'off' | null>(null);
  // Whether the load could not be read: none ever read, or LOAD_MISSES_SAID samples missed in a row. Essential: that is said in words, a read still out is not.
  const [loadFailed, setLoadFailed] = useState(false);
  // Whether the limit read last came back with no line. Essential: a line that could not be read is never drawn as no limit.
  const [limitFailed, setLimitFailed] = useState(false);
  const mountedRef = useRef(true);
  // The load's run of missed samples, and whether a figure stands to cover one: kept between samples, never drawn.
  const loadMisses = useRef(0);
  const loadStands = useRef(false);

  const readLimit = useCallback(() => {
    void api.settings.cpuLimit().then(bodyOf).catch(() => null).then((body) => {
      if (!mountedRef.current) return;
      // No body, or one with no line in it: the read failed, and a line read before it is no longer known to be the line.
      const percent = body !== null && typeof body === 'object' && 'percent' in body ? (body as { percent: unknown }).percent : undefined;
      const read = percent === null ? 'off' : typeof percent === 'number' ? percent : null;
      setLimit(read);
      setLimitFailed(read === null);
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

  const readLoad = useCallback(() => {
    if (document.visibilityState !== 'visible') return;
    void api.settings.cpuLoad().then(bodyOf).catch(() => null).then((body) => {
      if (!mountedRef.current) return;
      const value = (body as { busy?: unknown } | null)?.busy;
      const read = typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : null;
      if (read !== null) {
        loadMisses.current = 0;
        loadStands.current = true;
        setBusy(read);
        setLoadFailed(false);
        return;
      }
      // A sample with no figure. One missed leaves the last figure standing; with none to stand, or LOAD_MISSES_SAID missed in a row,
      // the figure is let go and the bench says the CPU could not be read.
      loadMisses.current += 1;
      if (loadStands.current && loadMisses.current < LOAD_MISSES_SAID) return;
      loadStands.current = false;
      setBusy(null);
      setLoadFailed(true);
    });
  }, []);

  useEffect(() => {
    readLoad();
    const load = window.setInterval(readLoad, LOAD_EVERY_MS);
    return () => window.clearInterval(load);
  }, [readLoad]);

  const reread = useCallback(() => {
    readLimit();
    readLoad();
  }, [readLimit, readLoad]);

  return { busy, limit, loadFailed, limitFailed, reread };
}
