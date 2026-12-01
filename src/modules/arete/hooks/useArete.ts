import type { TFunction } from 'i18next';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { AreteRead } from '@/modules/arete/areteModel';
import { isRecord, readBody, sentenceOf } from '@/modules/arete/areteWire';
import { api } from '@/shared/api';
import type { AreteLineName, AretePicture } from '@/shared/arete-types';
import { useServerFrame } from '@/shared/hooks/useServerFrame';

/** The one frame that moves a line's picture: the store watch's poke of that line's lane, after any write of hers or of her judge. */
const FRAME_KINDS_OF = { arete: ['arete_state'], housekeeping: ['housekeeping_state'] } as const satisfies Record<AreteLineName, readonly [`${AreteLineName}_state`]>;

export type AreteLiveRead = {
  read: AreteRead;
  /** Reads again, and resolves once that read has settled: the station's Try again, and the re-read after its own write. */
  refresh: () => Promise<void>;
};

type Answer = { picture: AretePicture } | { sentence: string };

/**
 * A LINE'S ONE READ: `GET /api/<line>` (`api[line].picture()`), on mount, on every `<line>_state` frame the store watch pokes
 * (`arete_state`, `housekeeping_state`) and on a reconnect (useServerFrame); a burst during a read is one owed read, and nothing
 * ticks. Arete's (line arete, the default) is held once by the rnd module's RndPlace, which counts the foot from it; the
 * Housekeeping line's is held by HousekeepingStation, made when its face is turned to.
 */
export function useArete(line: AreteLineName = 'arete'): AreteLiveRead {
  const { t } = useTranslation();
  const [read, setRead] = useState<AreteRead>({ status: 'loading' });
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
        const answer = await fetchPicture(t, line);
        if (!mounted.current) return;
        setRead((held) => settled(held, answer));
      } while (owed.current);
    })().finally(() => {
      inFlight.current = null;
    });
    inFlight.current = run;
    return run;
  }, [t, line]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useServerFrame(FRAME_KINDS_OF[line], () => {
    void refresh();
  });

  return { read, refresh };
}

/** A landed answer replaces the page whole; a failed one keeps a drawn page and says why over it. */
function settled(held: AreteRead, answer: Answer): AreteRead {
  if ('picture' in answer) return { status: 'ready', picture: answer.picture, failure: null };
  if (held.status === 'ready') return { ...held, failure: answer.sentence };
  return { status: 'unreachable', sentence: answer.sentence };
}

async function fetchPicture(t: TFunction, line: AreteLineName): Promise<Answer> {
  try {
    const response = await api[line].picture();
    const body = await readBody(response);
    if (!response.ok) return { sentence: sentenceOf(body) || t('messages.operationFailed') };
    if (isPicture(body)) return { picture: body };
    console.warn('[useArete] GET /api/' + line + ' answered a body that is not her picture');
    return { sentence: t('messages.operationFailed') };
  } catch (error) {
    console.warn('[useArete] GET /api/' + line + ' could not be read:', error);
    return { sentence: t('messages.networkError') };
  }
}

/** The relay checked the picture field by field (arete-state.service.ts); here only its frame is checked, so an error envelope is never drawn. */
function isPicture(body: unknown): body is AretePicture {
  if (!isRecord(body)) return false;
  const { settings, run, tickets, suggestions } = body;
  return (
    typeof body.generated_at === 'string' &&
    isRecord(settings) &&
    isRecord(settings.schedule) &&
    Array.isArray(settings.projects) &&
    isRecord(run) &&
    'out' in run &&
    'last' in run &&
    Array.isArray(body.ground) &&
    isRecord(tickets) &&
    isRecord(tickets.standing) &&
    Array.isArray(tickets.items) &&
    isRecord(suggestions) &&
    Array.isArray(suggestions.features) &&
    Array.isArray(suggestions.epics) &&
    (body.board === null || isRecord(body.board))
  );
}
