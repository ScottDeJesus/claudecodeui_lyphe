import { useCallback, useEffect, useRef, useState } from 'react';

import type { FixReading } from '@/modules/cerberus/fixes/fixModel';
import { api } from '@/shared/api';
import type { CerberusFixView } from '@/shared/cerberus-types';
import { useServerFrame } from '@/shared/hooks/useServerFrame';

/** The frames that can move the page: Cerberus's own hint (a check, a diagnosis, an act of the pipeline) and the dispatcher's picture (a card queued, walked or ended). */
const FIX_FRAME_KINDS = ['cerberus_changed', 'dispatcher_state'] as const;

export type CerberusFixRead = {
  reading: FixReading;
  /** Reads again, and resolves once that read has settled: the page's Try again, and the re-read after its own write. */
  refresh: () => Promise<void>;
};

/**
 * THE FIXES PAGE'S ONE READ: `GET /api/cerberus/fix`, on mount, on every `cerberus_changed` hint and `dispatcher_state` frame, and on a
 * reconnect (useServerFrame). IT IS TOLD, IT NEVER ASKS ON A CLOCK: no interval, no timer.
 *
 * COALESCED: a burst of frames during one read is ONE more read, and a caller that asks while a read is out waits for that read and
 * the one it owed. A read that fails keeps the page already drawn; only a first read that fails reads `failed`.
 *
 * Used by FixesView.
 */
export function useCerberusFix(): CerberusFixRead {
  const [reading, setReading] = useState<FixReading>({ status: 'loading' });
  const inFlight = useRef<Promise<void> | null>(null);
  const owed = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refresh = useCallback((): Promise<void> => {
    if (inFlight.current !== null) {
      owed.current = true;
      return inFlight.current;
    }
    const run = (async () => {
      do {
        owed.current = false;
        const view = await fetchFixView();
        if (!mounted.current) return;
        setReading((held) => (view !== null ? { status: 'ready', view } : held.status === 'ready' ? held : { status: 'failed' }));
      } while (owed.current);
    })().finally(() => {
      inFlight.current = null;
    });
    inFlight.current = run;
    return run;
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useServerFrame(FIX_FRAME_KINDS, () => {
    void refresh();
  });

  return { reading, refresh };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The fields a row draws directly; a row that lacks one is no problem. */
function isProblem(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.node === 'string' &&
    typeof value.key === 'string' &&
    typeof value.label === 'string' &&
    isRecord(value.standing) &&
    typeof value.standing.kind === 'string' &&
    typeof value.standing.words === 'string'
  );
}

/** The body is the view only whole: an error envelope parses as JSON too. */
function isFixView(body: unknown): body is CerberusFixView {
  if (!isRecord(body) || !isRecord(body.board)) return false;
  const { board } = body;
  return (
    typeof board.id === 'string' &&
    typeof board.name === 'string' &&
    typeof board.autonomy === 'boolean' &&
    typeof body.fixers === 'number' &&
    typeof body.sweepable === 'number' &&
    Array.isArray(body.problems) &&
    body.problems.every(isProblem) &&
    Array.isArray(body.fixedLately) &&
    body.fixedLately.every(isProblem)
  );
}

async function fetchFixView(): Promise<CerberusFixView | null> {
  try {
    const response = await api.cerberus.fix();
    if (!response.ok) {
      console.warn(`[useCerberusFix] GET /api/cerberus/fix answered ${response.status}`);
      return null;
    }
    const body: unknown = await response.json();
    if (isFixView(body)) return body;
    console.warn('[useCerberusFix] GET /api/cerberus/fix answered a body that is not the fix view');
    return null;
  } catch (error) {
    console.warn('[useCerberusFix] GET /api/cerberus/fix could not be read:', error);
    return null;
  }
}
