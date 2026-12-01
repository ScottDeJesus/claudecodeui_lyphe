import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { AreteBusy, AreteRefusal, AreteWhere, AreteWrites } from '@/modules/arete/areteModel';
import { readBody, sentenceOf } from '@/modules/arete/areteWire';
import { api } from '@/shared/api';
import type { AreteLineName, AreteSettingsChange } from '@/shared/arete-types';
import { useToast } from '@/shared/context/ToastContext';

/** The places of the settings sheet whose change is one PUT of her config. */
type AreteSettingsWhere = Extract<AreteWhere, 'schedule' | 'minutes' | 'tickets' | 'judges' | 'projects' | 'include' | 'exclude'>;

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
  /** Bring back on one file a run removed without a card (the housekeeping line's restore door), then the read. */
  restore: (removal: number) => void;
  /** The removal whose Bring back is out, or null. */
  restoring: number | null;
  /** The dispatcher's sentence for a Bring back it refused, with that removal's id, or null. */
  restoreRefusal: { id: number; sentence: string } | null;
};

/**
 * EVERY PRESS OF ARETE'S STATION, one call each: a dispatcher arete verb over /api/arete, the kanban board's own routes for her board,
 * or the launch table's row save.
 *
 * NOTHING IS OPTIMISTIC AND NOTHING HERE HOLDS THE PICTURE: a landed write is followed by the station's own read (refresh), and the
 * arete_state frame redraws it too. A landed write's own line is a toast; a refused one is the dispatcher's sentence, held as the
 * refusal where the press was made, until he reads it or presses again.
 */
export function useAreteWrites(refresh: () => Promise<void>, line: AreteLineName = 'arete'): AreteWritesHook {
  const { t } = useTranslation();
  const toast = useToast();
  const [busy, setBusy] = useState<AreteBusy | null>(null);
  const [refusal, setRefusal] = useState<AreteRefusal | null>(null);
  const [restoring, setRestoring] = useState<number | null>(null);
  const [restoreRefusal, setRestoreRefusal] = useState<{ id: number; sentence: string } | null>(null);
  // The Bring back that is out, read synchronously: a second press while one is out is refused, so one slot never forgets a
  // removal still in flight (which would free its row to send the same restore twice).
  const restoreOut = useRef<number | null>(null);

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

  // Bring back is the housekeeping line's door alone: only a file-sweep line removes files, so only it has any to bring back.
  // Its wait and its refusal stand on the removal's own row, so they are held apart from the presses above.
  const restore = useCallback((removal: number) => {
    if (line !== 'housekeeping') throw new Error('Bring back was pressed on the ' + line + ' line, which removes no file');
    if (restoreOut.current !== null) return;
    restoreOut.current = removal;
    setRestoring(removal);
    setRestoreRefusal(null);
    const run = async () => {
      try {
        const response = await api.housekeeping.restore(removal);
        const said = sentenceOf(await readBody(response));
        if (!response.ok) {
          setRestoreRefusal({ id: removal, sentence: said || t('messages.operationFailed') });
          return;
        }
        if (said !== '') toast({ tone: 'positive', title: said });
        await refresh();
      } catch (error) {
        console.warn('[useAreteWrites] Bring back of removal ' + removal + ' did not complete:', error);
        setRestoreRefusal({ id: removal, sentence: t('messages.networkError') });
      } finally {
        restoreOut.current = null;
        setRestoring((current) => (current === removal ? null : current));
      }
    };
    void run();
  }, [line, t, toast, refresh]);

  return useMemo<AreteWritesHook>(() => {
    // The line's own mount: /api/arete, or /api/housekeeping.
    const doors = api[line];
    return {
      busy,
      refusal,
      restoring,
      restoreRefusal,
      dismiss: () => setRefusal(null),
      go: () => press('head', null, () => doors.go()),
      stop: () => press('head', null, () => doors.stop()),
      judge: (ticket) => press('ticket', ticket, () => doors.judge(ticket)),
      openBoard: (boardId, then) => press('head', null, () => api.kanban.selectBoard(boardId), then),
      settings: (where, change) => press(where, null, () => doors.settings(change)),
      autonomy: (boardId, next) => press('autonomy', null, () => api.kanban.updateBoard(boardId, { autonomy: next })),
      saveLaunch: (save) => press('launch', null, save),
      restore,
    };
  }, [busy, refusal, restoring, restoreRefusal, press, restore, line]);
}
