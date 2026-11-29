import { lazy } from 'react';

// The board's one door. Its consumer is src/modules/project-workspace/WorkspaceMain.tsx, which
// mounts it while the Kanban tab is active and unmounts it the moment another tab is.
//
// BESIDE IT, THE PIECES CERBERUS'S FIXES VIEW COMPOSES (src/modules/cerberus/fixes): the card drawer, the open proposal
// with its two questions, and the proposals' read. Nothing else leaves this module: not the mutations, not the lane
// policy. A policy that must be decided in one place stays read in one.

// Lazy: the panel is its tab's whole tree and loads on the tab's first open, so importing this
// barrel for anything else never pulls the panel into the first page load.
export const KanbanPanel = lazy(() => import('@/modules/kanban/KanbanPanel').then((m) => ({ default: m.KanbanPanel })));

export { KanbanCardDrawer } from '@/modules/kanban/card-drawer/KanbanCardDrawer';
export { useCardOpening } from '@/modules/kanban/card-drawer/useCardOpening';
export type { KanbanCardOpening, KanbanCardTarget } from '@/modules/kanban/card-drawer/useCardOpening';
export { ProposalDismissDialog } from '@/modules/kanban/proposed/ProposalDismissDialog';
export { ProposalOpening } from '@/modules/kanban/proposed/ProposalOpening';
export { ProposalPromoteDialog } from '@/modules/kanban/proposed/ProposalPromoteDialog';
export { useProposals } from '@/modules/kanban/proposed/useProposals';
