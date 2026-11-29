import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { AreteBusy, AreteRefusal, AreteWhere, AreteWrites } from '@/modules/arete/areteModel';
import { readBody, sentenceOf } from '@/modules/arete/areteWire';
import { api } from '@/shared/api';
import type { AreteSettingsChange } from '@/shared/arete-types';
import { useToast } from '@/shared/context/ToastContext';

/** The places of the settings sheet whose change is one PUT of her config. */
type AreteSettingsWhere = Extract<AreteWhere, 'schedule' | 'minutes' | 'tickets' | 'judges' | 'projects'>;

export type AreteWritesHook = AreteWrites & {
  dismiss: () => void;
  go: () => void;
  stop: () => void;
  /** Sends Athena again to a ticket she could not judge. */
  judge: (ticket: number) => void;
  /** Opens her board on the kanban tab: then runs once the board is selected. */
  openBoard: (boardId: string, then: () => void) => void;
  settings: (where: AreteSettingsWhere, change: AreteSettingsChange) => void;
  /** Her board's Autonomy, through the kanban board's own PATCH. */
  autonomy: (boardId: string, next: boolean) => void;
  /** A launch row's save, made from the settings sheet (useAreteLaunch's save). */
  saveLaunch: (save: () => Promise<Response>) => void;
};

/**
 * EVERY PRESS OF ARETE'S STATION, one call each: a dispatcher arete verb over /api/arete, the kanban board's own routes for her board,
 * or the launch table's row save.
 *
 * NOTHING IS OPTIMISTIC AND NOTHING HERE HOLDS THE PICTURE: a landed write is followed by the station's own read (refresh), and the
 * arete_state frame redraws it too. A landed write's own line is a toast; a refused one is the dispatcher's sentence, held as the
 * refusal where the press was made, until he reads it or presses again.
 */
export function useAreteWrites(refresh: () => Promise<void>): AreteWritesHook {
  const { t } = useTranslation();
  const toast = useToast();
  const [busy, setBusy] = useState<AreteBusy | null>(null);
  const [refusal, setRefusal] = useState<AreteRefusal | null>(null);

  // A press that ends lets go of busy only if it still holds it: a later press made elsewhere keeps its own.
  const release = useCallback((held: AreteBusy) => setBusy((current) => (current === held ? null : current)), []);

  const press = useCallback((where: AreteWhere, ticket: number | null, act: () => Promise<Response>, landed?: () => void) => {
    const held: AreteBusy = { where, ticket };
    setBusy(held);
    setRefusal(null);
    const run = async () => {
      try {
        const response = await act();
        const said = sentenceOf(await readBody(response));
        if (!response.ok) {
          setRefusal({ where, ticket, sentence: said || t('messages.operationFailed') });
          return;
        }
        if (said !== '') toast({ tone: 'positive', title: said });
        landed?.();
        await refresh();
      } catch (error) {
        console.warn('[useAreteWrites] the press at ' + where + ' did not complete:', error);
        setRefusal({ where, ticket, sentence: t('messages.networkError') });
      } finally {
        release(held);
      }
    };
    void run();
  }, [t, toast, refresh, release]);

  return useMemo<AreteWritesHook>(() => ({
    busy,
    refusal,
    dismiss: () => setRefusal(null),
    go: () => press('head', null, () => api.arete.go()),
    stop: () => press('head', null, () => api.arete.stop()),
    judge: (ticket) => press('ticket', ticket, () => api.arete.judge(ticket)),
    openBoard: (boardId, then) => press('head', null, () => api.kanban.selectBoard(boardId), then),
    settings: (where, change) => press(where, null, () => api.arete.settings(change)),
    autonomy: (boardId, next) => press('autonomy', null, () => api.kanban.updateBoard(boardId, { autonomy: next })),
    saveLaunch: (save) => press('launch', null, save),
  }), [busy, refusal, press]);
}
