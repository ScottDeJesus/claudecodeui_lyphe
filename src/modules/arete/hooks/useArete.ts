import type { TFunction } from 'i18next';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { AreteRead } from '@/modules/arete/areteModel';
import { isRecord, readBody, sentenceOf } from '@/modules/arete/areteWire';
import { api } from '@/shared/api';
import type { AretePicture } from '@/shared/arete-types';
import { useServerFrame } from '@/shared/hooks/useServerFrame';

/** The one frame that moves her picture: the store watch's poke of her lane, after any write of hers or of her judge. */
const ARETE_FRAME_KINDS = ['arete_state'] as const;

export type AreteLiveRead = {
  read: AreteRead;
  /** Reads again, and resolves once that read has settled: the station's Try again, and the re-read after its own write. */
  refresh: () => Promise<void>;
};

type Answer = { picture: AretePicture } | { sentence: string };

/**
 * ARETE'S ONE READ: `GET /api/arete`, on mount, on every `arete_state` frame, and on a reconnect (useServerFrame). IT IS TOLD, IT
 * NEVER ASKS ON A CLOCK: no interval, no timer.
 *
 * COALESCED: a burst of frames during one read is ONE more read, and a caller that asks while a read is out waits for that read and
 * the one it owed. A first read that fails is `unreachable` with its sentence; a later one keeps the page drawn and says why
 * (`failure`), so the station draws the last picture under a line saying how old it is.
 *
 * Held once by the rnd module's RndPlace, which counts the foot from it (suggestedOf) and hands it to AreteStation.
 */
export function useArete(): AreteLiveRead {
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
        const answer = await fetchPicture(t);
        if (!mounted.current) return;
        setRead((held) => settled(held, answer));
      } while (owed.current);
    })().finally(() => {
      inFlight.current = null;
    });
    inFlight.current = run;
    return run;
  }, [t]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useServerFrame(ARETE_FRAME_KINDS, () => {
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

async function fetchPicture(t: TFunction): Promise<Answer> {
  try {
    const response = await api.arete.picture();
    const body = await readBody(response);
    if (!response.ok) return { sentence: sentenceOf(body) || t('messages.operationFailed') };
    if (isPicture(body)) return { picture: body };
    console.warn('[useArete] GET /api/arete answered a body that is not her picture');
    return { sentence: t('messages.operationFailed') };
  } catch (error) {
    console.warn('[useArete] GET /api/arete could not be read:', error);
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
