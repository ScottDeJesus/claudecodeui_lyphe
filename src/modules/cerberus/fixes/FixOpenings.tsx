import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { refusalOf } from '@/modules/cerberus/fixes/fixRefusal';
import type { CerberusFixProblem, CerberusFixView } from '@/shared/cerberus-types';
import { KanbanCardDrawer, ProposalDismissDialog, ProposalOpening, ProposalPromoteDialog, useCardOpening, useProposals } from '@/modules/kanban';
import { api } from '@/shared/api';
import type { KanbanPriority } from '@/shared/kanban-types';
import type { AstrolabePoint, ProposalPromoteTarget } from '@/shared/types';
import { Opening } from '@/shared/ui';

type FixOpeningsProps = {
  /** The row whose ticket is open, or null. */
  card: CerberusFixProblem | null;
  /** The suggested row whose proposal is open, or null. */
  suggested: CerberusFixProblem | null;
  /** Cerberus's board. */
  board: CerberusFixView['board'];
  /** Where the press that opened it stands now, for the Opening to hang from. */
  anchor: () => AstrolabePoint | null;
  onClose: () => void;
};

/** The Fixes view has no instrument for an Opening to stand clear of. */
const noObject = () => null;

/**
 * WHAT A ROW OF THE FIXES VIEW OPENS, each the bug board's own piece and nothing built here: a row's ticket in the board's card
 * drawer (KanbanCardDrawer), so an answer to a walk's question is given where every answer is given; a suggested feature in the
 * board's open proposal (ProposalOpening), with its two questions, Promote and Dismiss, asked over it as the board asks them.
 *
 * One at a time, hung from the press that opened it. FixesView draws this in Cerberus's room, outside the scroller, so an Opening
 * measures the room the screen has and not the length of the list.
 */
export function FixOpenings({ card, suggested, board, anchor, onClose }: FixOpeningsProps) {
  const { t } = useTranslation();
  // Which of its two questions is asked over the open proposal.
  const [asking, setAsking] = useState<'promote' | 'dismiss' | null>(null);

  // The open card, read through its board's own pieces (the kanban barrel's useCardOpening): its writes, walk, course and moves.
  const opening = useCardOpening(card === null || card.ticket === null ? null : { boardId: card.ticket.boardId, cardId: card.ticket.cardId });

  // The open proposal, by the row's proposalId, from the kanban barrel's useProposals: asked only while a suggested row is open.
  const proposals = useProposals(suggested === null ? null : 'all', 'open');
  const proposal = suggested === null || suggested.proposalId === null || proposals.reading.status !== 'ready'
    ? undefined
    : proposals.reading.proposals.find((each) => each.id === suggested.proposalId);
  const [busy, setBusy] = useState(false);
  // The dispatcher's sentence for the last refused act, kept with the proposal it was said of.
  const [refused, setRefused] = useState<{ id: number; said: string } | null>(null);
  const refusal = refused !== null && proposal !== undefined && refused.id === proposal.id ? refused.said : null;
  // One act on the open proposal, through the bug board's own routes; one that ends it (promote, send back, dismiss) folds the Opening.
  const actOnProposal = (request: (id: number) => Promise<Response>, ends: boolean) => {
    if (proposal === undefined || busy) return;
    const { id } = proposal;
    setBusy(true);
    void refusalOf(() => request(id)).then((said) => {
      setBusy(false);
      setRefused(said === null ? null : { id, said });
      if (said !== null) return;
      proposals.retry();
      if (ends) {
        setAsking(null);
        onClose();
      }
    });
  };

  const onPriority = (priority: KanbanPriority) => actOnProposal((id) => api.kanban.setProposalPriority(id, priority), false);
  const onPromote = (target: ProposalPromoteTarget) => actOnProposal((id) => api.kanban.promoteProposal(id, target), true);
  const onSendBack = () => actOnProposal((id) => api.kanban.sendBackProposal(id), true);
  const onDismiss = (reason: string) => actOnProposal((id) => api.kanban.dismissProposal(id, reason), true);
  // A stopgap ticket's card, opened on its board, in the card drawer beside the proposal.
  const onOpenStopgap = (cardId: string, boardId: string) => {
    setAsking(null);
    opening.openCardOn(boardId, cardId);
  };

  // The write verbs, linked titles and lanes of the board the open card is on.
  const cardWrites = opening.writes;
  const cardTitleOf = opening.titleOf;
  const cardLanes = opening.lanes;
  // The open card's walk, from its board's one reader.
  const walk = opening.walk;
  const laneId = opening.laneId;
  const status = opening.status;
  // A link's press inside the drawer: another card of that board.
  const onOpenLinkedCard = opening.openCard;
  const onMoveCard = opening.move;
  const onShiftCard = opening.shift;
  const onArchiveCard = () => {
    opening.archive();
    onClose();
  };
  // The Autonomy of the board the open card is on, read off that board; Cerberus's own stands in until it is read.
  const cardBoardAutonomy = opening.autonomy ?? board.autonomy;

  const close = () => {
    setAsking(null);
    onClose();
  };

  return (
    <>
      <KanbanCardDrawer
        cardId={opening.cardId}
        autonomy={cardBoardAutonomy}
        writes={cardWrites}
        walk={walk}
        titleOf={cardTitleOf}
        onOpenCard={onOpenLinkedCard}
        onClose={close}
        anchor={anchor}
        avoid={noObject}
        lanes={cardLanes}
        laneId={laneId}
        status={status}
        onMove={onMoveCard}
        onShift={onShiftCard}
        onArchive={onArchiveCard}
        fresh={false}
      />

      <Opening
        open={proposal !== undefined}
        anchor={anchor}
        onClose={close}
        backLabel={t('kanban.drawer.close')}
        source={proposal === undefined ? '' : [t('kanban.proposed.state.open'), t('kanban.proposed.kind.' + proposal.kind)].join(' · ')}
        title={proposal?.title}
        status={proposal === undefined ? undefined : { word: t('kanban.priority.' + proposal.priority), tone: proposal.priority === 'high' ? 'warn' : 'neutral' }}
        width={360}
        marks={{ 'data-proposal': proposal === undefined ? '' : String(proposal.id) }}
      >
        {proposal !== undefined && (
          <ProposalOpening
            proposal={proposal}
            busy={busy}
            // A refusal is said where its question is: in the Opening only while no question is open over it.
            refusal={asking === null ? refusal : null}
            onPriority={onPriority}
            onPromote={() => setAsking('promote')}
            onSendBack={onSendBack}
            onDismiss={() => setAsking('dismiss')}
            onOpenCard={onOpenStopgap}
          />
        )}
        {proposal !== undefined && asking === 'promote' && (
          <ProposalPromoteDialog proposal={proposal} busy={busy} refusal={refusal} onPromote={onPromote} onClose={() => setAsking(null)} />
        )}
        {proposal !== undefined && asking === 'dismiss' && (
          <ProposalDismissDialog proposal={proposal} busy={busy} refusal={refusal} onDismiss={onDismiss} onClose={() => setAsking(null)} />
        )}
      </Opening>
    </>
  );
}
