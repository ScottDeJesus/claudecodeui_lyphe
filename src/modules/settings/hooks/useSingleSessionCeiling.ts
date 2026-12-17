import { useCallback, useEffect, useRef, useState } from 'react';

import { type NotSaved, type Written, writeSetting } from '@/modules/settings/hooks/notSaved';
import { api } from '@/shared/api';

/** The hours a ceiling is turned on at; the field then holds whatever is typed into it. */
export const CEILING_DEFAULT_HOURS = 72;
/** The whole hours the server takes (`server/modules/settings/single-session-ceiling.ts`): one to thirty days. */
export const CEILING_HOURS_MIN = 1;
export const CEILING_HOURS_MAX = 720;

/** The ceiling as the server read it off the file: its hours while it is on, `null` while it is off. */
type CeilingReading = { hours: number | null };

/**
 * The ceiling in a `GET` or `PUT` answer, or `null` when the body is not one. `hours: null` is a reading (off); a body with no
 * `hours` at all (the API's error envelope, a proxy's page) is "could not ask", never off.
 */
function readingOf(body: unknown): CeilingReading | null {
  if (typeof body !== 'object' || body === null || !('hours' in body)) return null;
  const { hours } = body as { hours: unknown };
  if (hours === null) return { hours: null };
  return typeof hours === 'number' && Number.isFinite(hours) && hours > 0 ? { hours } : null;
}

/** The ceiling as the server reads it off disk, or `null` when it could not be asked. */
async function readCeiling(): Promise<CeilingReading | null> {
  try {
    const response = await api.settings.singleSessionCeiling();
    if (!response.ok) return null;
    return readingOf(await response.json());
  } catch (error) {
    console.error('Error loading the single-session ceiling:', error);
    return null;
  }
}

function writeCeiling(next: CeilingReading): Promise<Written<CeilingReading>> {
  return writeSetting(() => api.settings.saveSingleSessionCeiling(next), readingOf);
}

type SingleSessionCeiling = {
  /** The ceiling as the server last read it off disk, or `null` while no read has succeeded. */
  reading: CeilingReading | null;
  /** True once a read has failed: whether the ceiling is on is unknown, which is not the same as off. */
  unreadable: boolean;
  /** True while a write is in flight. */
  saving: boolean;
  /** The last write that did not land, with the server's own sentence for it; `null` once a write lands or the next is sent. */
  notSaved: NotSaved | null;
  /** On at `hours` whole hours, or off with `null`. Settles once the file's truth is drawn; a call made while a write is out is written next. */
  save: (hours: number | null) => Promise<void>;
  /** Ask the server again: the way out of an unreadable ceiling. */
  refresh: () => Promise<void>;
};

/**
 * The one reader and writer of the single-session ceiling in `src/`, composed by `SingleSessionCeilingRow`. The ceiling is a file on
 * this host that each gate reads when it starts, so every read is a request to the server, never a browser preference.
 *
 * `useGeminiPlanCap`'s order of answers, for the same reason: one request at a time, a write waits out a read already on the wire,
 * and what the row draws after a write is that write's read-back (after a refusal, a re-read of the file). Nothing is optimistic.
 * Nothing polls: the file is asked on mount, on focus, on `visibilitychange` and after a write.
 */
export function useSingleSessionCeiling(): SingleSessionCeiling {
  const [reading, setReading] = useState<CeilingReading | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notSaved, setNotSaved] = useState<NotSaved | null>(null);
  /** The read on the wire, if any: a ref, because a second ask and a write must see it at once. */
  const asking = useRef<Promise<void> | null>(null);
  /** The write loop on the wire, if any: the promise a save folded into it settles with. */
  const writing = useRef<Promise<void> | null>(null);
  /** The newest position a save asked for while a write was in flight; the loop writes it next. */
  const pending = useRef<CeilingReading | null>(null);

  /** What an answer does to the row: a reading replaces it, no answer says the ceiling is unknown. */
  const apply = useCallback((truth: CeilingReading | null) => {
    setUnreadable(truth === null);
    if (truth !== null) setReading(truth);
  }, []);

  const refresh = useCallback(async () => {
    if (asking.current !== null || writing.current !== null) return;
    const read = readCeiling().then(apply);
    asking.current = read;
    await read;
    asking.current = null;
  }, [apply]);

  useEffect(() => {
    void refresh();
    // Coming back to the page is when the file can have moved under a mounted row (set from the phone). `visibilitychange`
    // beside `focus` because iOS Safari fires no reliable focus on an app switch.
    const onFocus = () => { void refresh(); };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') onFocus();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [refresh]);

  /** One write at a time until no save is waiting, each followed by the file's truth. */
  const writeLoop = useCallback(async (first: CeilingReading) => {
    await asking.current;
    let target: CeilingReading | null = first;
    while (target !== null) {
      const { truth: settled, notSaved: problem } = await writeCeiling(target);
      setNotSaved(problem);
      if (settled !== null) {
        if (pending.current === null) apply(settled);
      } else {
        // A refused or unanswered write: draw the file's truth, never the position asked for. When the re-read fails too, what
        // the file holds is not known, so the row goes back to unknown.
        const truth = await readCeiling();
        apply(truth);
        if (truth === null) setReading(null);
      }
      target = pending.current;
      pending.current = null;
    }
  }, [apply]);

  const save = useCallback(async (hours: number | null) => {
    // The one writer refuses what the server would 400 rather than send it.
    if (hours !== null && !(Number.isInteger(hours) && hours >= CEILING_HOURS_MIN && hours <= CEILING_HOURS_MAX)) return;
    setNotSaved(null);
    if (writing.current !== null) {
      pending.current = { hours };
      await writing.current;
      return;
    }
    setSaving(true);
    const loop = writeLoop({ hours });
    writing.current = loop;
    await loop;
    writing.current = null;
    setSaving(false);
  }, [writeLoop]);

  return { reading, unreadable, saving, notSaved, save, refresh };
}
