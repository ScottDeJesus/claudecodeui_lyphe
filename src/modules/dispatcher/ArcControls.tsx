import { useTranslation } from 'react-i18next';

import { AcceptWhenCut } from '@/modules/dispatcher/AcceptWhenCut';
import { ActionBar } from '@/modules/dispatcher/ActionBar';
import { useDispatcherPlans } from '@/modules/dispatcher/hooks/useDispatcherPlans';
import { useDispatcherVerbs } from '@/modules/dispatcher/hooks/useDispatcherVerbs';
import { ArcOneSessionPress } from '@/modules/dispatcher/ArcOneSessionPress';
import { ModelPick } from '@/modules/dispatcher/ModelPick';
import { OverrideFold } from '@/modules/dispatcher/OverrideFold';
import { Button } from '@/shared/ui';
import type { DispatcherArc } from '@/shared/types';
import { effectiveModelWord } from '@/shared/utils';

/**
 * Everything a dispatch arc PRESSES, as the deck's ONE `ActionBar` — the plan card's own shape, so the two read
 * alike: the verbs that move the plans under the arc (Pause, Resume), then the FOLD of the epic's own
 * overrides (`OverrideFold`): its model (`ModelPick`).
 *
 * THERE IS NO START HERE. An approval puts a plan in the queue, so a plan waits for a Start only when the operator
 * held it back with a Stop before its first walk, and the board has one Start for all of them, in the master
 * controller at the top of In flight (`MasterController`); a feature's own Start, on its card, is the override. So
 * the deck draws RESUME alone, and only while the epic has a plan that needs it: one STOPPED MID-WALK (`arc.midwalk`)
 * or STALLED (`arc.stalled`) — never for an epic whose waiting plans are all held for their first Start, which would
 * be a second Start under another word, and never for a HIDDEN plan, which only Show lifts.
 * There is no `Schedule start` either: an hour armed from a terminal is still named on the deck's head
 * (`DispatchArcDeck`), and the card of a plan stopped mid-walk keeps its `Resume at …`.
 *
 * IT IS THE DECK'S `bodyTop`, AND THE FOLD TAKES IT WITH THE STRIP: the verbs are the same layer a plan
 * card's own bar folds away, so the deck cannot disagree with a card about what "collapsed" hides.
 *
 * THE VERBS ARE THE PLAN CARD'S OWN, APPLIED TO THE WHOLE ARC, and each is drawn exactly where the
 * dispatcher's own arc door would take it — `arc.walking` for Pause, `arc.midwalk` or `arc.stalled` for Resume, and
 * never a control drawn greyed out where the verb would refuse. A STALLED plan is released, so Pause stays beside
 * Resume; Resume is the press that wakes the dispatcher, or starts one, and takes the stopped plan up. The sets
 * are the dispatcher's own (`report_arcs.walking` / `.midwalk` / `.stalled`), read off the same plan rows the
 * strip's cards are drawn from, so a press here and the same verb at a terminal can never reach different plans.
 *
 * THE FOLD IS THE EPIC'S OVERRIDES OF THE TOP. Its dropdown's first option follows the top and names it; any other
 * option is the epic's own word, and the fold's folded line names it when the epic holds one. The model dropdown
 * draws `arc.model` — the ARC's own word, never a plan's effective one — and pressing it hands the word to every plan
 * of the arc (`dispatcher model <arc> <word>`, `store.set_arc_model`); `default` clears the epic's and theirs.
 *
 * `Build in one session` (`ArcOneSessionPress`) closes the verbs while `arc.single_build.movable` is above zero: it moves every feature the plan
 * card's press would accept, and the readout under the controls (`ArcSingleBuild`) says how they then build, in the epic's order.
 *
 * `Accept when cut` (`AcceptWhenCut`, `arc.armable` / `arc.armed`) heads the row while any designed member can
 * still be Accepted ahead of its cut, or stands armed with its Cancel.
 *
 * THE EPIC'S PLANNING PRESS IS NOT HERE: Pause planning and Resume planning live on the epic's line of the Planning card (`PlanningCard`),
 * the one place they are pressed; the deck's head still says `Planning paused` (`DispatchArcDeck`). Pause and Resume below are the walk's.
 *
 * Handles: `data-dispatch-arc-stop`, `data-dispatch-arc-resume`, `data-dispatch-arc-one-session`, the fold's (`OverrideFold`) and the model
 * dropdown's (`data-dispatch-arc-model`). A probe
 * scopes them under the deck's own `[data-dispatch-arc][data-arc-name]` root, so it reads and presses ONE arc
 * — the operator's own arcs walk beside a probe's and must never be pressed.
 *
 * Used by `DispatchArcDeck`, as the first row of its body.
 */
export function DispatchArcControls({ arc }: { arc: DispatcherArc }) {
  const { t } = useTranslation();
  const { stop, resume, single, setModel, armAccept, disarmAccept, busy } = useDispatcherVerbs(arc.name, 'arc', t('runner.resume'));
  const { route } = useDispatcherPlans();
  const held = busy !== null;
  const resumable = arc.midwalk || arc.stalled;
  // How many features the epic's one-session press would move now, and how many may then build at once (`report_single`).
  const movable = arc.single_build?.movable ?? 0;
  // What an epic with no word of its own follows: the house switch, as the frame read it.
  const follows = effectiveModelWord(null, route ? route.provider === 'deepseek' : null);
  const overrides = [
    ...(arc.model === null ? [] : [t(`runner.model.${arc.model}`)]),
  ];

  return (
    <ActionBar
      // Only where a verb would be taken: an arc with nothing live and nothing stopped draws no verb,
      // so a deck never offers a press the dispatcher would refuse.
      verbs={arc.walking || resumable || arc.armable > 0 || arc.armed > 0 || movable > 0 ? (
        <>
          {/* `Accept when cut` over the deck: every DESIGNED member is Accepted ahead of its cut, each on its
              own current design (`arc.armable`); once none is left to press, the armed word and Cancel
              (`arc.armed`). A member not yet designed is not reached — the operator has not read its design. */}
          <AcceptWhenCut scope="dispatch-arc" busy={held} pressable={arc.armable > 0} armed={arc.armed > 0}
            onArm={() => void armAccept()} onCancel={() => void disarmAccept()} />
          {arc.walking && (
            <Button variant="secondary" size="sm" className="h-8 finger:h-11" disabled={held} onClick={() => void stop()}
              data-dispatch-arc-stop>{t('dispatcher.arcPause')}</Button>
          )}
          {/* THE ARC'S RESUME, for the plans that have walked and stopped, and for a stalled one: the
              plans' own Resume repeated over the arc, with the daemon's waits keeping their order. */}
          {resumable && (
            <Button size="sm" className="h-8 finger:h-11" disabled={held} onClick={() => void resume()}
              data-dispatch-arc-resume>{t('runner.resume')}</Button>
          )}
          {/* THE EPIC'S BUILD IN ONE SESSION: every feature the plan card's press would move, drawn while any would be. */}
          {movable > 0 && arc.single_build !== null && (
            <ArcOneSessionPress movable={movable} width={arc.single_build.width} busy={held} onPress={() => void single()} />
          )}
        </>
      ) : null}
      fold={(
        <OverrideFold scope="dispatch-arc" overrides={overrides}>
          <ModelPick scope="dispatch-arc" own={arc.model} follows={follows} source="top" busy={held}
            onChoose={(choice) => void setModel(choice)} />
        </OverrideFold>
      )}
    />
  );
}
