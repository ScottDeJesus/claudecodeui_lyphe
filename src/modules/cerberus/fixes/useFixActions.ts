import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCerberus } from '@/modules/cerberus/context/CerberusContext';
import { problemId } from '@/modules/cerberus/fixes/fixModel';
import type { FixEntry } from '@/modules/cerberus/fixes/fixModel';
import { refusalOf } from '@/modules/cerberus/fixes/fixRefusal';
import { useProjectEffectsState } from '@/modules/project-workspace';
import { api } from '@/shared/api';
import type { CerberusCatalogEntryView, CerberusFixProblem, CerberusFixView, CerberusRunView } from '@/shared/cerberus-types';
import { useToast } from '@/shared/context/ToastContext';
import type { CerberusSheetTarget } from '@/shared/types';

type FixActionsInput = {
  /** The page's view, or null while it is not read: a press that needs Cerberus's board waits for it. */
  view: CerberusFixView | null;
  /** The page's own read, asked again after each write so the row moves to where the server says it stands. */
  refresh: () => Promise<void>;
  /** The tab's own way to a check's sheet. */
  onOpenSheet: (target: CerberusSheetTarget) => void;
};

export type FixActions = {
  entries: ReadonlyMap<string, FixEntry>;
  busyRow: string | null;
  refusals: ReadonlyMap<string, string>;
  fixersHeld: number | null;
  onAutonomy: (on: boolean) => void;
  onFixersMove: (fixers: number) => void;
  onFixers: (fixers: number) => void;
  onOpenBoard: () => void;
  onOpenDiagnosis: (problem: CerberusFixProblem) => void;
  onRun: (entryId: string) => void;
  onAuto: (entryId: string, on: boolean) => void;
  onRestart: (problem: CerberusFixProblem) => void;
  onCloseTicket: (problem: CerberusFixProblem) => void;
};

/**
 * EVERY PRESS OF THE FIXES PAGE, and what the page holds while one is out.
 *
 * Each goes through the door that already owns it, never a second one: Fix on its own is the kanban board's own PATCH of Cerberus's
 * board; Fixers at once is the bug board's settings door (`diagnosedWidth`); Run it and Run it on its own are the Cerberus provider's
 * `runEntry` and `setAuto` (which toast their own refusals and re-read the catalog); Start again and Close the ticket are the fix
 * pipeline's two routes, whose refusal is kept on the row as it came. Open Cerberus's board selects that board (boards are global)
 * and brings the Bugs view forward. Every landed write re-reads the page.
 *
 * Used by FixesView.
 */
export function useFixActions({ view, refresh, onOpenSheet }: FixActionsInput): FixActions {
  const { t } = useTranslation();
  const toast = useToast();
  const { setActiveTab } = useProjectEffectsState();
  const { catalog, overview, starting, runEntry, setAuto } = useCerberus();
  const running = overview?.running;
  const entries = useMemo(() => entriesById(catalog ?? [], running ?? [], starting), [catalog, running, starting]);
  const [busyRow, setBusyRow] = useState<string | null>(null);
  const [refusals, setRefusals] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [fixersHeld, setFixersHeld] = useState<number | null>(null);
  const board = view?.board ?? null;

  const warn = (titleKey: string, fallback: string, said: string) => {
    toast({ tone: 'warn', title: t(titleKey, { defaultValue: fallback }), message: said });
  };

  const pressRow = async (problem: CerberusFixProblem, request: () => Promise<Response>) => {
    const id = problemId(problem);
    setBusyRow(id);
    const refused = await refusalOf(request);
    setRefusals((held) => {
      const next = new Map(held);
      if (refused === null) next.delete(id);
      else next.set(id, refused);
      return next;
    });
    await refresh();
    setBusyRow((busy) => (busy === id ? null : busy));
  };

  const onAutonomy = (on: boolean) => {
    if (board === null) return;
    void (async () => {
      const refused = await refusalOf(() => api.kanban.updateBoard(board.id, { autonomy: on }));
      if (refused !== null) warn('cerberus.fixes.auto.notSaved', 'Fix on its own was not changed', refused);
      await refresh();
    })();
  };

  const onFixers = (fixers: number) => {
    setFixersHeld(fixers);
    void (async () => {
      const refused = await refusalOf(() => api.settings.saveBugBoard({ diagnosedWidth: fixers }));
      if (refused !== null) warn('cerberus.fixes.fixers.notSaved', 'Fixers at once was not changed', refused);
      await refresh();
      // Let go only once the page holds the lane's own number, so the knob never jumps back to the old one in between.
      setFixersHeld(null);
    })();
  };

  const onOpenBoard = () => {
    if (board === null) return;
    void (async () => {
      const refused = await refusalOf(() => api.kanban.selectBoard(board.id));
      if (refused !== null) {
        warn('cerberus.fixes.openBoardFailed', "Cerberus's board could not be opened", refused);
        return;
      }
      setActiveTab('kanban');
    })();
  };

  const onOpenDiagnosis = (problem: CerberusFixProblem) => {
    onOpenSheet({ node: problem.node, ...checkOf(problem) });
  };

  const onRestart = (problem: CerberusFixProblem) => {
    const { service, check } = checkOf(problem);
    void pressRow(problem, () => api.cerberus.restartFix(problem.node, service, check));
  };

  const onCloseTicket = (problem: CerberusFixProblem) => {
    const { service, check } = checkOf(problem);
    void pressRow(problem, () => api.cerberus.closeFix(problem.node, service, check));
  };

  return {
    entries,
    busyRow,
    refusals,
    fixersHeld,
    onAutonomy,
    onFixersMove: setFixersHeld,
    onFixers,
    onOpenBoard,
    onOpenDiagnosis,
    onRun: (entryId) => {
      void runEntry(entryId);
    },
    onAuto: (entryId, on) => {
      void setAuto(entryId, on);
    },
    onRestart,
    onCloseTicket,
  };
}

/** The catalog by id, as a row reads an entry: its name, its own switch, and whether a run of it is out (pressed, or not yet ended). */
function entriesById(catalog: CerberusCatalogEntryView[], running: CerberusRunView[], starting: readonly string[]): ReadonlyMap<string, FixEntry> {
  return new Map(catalog.map((entry) => [entry.id, {
    id: entry.id,
    name: entry.name,
    auto: entry.auto,
    running: starting.includes(entry.id) || running.some((run) => run.entry === entry.id),
  }]));
}

/** A problem's key is `<service>/<check>`: the service is the part before the first slash, as the sheet reads it. */
function checkOf(problem: CerberusFixProblem): { service: string; check: string } {
  const cut = problem.key.indexOf('/');
  return cut < 0 ? { service: problem.key, check: '' } : { service: problem.key.slice(0, cut), check: problem.key.slice(cut + 1) };
}
