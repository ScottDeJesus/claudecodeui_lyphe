import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { refusalOf } from '@/modules/arete/areteWire';
import { KanbanCardDrawer, ProposalDismissDialog, ProposalOpening, ProposalPromoteDialog, useCardOpening, useProposals } from '@/modules/kanban';
import type { KanbanCardTarget } from '@/modules/kanban';
import type { AreteBoard, AreteSuggestion } from '@/shared/arete-types';
import { api } from '@/shared/api';
import type { KanbanPriority } from '@/shared/kanban-types';
import type { AstrolabePoint, ProposalPromoteTarget } from '@/shared/types';
import { Opening } from '@/shared/ui';

type AreteOpeningsProps = {
  /** The open ticket's card on its board, or null. */
  card: KanbanCardTarget | null;
  /** The open suggestion, or null. */
  suggested: AreteSuggestion | null;
  /** Her board, or null before her first ticket. */
  board: AreteBoard | null;
  /** Where the press that opened it stands now, for the Opening to hang from. */
  anchor: () => AstrolabePoint | null;
  onClose: () => void;
};

/** The station has no instrument for an Opening to stand clear of. */
const noObject = () => null;

/**
 * WHAT A ROW OF HER STATION OPENS, each the bug board's own piece and nothing built here: a ticket's card in the board's drawer
 * (KanbanCardDrawer), and a suggestion in the board's open proposal (ProposalOpening) with its two questions, Promote and
 * Dismiss, asked over it as the board asks them. One at a time, hung from the row that opened it.
 *
 * Rendered by AreteStation outside its scroller, so an Opening measures the room the screen has and not the list's length.
 */
export function AreteOpenings({ card, suggested, board, anchor, onClose }: AreteOpeningsProps) {
  const { t } = useTranslation();
  // Which of its two questions is asked over the open proposal.
  const [asking, setAsking] = useState<'promote' | 'dismiss' | null>(null);

  // The open card, read through its board's own pieces (the kanban barrel's useCardOpening): its writes, walk, course and moves.
  const opening = useCardOpening(card);
  // The open proposal, by the suggestion's id, from the kanban barrel's useProposals: asked only while a suggestion is open.
  const proposals = useProposals(suggested === null ? null : 'all', 'open');
  const proposal = suggested === null || proposals.reading.status !== 'ready'
    ? undefined
    : proposals.reading.proposals.find((each) => each.id === suggested.id);
  const [busy, setBusy] = useState(false);
  // The dispatcher's sentence for the last refused act, kept with the proposal it was said of.
  const [refused, setRefused] = useState<{ id: number; said: string } | null>(null);
  const refusal = refused !== null && proposal !== undefined && refused.id === proposal.id ? refused.said : null;
  // One act on the open proposal, through the bug board's own routes; one that ends it (promote, send back, dismiss) folds the Opening.
  const actOnProposal = (request: (id: number) => Promise<Response>, ends: boolean) => {
    if (proposal === undefined || busy) return;
    const { id } = proposal;
    setBusy(true);
    void refusalOf(() => request(id), t('messages.networkError')).then((said) => {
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
  // An archived card has nothing left to show: the drawer folds with it.
  const onArchiveCard = () => {
    opening.archive();
    onClose();
  };

  const close = () => {
    setAsking(null);
    onClose();
  };

  return (
    <>
      <KanbanCardDrawer
        cardId={opening.cardId}
        autonomy={opening.autonomy ?? board?.autonomy ?? false}
        writes={opening.writes}
        walk={opening.walk}
        titleOf={opening.titleOf}
        onOpenCard={opening.openCard}
        onClose={close}
        anchor={anchor}
        avoid={noObject}
        lanes={opening.lanes}
        laneId={opening.laneId}
        status={opening.status}
        onMove={opening.move}
        onShift={opening.shift}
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
