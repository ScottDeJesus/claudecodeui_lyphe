import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';

import { refusalSentence } from '@/shared/api';

/**
 * The one shape the Rules faces read in, after useSchedules: useEffect + useState, ONE READ ON MOUNT, NEVER ON A TIMER. A face is
 * mounted only while its tab is the active one, so mounting means he just opened it; a face that must hear of a change is told by a
 * server frame (its own hook subscribes through useServerFrame) and calls reload.
 *
 * A FAILED READ KEEPS THE LAST GOOD ROWS: value stays as it was and error carries the door's own sentence beside them.
 */
export type RulesRead<T> = {
  /** null until the first answer lands: "not read yet" is a Spinner, never an empty list. */
  value: T | null;
  setValue: Dispatch<SetStateAction<T | null>>;
  /** True only while the FIRST read is out; a re-read behind rows on screen never blanks them. */
  loading: boolean;
  error: string | null;
  /** One read more. Never rejects: a failure lands in error. */
  reload: () => Promise<void>;
};

/** The body of a rules route's answer, or its refusal as an Error carrying the server's own sentence. */
export async function rulesAnswer<B>(response: Response): Promise<B> {
  if (!response.ok) throw new Error((await refusalSentence(response)) ?? 'The rules route answered ' + response.status);
  return (await response.json()) as B;
}

/** Reads with `read` on mount. `read` must be stable (a module-level function): a new one is a new read. */
export function useRulesRead<T>(read: () => Promise<T>): RulesRead<T> {
  const [value, setValue] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // The face goes the moment its tab is left; an answer that lands after that must not set state on it.
  const mountedRef = useRef(true);

  const reload = useCallback(async () => {
    try {
      const next = await read();
      if (mountedRef.current) {
        setValue(next);
        setError(null);
      }
    } catch (caught) {
      if (mountedRef.current) setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [read]);

  useEffect(() => {
    mountedRef.current = true;
    void reload();
    return () => {
      mountedRef.current = false;
    };
  }, [reload]);

  return { value, setValue, loading, error, reload };
}
