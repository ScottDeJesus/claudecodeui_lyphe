import { ActivityIcon } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import {
  byArc,
  DispatchArcDecks,
  doneDismiss,
  HiddenPlans,
  landFocusInHome,
  MasterController,
  moveCard,
  PlanCard,
  PlanningCard,
  useCardRanks,
  useDispatcherPlans,
  usePutAway,
} from '@/modules/dispatcher';
import { DISPATCHER_ALL_TOPIC, useLiveTopic } from '@/modules/live-bus';
import { useLaneFoldPrune } from '@/modules/runner-tab/hooks/useLaneFoldPrune';
import { useQueueLineSort } from '@/modules/runner-tab/hooks/useQueueLineSort';
import { LANE_WALL_GRID, SCREEN_FRAME } from '@/shared/constants';
import { Badge, Button, EmptyState, ScrollArea } from '@/shared/ui';
import { useSortable } from '@/shared/ui/sortable/useSortable';
import { cn } from '@/shared/utils';
import type { DispatcherLanePicture } from '@/shared/types';

/**
 * Pages an arc deck's strip so the named plan's card stands centred in it — the reveal's second move,
 * after the pane has scrolled to the deck. The strip is one card per view and opens on the arc's current
 * card, so a plan anywhere else on it would otherwise sit a whole strip-width off screen. Only the strip's
 * own scroll moves, by the card's measured distance from the strip's centre (`DeckStrip` reads its
 * position off that scroll, so its arrows, its `Card N of M` line and its map follow). A deck with no
 * such card, or a strip with no width (a folded deck), is left exactly as it stands. It answers the card
 * it paged to (or `null`), for the reveal's third move: scrolling that card whole into view.
 */
function pageStripToCard(deck: Element, plan: string): HTMLElement | null {
  const strip = deck.querySelector<HTMLElement>('[data-arc-strip]');
  const card = strip?.querySelector<HTMLElement>(`[data-dispatcher-card][data-plan-name="${CSS.escape(plan)}"]`);
  if (!strip || !card) return null;
  const stripBox = strip.getBoundingClientRect();
  const cardBox = card.getBoundingClientRect();
  strip.scrollLeft += cardBox.left + cardBox.width / 2 - (stripBox.left + stripBox.width / 2);
  return card;
}

/**
 * The Roadmap tab's In flight face: every plan the dispatcher is carrying, each as a whole card.
 *
 * IT READS THE BUS AND NOTHING ELSE. `useDispatcherPlans` hands it the retained `dispatcher:all`
 * value, so this pane paints on its FIRST render with whatever the bus was already holding rather
 * than blank until the dispatcher next moves — which is what makes selecting the tab feel instant. It
 * fetches nothing on mount and owns no state of its own; the seed and the socket are `DispatcherFeed`'s
 * job, one level up and one module-internal file away.
 *
 * THE CARD ITSELF FOLDS, ONE BUTTON PER HEADER, AND THIS PANE PRUNES THE MEMORY. The fold is the
 * house's own (`CardFoldToggle` over `useCardFold`, the chevron the chat's shape cards wear), and
 * `useLaneFoldPrune` hands the fold store the cards this lane still carries, drawn and hidden alike,
 * through the same hook the gutter widget calls, so the two homes cannot disagree about which folds are
 * worth keeping.
 *
 * THE COUNT IS OF THE CARDS DRAWN — plans paused, queued and ended included, the hidden and dismissed
 * ones not — and
 * it agrees with the In flight face's pill because both read the same `count` off the same hook: the
 * pill from `RoadmapTab`, this header from here, one value with two readers. A pill of 3 over a panel
 * of 2 cards would make a liar of one of them.
 *
 * `data-runner-panel` is the browser harness's handle, on the ROOT: a probe scopes every reading to
 * THIS pane, so a card the operator's own lane puts on screen at the same moment is never mistaken
 * for the one under test.
 *
 * THE PANE IS A WALL, AND AN ARC IS NOT A ROW OF IT. The plans NO arc holds are drawn whole in an
 * auto-fill grid across the pane's full width (`LANE_WALL_GRID`), because the glance face makes those
 * cards short and alike — a head, a track of nodes, a caption and at most a few lines of what is
 * moving — and short, alike cards read best side by side, where a measured column stacked them into
 * one long scroll and left most of a desktop workspace empty. On a phone the same grid is one card a
 * row. A PLAN OF AN ARC IS NOT ONE OF THOSE: it is paged in its arc's strip, one card per view
 * (`DeckStrip`; operator, 2026-09-26: "please bring back the swipable plan cards if it's under an
 * arc"), so the wall here is one layout for the loose plans and the strip is another for the arcs.
 *
 * THE PLANS ARE NESTED BY ARC. The lane is split by ONE rule (`byArc`, so this pane and the chat
 * gutter's widget cannot group differently): every arc of it is one DECK holding the plans of that
 * arc in the ARC's own walk order — one strip inside the deck, with the arc's flow over it — and
 * the plans no arc holds are `PlanCard`s in the wall's grid below the decks.
 *
 * IN FLIGHT IS THE QUEUE, WORKED TOP DOWN (operator, 2026-10-14). The decks of the epics whose turn is
 * open come FIRST, as a list of their own (`byArc`'s `line`), in the order the dispatcher starts them
 * in, each head carrying its place and its turn; the dial in the header says how many run at once
 * (`MasterController`). A drop among them moves the epic in the dispatcher's queue (`useQueueLineSort`). The
 * queue moves a deck on its own only at a turn's ends: a new epic joins at the back, a finished one
 * goes below the queue, among the other decks.
 *
 * THE OTHER CARDS STAND WHERE THE OPERATOR PUT THEM AND NOWHERE ELSE. The other decks and the wall's
 * cards each keep the shared order among their own kind (`byArc`'s `groups` and `rest`; the order is
 * `cardOrder.ts`'s), and each of those two lists is sortable: a free press on a card carries it, the grid lays itself out
 * around the gap, and a drop writes one rank (`moveCard`). The wall is two-dimensional, so a card
 * can be dropped into any slot of its rows; decks reorder among decks and plans among plans — a
 * deck and a plan swap places only in the widget, which draws them in one column. Every press passes the lane's own carried names, which is what the put-away store
 * (`hiddenPlans.ts`) prunes its list against: `usePutAway` is a card's corner (Dismiss on a done card,
 * the dispatcher's Hide on an unfinished one), `doneDismiss` the header's `Dismiss done · N`, and `HiddenPlans` at the
 * foot is the way back from a Hide. A dismissed card has no way back and needs none: the dispatcher
 * still holds the plan, and the card returns by itself when the plan has news.
 *
 * THE PLANNING CARD COMES FIRST, ALWAYS (`PlanningCard`, operator 2026-11-07): what is being planned, one line per feature or epic, and
 * the one place Pause planning and Resume planning are pressed. It stands at the top of the scroll body in a measure of its own
 * (`max-w-3xl`), so a line's name and its press are never a wall apart, and it reads `Nothing being planned` when nothing is — the area
 * is always where the operator looks for it.
 *
 * The EmptyState is reachable and is not dead code: the tab is never off the bar, so a lane with no
 * plan on it — or one whose last plan ends under a person standing here — draws this under the Planning card, never a missing
 * tab. It shows only when nothing is DRAWN and nothing is being planned — no plan, no arc and no Planning line: an arc whose plans
 * have all been put away draws no deck at all (`useDispatcherPlans` drops it), and "nothing in flight" under a soul at work would be
 * the pane's one lie. `HiddenPlans` closes the body either way, because a lane whose every unfinished plan is hidden must still offer
 * the way back.
 *
 * IT IS ALSO THE LANDING'S DESTINATION (`revealPlan` / `onRevealed`). A tap on a plan's prompt opens
 * the page on `?runner=<plan>` (`useRunnerLanding`), and that plan's card has to be somewhere a
 * person can see it, however far down the wall or the deck stack it sits and however far along its
 * deck's strip. The pane does that and NOTHING ELSE: it scrolls, it unfolds nothing, it un-hides nothing, and it retires the request the
 * moment the bus has SPOKEN — a board that has been dealt and holds nothing is an answer, and a
 * request left pending over it would move the pane long after the tap, with no `?runner=` in the URL
 * left to explain why.
 */
type RunnerPanelProps = {
  /** The plan a `?runner=` landing named, held by `useRunnerLanding` until this pane has tried to bring its card into view. `null` on every ordinary visit to the tab. */
  revealPlan?: string | null;
  /** Called once the reveal has run, whether or not a card was found, so the workspace retires the request. */
  onRevealed: () => void;
};

export function RunnerPanel({ revealPlan = null, onRevealed }: RunnerPanelProps) {
  const { t } = useTranslation();
  const { plans, hidden, arcs, planning, count, carriedNames } = useDispatcherPlans();
  const putAway = usePutAway(carriedNames);
  // The topic's own value, for the one fact `useDispatcherPlans` folds away on purpose: `undefined` is
  // "nothing retained yet", which a board that has been dealt and drawn empty is NOT. Same topic, so
  // the two reads agree within one render. The reveal effect below is the only reader.
  const retained = useLiveTopic<DispatcherLanePicture>(DISPATCHER_ALL_TOPIC);
  const ranks = useCardRanks();
  const split = useMemo(() => byArc(plans, arcs, ranks), [plans, arcs, ranks]);
  const { line, groups: decks } = split;
  const sortLine = useQueueLineSort(line);
  // The other two sortable lists: the decks, and the plans of no arc in the wall. A drop hands `moveCard`
  // the cards of ITS list for the neighbours' ranks, and the whole lane's names to prune against.
  const deckKeys = useMemo(() => split.groups.map((group) => group.arc.name), [split]);
  const wallKeys = useMemo(() => split.rest.map((plan) => plan.name), [split]);
  const sortDecks = useSortable({
    keys: deckKeys,
    onReorder: (carried, order) => moveCard(carried, order, split.groups.map((group) => group.arc), carriedNames),
  });
  const wallPlans = useMemo(() => new Map(split.rest.map((plan) => [plan.name, plan])), [split]);
  const { order: wallOrder, attachList: attachWall, itemProps: wallItemProps } = useSortable({
    keys: wallKeys,
    onReorder: (carried, order) => moveCard(carried, order, split.rest, carriedNames),
  });
  useLaneFoldPrune(plans, hidden, arcs);
  const done = doneDismiss(plans, carriedNames);
  // The pane's root: where `Dismiss done · N` hands the keyboard on once the button has left with its count.
  const panelRef = useRef<HTMLDivElement>(null);

  // `Dismiss done · N` takes itself away (nothing done is left to dismiss), so a keyboard reader who
  // pressed it would land on `<body>`. On the next frame, once the write has re-rendered the pane,
  // focus goes where `landFocusInHome` finds: the first corner press, else `Hidden · N`, else the pane.
  const dismissDone = (dismiss: () => void) => {
    dismiss();
    requestAnimationFrame(() => {
      if (panelRef.current !== null) landFocusInHome(panelRef.current);
    });
  };

  // THE LANDING'S OTHER HALF: bring the named plan's card into this pane's view. It waits until the
  // bus has SPOKEN — on a cold page nothing is retained when this pane mounts (the pane paints off
  // that same value), so a lookup run on the first frames would read a board the feed has not filled
  // yet and retire a request that had nothing to find. An empty lane is not that case: the
  // bus spoke, the board was dealt, and it holds no card, so the request is retired there rather than
  // left pending to move the pane whenever a plan next appears. A plan of an arc is reached in TWO
  // moves, because an arc pages its plans one per view in its strip (`DeckStrip`): the pane scrolls to
  // the ARC'S DECK, then the deck's strip is paged to the plan's own card (`pageStripToCard`), so a
  // plan that is not the card the strip opens on is in view and not a card away. `onRevealed` is
  // called either way, so a plan the operator has put away since the push — or a name the lane does
  // not carry at all — retires the request instead of re-scrolling on every frame.
  useEffect(() => {
    if (revealPlan === null) return;
    if (retained === undefined) return;
    const root = panelRef.current;
    if (root !== null) {
      // The arc comes off the lane's own drawn plan (`useDispatcherPlans`), never parsed out of a
      // selector: a name no drawn plan carries falls to the loose arm and, failing that, to an epic's deck of that name
      // below; one that is neither finds nothing, and says so by drawing nothing. `CSS.escape` because a plan name is a word from the store, and a wall is
      // not the place to find out what a `"` in it does.
      const arc = plans.find((plan) => plan.name === revealPlan)?.arc ?? null;
      const deckOf = (name: string) => `[data-dispatch-arc][data-arc-name="${CSS.escape(name)}"]`;
      const target = arc !== null
        ? deckOf(arc)
        : `[data-runner-loose-plans] [data-dispatcher-card][data-plan-name="${CSS.escape(revealPlan)}"]`;
      // A name no drawn plan carries may be an EPIC's own (Kaylee's open of an epic names the arc, bare or as `<name>.arc`):
      // it lands on that deck. A name that is neither still finds nothing and says so by drawing nothing.
      const found = root.querySelector(target) ?? (arc === null ? root.querySelector(deckOf(revealPlan.replace(/\.arc$/, ''))) : null);
      found?.scrollIntoView({ block: 'start' });
      // The deck's top is at the top of the pane, and on a phone the epic's own header above the plan's card
      // pushes the card's foot past the window: the card, not the deck, is what the landing is for, so the
      // pane scrolls on only as far as the card's whole body shows ('nearest' moves nothing for a card already whole in view).
      if (arc !== null && found !== null) pageStripToCard(found, revealPlan)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    onRevealed();
  }, [revealPlan, retained, plans, onRevealed]);

  return (
    // `tabIndex={-1}`: the last place a press that emptied the board hands the keyboard (`landFocusInHome`).
    <div ref={panelRef} tabIndex={-1} className="flex h-full flex-col outline-hidden" data-runner-panel>
      {/* The header's rule spans the pane; what stands on it keeps to the page's frame (`SCREEN_FRAME`), as the wall under
          it does, so the icon stands over the wall's left edge and `Dismiss done · N` over its right. Its first row is the
          title, the count and `Dismiss done · N`; its second is the master controller on a
          line of its own (`basis-full`), which is why `Dismiss done` comes BEFORE it in the markup — a
          full-width row pushes whatever follows it under, and the button belongs at the title's row
          end. The rows stand 12px apart (`gap-y-3`) so the 36px press never touches the controller's
          dropdowns under it. */}
      <div className="border-b border-border">
        <div className={cn(SCREEN_FRAME, 'flex flex-wrap items-center gap-x-2 gap-y-3 py-3')}>
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
            <ActivityIcon className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2 className="text-sm font-medium">{t('runner.title')}</h2>
          {/* No badge at zero: the EmptyState below already says "nothing", and a "0" over it would
              say it a second time in a shape that reads like a count worth checking. */}
          {count > 0 && <Badge tone="neutral">{count}</Badge>}
          {/* Every drawn plan that is done, off the board in ONE write, with nothing added to
              `Hidden`. Not drawn when none is, so the button never offers to dismiss nothing. No
              dialog: it deletes nothing, and the dispatcher keeps every plan. `-my-1` lets the 36px
              button sit in the row's 28px line, so the header keeps one height whether or not it is
              drawn. */}
          {done && (
            <Button variant="secondary" size="sm" className="-my-1 ml-auto" onClick={() => dismissDone(done.dismiss)} data-dismiss-done>
              {t('dispatcher.dismissDone', { count: done.count })}
            </Button>
          )}
          {/* THE MASTER CONTROLLER, the header's second row: the Claude · DeepSeek house switch,
              the board's one Start (only while a plan waits for it), Pause all and the running readout —
              drawn only when the frame states a census. Whole controls wrap onto further lines when a
              phone-wide header has no room. */}
          <MasterController className="basis-full" />
        </div>
      </div>

      <ScrollArea className="flex-1">
        {/* THE PANE: the page's frame, one inset for everything in it, top to bottom — the Planning card,
            the arc decks one under another (each paging its own plans in its own strip), the plans of no
            arc in the wall's grid, and the way back from a Hide. */}
        <div className={cn(SCREEN_FRAME, 'flex min-w-0 flex-col gap-6 py-5')}>
          <div className="min-w-0 max-w-3xl">
            <PlanningCard />
          </div>
          {/* A PLANNING LINE COUNTS AS A ROW of this pane, as a plan or an arc does: "nothing here" under a
              soul at work would be the pane's one lie. */}
          {count === 0 && arcs.length === 0 && planning.length === 0 ? (
            <div className="flex min-w-0 justify-center py-6">
              {/* Over hidden plans the words are "every unfinished feature is hidden", never "nothing is
                  running": a hidden plan may still be finishing the task it had in flight, and the list below says which. */}
              <EmptyState icon={ActivityIcon} title={t(hidden.length > 0 ? 'dispatcher.hidden.allHidden' : 'runner.empty')} />
            </div>
          ) : (
            <>
              {/* THE QUEUE FIRST, top down in the order its epics run, as a list of its own: a drop
                  here moves an epic in the dispatcher's queue, never a card rank. */}
              <DispatchArcDecks groups={line} carriedNames={carriedNames} sort={sortLine} line />
              {/* THE OTHER ARCS SIT BELOW IT AND ABOVE THE PLANS NO ARC HOLDS, by the operator's card
                  order, each deck holding the plans of its own arc: an arc's word and verbs reach every
                  plan of it, so its plans are that arc's own strip rather than cards beside it. A
                  hairline over them marks where the queue ends (`belowLine`). */}
              <DispatchArcDecks groups={decks} carriedNames={carriedNames} sort={sortDecks} belowLine={line.length > 0} />
              {/* The plans of no arc, in the pane's own wall. They are the ONLY cards in this grid: an
                  arc's plans are paged one per view inside their deck's strip, so a loose card is the
                  width the wall gives every card that has no arc to be read under. */}
              {split.rest.length > 0 && (
                <ul ref={attachWall} className={cn('min-w-0', LANE_WALL_GRID)} data-runner-loose-plans>
                  {wallOrder.flatMap((name) => wallPlans.get(name) ?? []).map((plan) => (
                    <li key={plan.name} className="min-w-0" {...wallItemProps(plan.name)}>
                      <PlanCard plan={plan} onPutAway={putAway.plan(plan)} />
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          {/* The hidden list keeps a measure of its own: its rows put a name and its `Show` at
              either end of one line, and across a desktop-wide wall the two would be a screen apart.
              Drawn only when something is hidden, so an empty wrapper adds no gap at the foot. */}
          {hidden.length > 0 && (
            <div className="min-w-0 max-w-2xl">
              <HiddenPlans hidden={hidden} carriedNames={carriedNames} />
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
