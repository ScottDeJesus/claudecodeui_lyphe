import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '@/shared/api';
import { useServerFrame } from '@/shared/hooks/useServerFrame';
import type { AutopilotPicture, AutopilotRoutine, AutopilotRoutineKey } from '@/shared/types';

/**
 * The frames after which a switch may read differently: the autopilot's own write, and the lanes whose own controls write the same
 * values (the heal switch, Arete's and Housekeeping's schedules, the R&D schedule, the suite and the board).
 */
const AUTOPILOT_FRAMES = ['autopilot_changed', 'heal_changed', 'arete_state', 'housekeeping_state', 'rnd_state', 'test_suite_changed', 'kanban_event'] as const;

type AutopilotReading = {
  /** The server's last answer; null until one arrives. Never moved ahead of the server. */
  picture: AutopilotPicture | null;
  /** The switch a write is out for (`master` or a routine), so it waits; null when none is. */
  pending: 'master' | AutopilotRoutineKey | null;
  /** The last write's refusal, in the house's own words; null once a write lands. */
  error: string | null;
  setMaster: (on: boolean) => Promise<void>;
  setRoutine: (key: AutopilotRoutineKey, on: boolean) => Promise<void>;
};

function isRoutine(value: unknown): value is AutopilotRoutine {
  const row = value as AutopilotRoutine | null;
  return !!row && typeof row.key === 'string' && typeof row.name === 'string' && typeof row.effective === 'boolean';
}

function pictureOf(body: unknown): AutopilotPicture | null {
  const found = body as AutopilotPicture | null;
  if (!found || typeof found.master !== 'boolean' || typeof found.stillRunning !== 'number' || !Array.isArray(found.routines)) return null;
  return found.routines.every(isRoutine) ? found : null;
}

/**
 * THE AUTOPILOT'S SWITCHES AS THE SERVER READS THEM: read at mount, when one of `AUTOPILOT_FRAMES` arrives, and when `refreshKey`
 * moves (At work hands it the roster's size, so a running count follows the floor) — never on a clock. Reads that land while one is
 * out are folded into one more. Nothing is optimistic: a switch shows what the server answered, a write's answer included.
 *
 * Used by the at-work module's switch group and by project-workspace's rail, head menu and quiet line over each Autopilot face.
 */
export function useAutopilot(refreshKey: unknown = null): AutopilotReading {
  // The server's last answer. Essential: every drawing of a switch reads it.
  const [picture, setPicture] = useState<AutopilotPicture | null>(null);
  // Which switch waits on a write. Essential: a second press must not race the first.
  const [pending, setPending] = useState<'master' | AutopilotRoutineKey | null>(null);
  // The last refusal's words. Essential: a refused write leaves the switch as it was, and says why.
  const [error, setError] = useState<string | null>(null);
  const reading = useRef<'idle' | 'out' | 'again'>('idle');
  const mounted = useRef(true);

  const read = useCallback(() => {
    if (reading.current !== 'idle') {
      reading.current = 'again';
      return;
    }
    reading.current = 'out';
    void api.settings.autopilot().then((response) => (response.ok ? response.json() : null)).catch(() => null).then((body: unknown) => {
      const found = pictureOf(body);
      if (mounted.current && found !== null) setPicture(found);
      const again = reading.current === 'again';
      reading.current = 'idle';
      if (again && mounted.current) read();
    });
  }, []);

  useEffect(() => {
    mounted.current = true;
    read();
    return () => {
      mounted.current = false;
    };
  }, [read, refreshKey]);
  useServerFrame(AUTOPILOT_FRAMES, read);

  const write = useCallback(async (which: 'master' | AutopilotRoutineKey, send: () => Promise<Response>) => {
    setPending(which);
    try {
      const response = await send();
      const body: unknown = await response.json().catch(() => null);
      const found = response.ok ? pictureOf(body) : null;
      if (!mounted.current) return;
      if (found !== null) {
        setPicture(found);
        setError(null);
      } else {
        setError((body as { error?: string } | null)?.error ?? `The switch was not moved (${response.status})`);
      }
    } catch (failure) {
      if (mounted.current) setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (mounted.current) setPending(null);
    }
  }, []);

  const setMaster = useCallback((on: boolean) => write('master', () => api.settings.saveAutopilotMaster({ on })), [write]);
  const setRoutine = useCallback((key: AutopilotRoutineKey, on: boolean) => write(key, () => api.settings.saveAutopilotRoutine(key, { on })), [write]);
  return { picture, pending, error, setMaster, setRoutine };
}
