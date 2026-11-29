import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useApiOverview } from '@/modules/api-tab';
import type { ApiProviderSpend } from '@/modules/api-tab';
import { useHeal } from '@/modules/heal';
import { useRnd } from '@/modules/rnd';
import { api } from '@/shared/api';
import type { KanbanChangelogEntry, KanbanStatsDay } from '@/shared/kanban-types';
import type { DebriefLanding, DebriefStreak } from '@/shared/types';

/** How many days of the board the page asks for: the chart's fourteen, and enough behind them for a streak to be counted. */
const BOARD_DAYS = 30;

/** A day as the page keys it (`YYYY-MM-DD`), in the reader's own zone. */
function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** The fields of the bug dashboard's answer the page reads (the kanban module owns the whole shape). */
type BoardAnswer = { stats: { open: { total: number }; byDay: KanbanStatsDay[] }; changelog: KanbanChangelogEntry[] };

function isBoardAnswer(body: unknown): body is BoardAnswer {
  if (typeof body !== 'object' || body === null) return false;
  const { stats, changelog } = body as { stats?: { open?: { total?: unknown }; byDay?: unknown }; changelog?: unknown };
  return typeof stats === 'object' && stats !== null && typeof stats.open?.total === 'number' && Array.isArray(stats.byDay) && Array.isArray(changelog);
}

/** What the page says of one of the four: its figures, or that it did not answer (`null`); `undefined` while it is still being read. */
export type Debrief = {
  bugs: { fixed: number; opened: number; open: number; fixedYesterday: number; days: KanbanStatsDay[] } | null | undefined;
  heals: { landed: number; blocked: number; closed: number; walking: number } | null | undefined;
  scout: { filed: number; out: boolean; lastFiled: number | null } | null | undefined;
  spend: { total: number; services: ApiProviderSpend[] } | null | undefined;
  /** What landed today, newest first. */
  landings: DebriefLanding[];
  streaks: DebriefStreak[];
  /** Asks the board and the three services again; Heal and R&D are told of their own changes. */
  refresh: () => void;
};

/**
 * THE DAY, READ ONCE FOR ITS PAGE from what the app already asks elsewhere:
 * - the bugs: the bug dashboard's own answer over every board (`api.kanban.dashboard`), its days and its changelog;
 * - the heals: Heal's one reading (`useHeal`);
 * - the scout: R&D's picture, as its feed holds it (`useRnd`);
 * - the spend: the API tab's overview read, for today.
 * No route of its own. A source that did not answer is `null` and the others still say theirs.
 *
 * TODAY is the reader's own day for the heals, the candidates and the list of what landed. The board counts its days in UTC, so
 * its "today" is the last day it answers with.
 *
 * Called once, by `DebriefPanel`.
 */
export function useDebrief(): Debrief {
  const [board, setBoard] = useState<BoardAnswer | null | undefined>(undefined);
  const turnRef = useRef(0);
  const readBoard = useCallback(() => {
    turnRef.current += 1;
    const turn = turnRef.current;
    void api.kanban.dashboard('all', BOARD_DAYS)
      .then(async (response) => {
        const body: unknown = response.ok ? await response.json() : null;
        return isBoardAnswer(body) ? body : null;
      })
      .catch(() => null)
      .then((answer) => {
        if (turn === turnRef.current) setBoard(answer);
      });
  }, []);
  useEffect(() => {
    readBoard();
    return () => {
      turnRef.current += 1;
    };
  }, [readBoard]);

  const heal = useHeal();
  const { picture, failure: scoutFailure } = useRnd();
  const { spends, refresh: readSpend } = useApiOverview('today');

  const refresh = useCallback(() => {
    readBoard();
    readSpend();
    void heal.refresh();
  }, [readBoard, readSpend, heal]);

  return useMemo(() => {
    const today = dayKey(new Date());
    const isToday = (instant: string | number | null) => instant !== null && dayKey(new Date(instant)) === today;
    const landings: DebriefLanding[] = [];
    const streaks: DebriefStreak[] = [];

    let bugs: Debrief['bugs'] = board === undefined ? undefined : null;
    if (board !== null && board !== undefined) {
      const days = board.stats.byDay;
      const last = days[days.length - 1];
      bugs = { fixed: last?.fixed ?? 0, opened: last?.opened ?? 0, open: board.stats.open.total, fixedYesterday: days[days.length - 2]?.fixed ?? 0, days };
      for (const entry of board.changelog) {
        if (isToday(entry.doneAt)) landings.push({ kind: 'bug', key: `bug:${entry.boardId}/${entry.cardId}`, title: entry.title, detail: entry.boardName, at: new Date(entry.doneAt).getTime() });
      }
      // Days in a row with a bug fixed, ending today; a today with none yet does not break a run that reached yesterday.
      let run = 0;
      for (let index = days.length - 1; index >= 0; index -= 1) {
        if (days[index].fixed > 0) run += 1;
        else if (index !== days.length - 1) break;
      }
      if (run >= 2) streaks.push({ kind: 'bugDays', count: run });
    }

    let heals: Debrief['heals'] = heal.state.phase === 'loading' ? undefined : null;
    if (heal.summary !== null) {
      const ended = heal.summary.heals.filter((each) => each.ended_at !== null && isToday(each.ended_at * 1000));
      const done = ended.filter((each) => each.status === 'done');
      heals = {
        landed: done.length,
        blocked: ended.filter((each) => each.status === 'blocked').length,
        closed: done.reduce((sum, each) => sum + each.closed, 0),
        walking: heal.summary.heals.filter((each) => each.status === 'running').length,
      };
      for (const each of done) landings.push({ kind: 'heal', key: `heal:${each.id}`, title: each.kind, detail: String(each.closed), at: (each.ended_at ?? 0) * 1000 });
      // Heals landed in a row since the last one blocked, newest first.
      const newest = heal.summary.heals.filter((each) => each.ended_at !== null).sort((a, b) => (b.ended_at ?? 0) - (a.ended_at ?? 0));
      const firstBlocked = newest.findIndex((each) => each.status !== 'done');
      const clean = firstBlocked === -1 ? newest.length : firstBlocked;
      if (clean >= 3) streaks.push({ kind: 'healsClean', count: clean });
    }

    let scout: Debrief['scout'] = picture === null && scoutFailure === null ? undefined : null;
    if (picture !== null && Array.isArray(picture.candidates)) {
      const filed = picture.candidates.filter((candidate) => isToday(candidate.filed_at));
      scout = { filed: filed.length, out: (picture.scout?.out ?? null) !== null, lastFiled: picture.scout?.last?.filed ?? null };
      for (const candidate of filed) landings.push({ kind: 'candidate', key: `candidate:${candidate.name}`, title: candidate.title, detail: candidate.source ?? '', at: new Date(candidate.filed_at).getTime() });
      const adopted = picture.standing?.adopted ?? 0;
      if (adopted >= 1) streaks.push({ kind: 'adopted', count: adopted });
    }

    let spend: Debrief['spend'];
    if (spends !== null) {
      const read = spends.filter((each) => !each.failed && each.usd !== null);
      spend = read.length === 0 ? null : { total: read.reduce((sum, each) => sum + (each.usd ?? 0), 0), services: spends };
    }

    landings.sort((a, b) => b.at - a.at);
    return { bugs, heals, scout, spend, landings, streaks, refresh };
  }, [board, heal.state.phase, heal.summary, picture, scoutFailure, spends, refresh]);
}
