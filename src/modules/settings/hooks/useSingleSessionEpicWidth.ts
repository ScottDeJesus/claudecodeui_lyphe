import { useCallback, useEffect, useRef, useState } from 'react';

import { type NotSaved, type Written, writeSetting } from '@/modules/settings/hooks/notSaved';
import { api } from '@/shared/api';

/** The whole numbers the server takes (`server/modules/settings/single-session-epic-width.ts`): how many of one epic's one-session features may build at once. */
export const EPIC_WIDTH_MIN = 1;
export const EPIC_WIDTH_MAX = 8;

/** The width as the server read it off the file. */
type WidthReading = { width: number };

/** The width in a `GET` or `PUT` answer, or `null` when the body is not one: a body with no `width` (the API's error envelope, a proxy's page) is "could not ask". */
function readingOf(body: unknown): WidthReading | null {
  if (typeof body !== 'object' || body === null || !('width' in body)) return null;
  const { width } = body as { width: unknown };
  return typeof width === 'number' && Number.isInteger(width) && width >= EPIC_WIDTH_MIN && width <= EPIC_WIDTH_MAX ? { width } : null;
}

/** The width as the server reads it off disk, or `null` when it could not be asked. */
async function readWidth(): Promise<WidthReading | null> {
  try {
    const response = await api.settings.singleSessionEpicWidth();
    if (!response.ok) return null;
    return readingOf(await response.json());
  } catch (error) {
    console.error('Error loading the single-session epic width:', error);
    return null;
  }
}

function writeWidth(next: WidthReading): Promise<Written<WidthReading>> {
  return writeSetting(() => api.settings.saveSingleSessionEpicWidth(next), readingOf);
}

type SingleSessionEpicWidth = {
  /** The width as the server last read it off disk, or `null` while no read has succeeded. */
  reading: WidthReading | null;
  /** True once a read has failed: the width is unknown, which is not the same as 1. */
  unreadable: boolean;
  /** True while a write is in flight. */
  saving: boolean;
  /** The last write that did not land, with the server's own sentence for it; `null` once a write lands or the next is sent. */
  notSaved: NotSaved | null;
  /** Save a whole number from 1 to 8. Settles once the file's truth is drawn; a call made while a write is out is written next. */
  save: (width: number) => Promise<void>;
  /** Ask the server again: the way out of an unreadable width. */
  refresh: () => Promise<void>;
};

/**
 * The one reader and writer of the epic width in `src/`, composed by `SingleSessionEpicWidthRow`. The width is a file on this host that the
 * dispatcher reads at every start, so every read is a request to the server, never a browser preference. `useSingleSessionCeiling`'s order of
 * answers, for the same reason: one request at a time, a write waits out a read already on the wire, and what the row draws after a write
 * is that write's read-back. Nothing is optimistic and nothing polls: the file is asked on mount, on focus, on `visibilitychange` and after a write.
 */
export function useSingleSessionEpicWidth(): SingleSessionEpicWidth {
  const [reading, setReading] = useState<WidthReading | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notSaved, setNotSaved] = useState<NotSaved | null>(null);
  const asking = useRef<Promise<void> | null>(null);
  const writing = useRef<Promise<void> | null>(null);
  /** The newest width a save asked for while a write was in flight; the loop writes it next. */
  const pending = useRef<WidthReading | null>(null);

  const apply = useCallback((truth: WidthReading | null) => {
    setUnreadable(truth === null);
    if (truth !== null) setReading(truth);
  }, []);

  const refresh = useCallback(async () => {
    if (asking.current !== null || writing.current !== null) return;
    const read = readWidth().then(apply);
    asking.current = read;
    await read;
    asking.current = null;
  }, [apply]);

  useEffect(() => {
    void refresh();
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
  const writeLoop = useCallback(async (first: WidthReading) => {
    await asking.current;
    let target: WidthReading | null = first;
    while (target !== null) {
      const { truth: settled, notSaved: problem } = await writeWidth(target);
      setNotSaved(problem);
      if (settled !== null) {
        if (pending.current === null) apply(settled);
      } else {
        // A refused or unanswered write: draw the file's truth, never the width asked for.
        const truth = await readWidth();
        apply(truth);
        if (truth === null) setReading(null);
      }
      target = pending.current;
      pending.current = null;
    }
  }, [apply]);

  const save = useCallback(async (width: number) => {
    // The one writer refuses what the server would 400 rather than send it.
    if (!(Number.isInteger(width) && width >= EPIC_WIDTH_MIN && width <= EPIC_WIDTH_MAX)) return;
    setNotSaved(null);
    if (writing.current !== null) {
      pending.current = { width };
      await writing.current;
      return;
    }
    setSaving(true);
    const loop = writeLoop({ width });
    writing.current = loop;
    await loop;
    writing.current = null;
    setSaving(false);
  }, [writeLoop]);

  return { reading, unreadable, saving, notSaved, save, refresh };
}
