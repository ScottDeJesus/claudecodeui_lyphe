import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { GinaActState } from '@/modules/daybook-feedback/utils/ginaModel';
import { readActAnswer, type ActAnswer } from '@/modules/daybook-feedback/utils/ginaWire';
import { api } from '@/shared/api';
import type { GinaAct, GinaAsideBody, GinaBugBody, GinaFeatureBody, GinaOutcome } from '@/shared/daybook-feedback-types';

type NoteActs = {
  act: GinaActState;
  fileBug: (id: number, body: GinaBugBody) => void;
  makeFeature: (id: number, body: GinaFeatureBody) => void;
  setAside: (id: number, body: GinaAsideBody) => void;
  /** Lets go of the last answer (a refusal, a 502): another form is chosen, or the sheet is left. */
  clear: () => void;
};

/**
 * THE GINA FACE'S THREE ACTS: Bug, Feature and Set aside through `api.daybookFeedback`, one press at a time. The lane
 * answers 201 and 409 with the decision the note now holds (`onDecided` hears it), 422 with the house's words (nothing was
 * made), 502 with what was made but not recorded (pressing again records it: the verbs find their own earlier work), and
 * anything else, or nothing, as an answer the face cannot read. The answer is held until `clear`; one that comes after
 * the sheet was left is not drawn on whatever form is open now, though a decision it recorded is still told.
 *
 * Used by this module's root, `GinaView`.
 */
export function useNoteActs(onDecided: (id: number, outcome: GinaOutcome) => void): NoteActs {
  const { t } = useTranslation();
  const [act, setAct] = useState<GinaActState>({ phase: 'idle' });
  // Which press the screen waits on; `clear` moves it on. A ref: it steers what an answer may draw and nothing draws from it.
  const round = useRef(0);
  const isPressing = useRef(false);
  const decided = useRef(onDecided);
  useLayoutEffect(() => {
    decided.current = onDecided;
  });

  const press = useCallback(async (kind: GinaAct, id: number, send: () => Promise<Response>) => {
    if (isPressing.current) return;
    isPressing.current = true;
    round.current += 1;
    const mine = round.current;
    setAct({ phase: 'running', act: kind });
    const answer = await answerOf(send);
    if (answer.kind === 'recorded') decided.current(id, answer.outcome);
    if (round.current !== mine) return;
    isPressing.current = false;
    if (answer.kind === 'recorded') setAct({ phase: 'idle' });
    else if (answer.kind === 'unmade') setAct({ phase: 'unmade', act: kind, made: answer.made });
    else setAct({ phase: 'refused', act: kind, words: answer.kind === 'refused' ? answer.words : t('cerberus.gina.act.unread') });
  }, [t]);

  const clear = useCallback(() => {
    round.current += 1;
    isPressing.current = false;
    setAct({ phase: 'idle' });
  }, []);

  return {
    act,
    fileBug: (id, body) => void press('bug', id, () => api.daybookFeedback.fileBug(id, body)),
    makeFeature: (id, body) => void press('feature', id, () => api.daybookFeedback.makeFeature(id, body)),
    setAside: (id, body) => void press('aside', id, () => api.daybookFeedback.setAside(id, body)),
    clear,
  };
}

/** One press sent and its answer read; a press that could not be sent is an answer nobody can read. */
async function answerOf(send: () => Promise<Response>): Promise<ActAnswer> {
  try {
    const response = await send();
    const body: unknown = await response.json().catch(() => null);
    return readActAnswer(response.status, body);
  } catch (failure) {
    console.warn('An act on a note from Gina could not be sent to the daybook-feedback lane.', failure);
    return { kind: 'unread' };
  }
}
