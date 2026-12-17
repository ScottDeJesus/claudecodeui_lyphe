import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FaceTrigger } from '@/modules/dispatcher/FaceTrigger';
import { PlanDecided } from '@/modules/dispatcher/PlanDecided';
import { PlanGates } from '@/modules/dispatcher/PlanGates';
import { PlanHold } from '@/modules/dispatcher/PlanHold';
import { PlanNow } from '@/modules/dispatcher/PlanNow';
import { operatorWords } from '@/modules/dispatcher/operatorWords';
import { currentPhaseKey, phaseWord } from '@/modules/dispatcher/phaseWord';
import { PlanPhaseRow } from '@/modules/dispatcher/PlanPhaseRow';
import { SingleTag } from '@/modules/dispatcher/SingleTag';
import { StatusFlow } from '@/modules/dispatcher/StatusFlow';
import { clockOf, epochOf, phaseProgress, planStatusTone, scheduleClock } from '@/modules/dispatcher/dispatcherState';
import { useDispatcherPlans } from '@/modules/dispatcher/hooks/useDispatcherPlans';
import { useElapsed } from '@/shared/hooks/useElapsed';
import { Badge, Collapsible, CollapsibleContent } from '@/shared/ui';
import type { DispatcherPlan, LaneFlowNode } from '@/shared/types';

/**
 * A plan as its card draws it, in pieces with no frame of their own — the card's face over the
 * dispatcher's document. What moves the plan is next door (`PlanControls.tsx`).
 *
 * EVERY STRING REACHES THE DOM AS A TEXT NODE. A phase title, a verdict and an event's detail are
 * free text the dispatcher and its souls wrote; none of it meets a raw-HTML sink.
 */

/** How many of the plan's events the feed shows — the newest, newest first. */
const FEED_LIMIT = 30;

/** The plan's one word, toned by `planStatusTone`. Used by `PlanCard`'s head (its badge slot) and by `HiddenPlans`' rows. */
export function PlanStatusBadge({ plan }: { plan: DispatcherPlan }) {
  const { t } = useTranslation();
  return <Badge tone={planStatusTone(plan.status)}>{t(`dispatcher.status.${plan.status}`)}</Badge>;
}

/** The epoch of the newest start of work: `launched`, `relaunched`, a resume that carried a ruling (`ruling-carried`) or ended a wait (`woke`). */
function walkingSince(plan: DispatcherPlan): number | null {
  for (let index = plan.events.length - 1; index >= 0; index -= 1) {
    const event = plan.events[index];
    if (event.kind === 'launched' || event.kind === 'relaunched' || event.kind === 'ruling-carried' || event.kind === 'woke') return epochOf(event.at);
  }
  return null;
}

/**
 * The plan's one clock: elapsed while it is live, how long ago it ended once complete, and the
 * operator's hour while it is scheduled. Queued, paused, parked and idle plans have nothing moving
 * and nothing to count, so they draw nothing — the status word already said it.
 * Used by `PlanCard`'s head, as its clock slot.
 */
export function PlanClock({ plan }: { plan: DispatcherPlan }) {
  const { t } = useTranslation();
  const live = plan.status === 'live';
  const complete = plan.status === 'complete';
  // One interval at most, and none at all for a plan whose clock does not tick.
  const since = live ? walkingSince(plan) : complete ? epochOf(plan.completed_at) : null;
  const elapsed = useElapsed(since, complete ? 60_000 : 1_000);
  const startAt = plan.status === 'scheduled' ? epochOf(plan.schedule?.start_at ?? null) : null;

  const note = startAt !== null
    ? t('runner.schedule.starts', { time: scheduleClock(startAt) })
    : !elapsed ? '' : complete ? t('runner.ended', { elapsed }) : live ? elapsed : '';
  if (note === '') return null;
  return <span className="flex-none font-mono text-xs text-muted-foreground" data-dispatcher-clock>{note}</span>;
}

/**
 * The plan's GLANCE FACE — everything between its head and its verbs, in the order a glance reads it:
 * where it is (the track of its phases and one caption under it), what a pressed node says (its
 * receipt), what is moving now (`PlanNow`), and then, closed, the whole list and the log. What it has
 * COST is not here: the head carries the plan's total as pills (`PlanCard`), so the face does not
 * state it a second time.
 *
 * THE TRACK IS EVERY PHASE AT ONCE: one node a phase on one row (`StatusFlow`, which scrolls sideways
 * when the row is too narrow for them and opens on the phase in hand), marked `✓` done,
 * `▶︎` walking, `…` settling and by its position while not started, toned the way its row is
 * (`phaseWord`), filled as far as `phaseProgress` has got. A node pressed opens that phase's row
 * under the track with its stages open — the receipt — and pressed again closes it.
 *
 * THE PLAN'S POSTURE RIDES THE CAPTION (`plan.posture`, `width.word`): DeepSeek or Claude — its own
 * model word's route, as the gate acts on it: `claude route`. Two plans on one screen can walk
 * under different postures.
 *
 * THE EVENT LOG IS THE CARD'S FEED, folded by default: the last thirty events, newest first —
 * time, kind, phase, detail. It is where a relaunch or a held take-up is read in the dispatcher's
 * own words.
 *
 * WHAT WAS DECIDED IN THE OPERATOR'S PLACE SITS ABOVE THE LOG (`PlanDecided`): the choices the
 * builder, the designer or a rule took for him since he accepted, folded. A plan with none draws
 * nothing there.
 *
 * A PLAN ONE SESSION BUILDS WHOLE DRAWS ITS GATES (`plan.gates` not null): the tag (`SingleTag`) and the four gates (`PlanGates`)
 * stand where the track, the receipt and the task list would, and the rest of the face is unchanged.
 *
 * Used by `PlanCard`, inside its card's body.
 */
export function PlanFace({ plan }: { plan: DispatcherPlan }) {
  const { t } = useTranslation();
  const { route } = useDispatcherPlans();
  // The phase whose receipt is open under the track — the node the reader pressed, or none. This
  // card's own and nobody else's: pressing the same node again clears it.
  const [selected, setSelected] = useState<string | null>(null);
  // Whether the full phase list is open. It starts CLOSED, stated here and taken from no prop (see
  // the list below), and its rows are mounted only while it is open — a closed list is not fourteen
  // rows of stages and pills drawn into a clip on every card of the wall.
  const [listOpen, setListOpen] = useState(false);
  const progress = phaseProgress(plan);
  const nodes: LaneFlowNode[] = plan.phases.map((phase) => {
    const word = phaseWord(phase);
    return {
      key: phase.key,
      mark: word.mark,
      tone: word.tone,
      label: t('dispatcher.flow.node', { position: phase.position, title: phase.title, word: t(word.copy) }),
      live: word.key === 'running',
    };
  });
  const caption = [
    progress.total > 0 ? t('dispatcher.flow.caption', { done: progress.done, total: progress.total }) : '',
    t('dispatcher.rounds', { count: plan.rounds }),
    // THIS plan's width (`report.plan_dict`'s `posture`): its own route, in the operator's words. The
    // box's phrase stands in only against a dispatcher build older than the field.
    operatorWords(plan.posture ?? route?.word ?? ''),
  ].filter(Boolean).join(' · ');
  const receipt = plan.phases.find((phase) => phase.key === selected) ?? null;
  const feed = plan.events.slice(-FEED_LIMIT).reverse();
  // A plan one session builds whole carries its four gates, and they stand where the track, the receipt and the task list would.
  // Read tolerantly, as `posture` is: a server build older than the two keys sends neither, and the plan then draws its track
  // as every other plan does.
  const gates = plan.gates ?? null;
  const single = plan.single ?? null;
  // The task of the plan held mid-walk, on its designer's ruling or on an instant its proof needs, or none: when a gate reads Waiting.
  const heldPhase = plan.phases.find((phase) => phase.ruling === 'asked' || phase.waiting != null) ?? null;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* A PLAN ONE SESSION BUILDS WHOLE DRAWS NO TRACK: its one task is the whole feature, so its four gates stand here, under
          the tag that says one session has it and how its model was picked. Every other plan draws its track and its receipt. */}
      {gates !== null ? (
        <div className="flex min-w-0 flex-col gap-2.5">
          {single !== null && <SingleTag files={single.files} pick={single.pick} />}
          <PlanGates gates={gates} plan={plan.name} />
          {/* What holds the walk, under the gate that reads Waiting: the instant and the builder's reason, or the ruling asked. */}
          {heldPhase !== null && <PlanHold phase={heldPhase} />}
        </div>
      ) : (
        <>
          <div className="flex min-w-0 flex-col gap-1.5">
            <StatusFlow
              nodes={nodes}
              doneCount={progress.done}
              selected={receipt?.key ?? null}
              current={currentPhaseKey(plan.phases)}
              onSelect={(key) => setSelected((current) => (current === key ? null : key))}
              ariaLabel={t('dispatcher.flow.name', { plan: plan.name })}
            />
            <p className="min-w-0 text-xs break-words text-muted-foreground" data-flow-caption>{caption}</p>
          </div>

          {/* The receipt, keyed by its phase so each node pressed opens its row fresh, stages open. */}
          {receipt && (
            <div className="min-w-0 rounded-lg border border-border motion-safe:animate-shape-item" data-flow-receipt={receipt.key}>
              <PlanPhaseRow key={receipt.key} phase={receipt} open />
            </div>
          )}
        </>
      )}

      {/* Under four gates the line would repeat them and the head, the one task being the feature: what a gate's word cannot
          carry, the hold, stands under the gates instead (`PlanHold`). */}
      {gates === null && <PlanNow plan={plan} />}

      {/* EVERY PHASE IS ON THE FACE ALREADY, as a node of the track, in both homes — so the full list
          is the second look, not the first, and it sits CLOSED. Closed is this face's own default
          (`listOpen`), stated here and taken from no prop: the tab and the gutter draw one face, and
          a home that could pass its own default could open or close the list for the other. A reader
          opens it on purpose; the card never does it for them. */}
      {gates === null && plan.phases.length > 0 && (
        <Collapsible open={listOpen} onOpenChange={setListOpen} className="min-w-0" data-dispatcher-phases>
          <FaceTrigger>{t('dispatcher.allPhases', { count: plan.phases.length })}</FaceTrigger>
          <CollapsibleContent className="min-w-0">
            {listOpen && plan.phases.map((phase) => <PlanPhaseRow key={phase.key} phase={phase} />)}
          </CollapsibleContent>
        </Collapsible>
      )}

      <PlanDecided plan={plan} />

      <Collapsible className="min-w-0" data-dispatcher-events>
        <FaceTrigger>{t('dispatcher.events', { count: plan.events.length })}</FaceTrigger>
        <CollapsibleContent className="min-w-0">
          <ul className="flex flex-col gap-0.5 py-1 font-mono text-xs text-muted-foreground">
            {feed.map((event) => (
              <li key={event.id} className="px-2 break-words whitespace-pre-wrap" data-dispatcher-event={event.kind}>
                {[clockOf(event.at), event.kind, event.phase ?? '', event.detail ?? ''].filter(Boolean).join('  ')}
              </li>
            ))}
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
