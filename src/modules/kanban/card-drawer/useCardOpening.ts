import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useKanbanDrag } from '@/modules/kanban/hooks/useKanbanDrag';
import { useKanbanLanes } from '@/modules/kanban/hooks/useKanbanLanes';
import { useKanbanMutations, type KanbanMutations } from '@/modules/kanban/hooks/useKanbanMutations';
import { useKanbanWalks } from '@/modules/kanban/hooks/useKanbanWalks';
import { useLinkedTitles } from '@/modules/kanban/hooks/useLinkedTitles';
import { bugStatusOf } from '@/modules/kanban/utils/bugHoop';
import { kanbanLanes, laneOfStatus, type KanbanLaneSpec } from '@/modules/kanban/utils/lanePolicy';
import type { KanbanLinkedTitle, KanbanWalk } from '@/modules/kanban/utils/walkModel';
import { api, readApiJson } from '@/shared/api';
import type { KanbanBoard } from '@/shared/kanban-types';

/** One card on one board. */
export type KanbanCardTarget = { boardId: string; cardId: string };

/** Everything KanbanCardDrawer is handed, read off the card's own board, for a screen outside the Bugs view. */
export type KanbanCardOpening = {
  /** The card the drawer is open on: the one asked for, or one opened from inside it (a link, a stopgap); null for none. */
  cardId: string | null;
  /** The Autonomy of the card's board, or null until the board list answers. */
  autonomy: boolean | null;
  writes: KanbanMutations;
  walk: KanbanWalk | null;
  titleOf: (cardId: string) => KanbanLinkedTitle;
  lanes: KanbanLaneSpec[];
  laneId: string | null;
  status: ReturnType<typeof bugStatusOf>;
  openCard: (cardId: string) => void;
  openCardOn: (boardId: string, cardId: string) => void;
  move: (laneId: string) => void;
  shift: (step: -1 | 1) => void;
  archive: () => void;
};

/**
 * THE BOARD'S OWN PIECES FOR ONE OPEN CARD, so a screen that is not the Bugs view (Cerberus's Fixes page) opens a card in the same
 * drawer, with the same writes, walk, course and moves the board gives it: the lanes hook, the one mutations hook over its applier,
 * the drag's moves, the walks off the dispatcher's feed and the linked titles. Nothing here is a second idea of a card.
 *
 * A card opened from inside the drawer (a link's press, a proposal's stopgap) replaces the one asked for until another is asked.
 */
export function useCardOpening(asked: KanbanCardTarget | null): KanbanCardOpening {
  const { t } = useTranslation();
  const askedKey = asked === null ? null : asked.boardId + '/' + asked.cardId;
  // A card opened from inside, kept with the ask it was opened under: a new ask drops it with no effect to run.
  const [moved, setMoved] = useState<{ from: string | null; to: KanbanCardTarget } | null>(null);
  const target = moved !== null && moved.from === askedKey ? moved.to : asked;
  const boardId = target?.boardId ?? null;
  const cardId = target?.cardId ?? null;

  const autonomy = useBoardAutonomy(boardId);
  const lanes = useMemo(() => kanbanLanes(autonomy ?? false), [autonomy]);
  const board = useKanbanLanes(boardId, lanes);
  const writes = useKanbanMutations({ applyCard: board.applyCard });
  const drag = useKanbanDrag({
    specs: lanes,
    cardIds: (laneId) => board.cardIds(laneId),
    summaryOf: board.summaryOf,
    countOf: board.countOf,
    applyCardMove: board.applyCardMove,
    move: writes.moveCard,
    announce: board.announce,
  });
  const walkOf = useKanbanWalks(boardId, board.summaryOf);
  const titleOf = useLinkedTitles(boardId, board.summaryOf);

  // Read off this render's lanes, as the board's hoop is: summaryOf reads through a ref a render may not.
  const summary = cardId === null ? null : (lanes.flatMap((spec) => board.laneSummaries(spec)).find((each) => each.id === cardId) ?? null);
  const walk = cardId === null ? null : walkOf(cardId);

  return {
    cardId,
    autonomy,
    writes,
    walk,
    titleOf,
    lanes,
    laneId: summary === null ? null : (laneOfStatus(lanes, summary.status)?.id ?? null),
    status: summary === null ? null : bugStatusOf(summary, walk, t),
    openCard: (next) => {
      if (boardId !== null) setMoved({ from: askedKey, to: { boardId, cardId: next } });
    },
    openCardOn: (nextBoard, next) => setMoved({ from: askedKey, to: { boardId: nextBoard, cardId: next } }),
    move: (laneId) => {
      if (cardId !== null) void drag.moveCardToLane(cardId, laneId);
    },
    shift: (step) => {
      if (cardId !== null) void drag.moveCard(cardId, 0, step);
    },
    archive: () => {
      if (cardId !== null) void writes.archiveCard(cardId, board.summaryOf(cardId));
    },
  };
}

/** The board's Autonomy off the board list, read when the board changes; null until it answers, or for a board the list does not hold. */
function useBoardAutonomy(boardId: string | null): boolean | null {
  const [known, setKnown] = useState<{ boardId: string; autonomy: boolean } | null>(null);
  useEffect(() => {
    if (boardId === null) return undefined;
    let live = true;
    void (async () => {
      try {
        const body = await readApiJson<{ boards?: KanbanBoard[] }>(await api.kanban.boards());
        const found = body.boards?.find((each) => each.id === boardId);
        if (live && found !== undefined) setKnown({ boardId, autonomy: found.autonomy });
      } catch (error) {
        console.warn(`[useCardOpening] the board list could not be read for board ${boardId}:`, error);
      }
    })();
    return () => {
      live = false;
    };
  }, [boardId]);
  return known !== null && known.boardId === boardId ? known.autonomy : null;
}
