import { useTranslation } from 'react-i18next';

import { reviewersWordOf, workWordOf } from '@/modules/dispatcher/crewWords';
import { clockOf } from '@/modules/dispatcher/dispatcherState';
import { phaseWord } from '@/modules/dispatcher/phaseWord';
import { Badge } from '@/shared/ui';
import type { DispatcherPhase, DispatcherPlan } from '@/shared/types';

/** How many running phases get a line of their own before the rest are counted. */
const NOW_LIMIT = 3;

/**
 * What the plan is doing NOW, one line a phase: the phases reading running — walking or settling
 * (`phaseWord`) — up to three, then `+N more`. With none running on a plan that is not complete,
 * the first phase not started, as `Next`: a stopped or queued plan still answers "what moves when it
 * goes?". A complete plan draws nothing — the track above already says every node is done.
 *
 * A line is the phase's mark on the track, its position, its title on ONE line (truncated, the whole
 * title on hover and in the full list), and its assignee — who is out on it.
 *
 * A phase whose walk waits on its designer's ruling (`ruling` is `asked`) says so in place of its
 * assignee: the walk is not moving until he rules. A phase whose walk holds for a second its proof
 * needs (`waiting`) wears the instant in the reader's short clock, with the builder's own reason beside it.
 *
 * Used by `PlanFace`, under the track and its receipt.
 */
export function PlanNow({ plan }: { plan: DispatcherPlan }) {
  const { t } = useTranslation();
  if (plan.status === 'complete') return null;

  // A phase waiting on its designer's ruling or on its instant is held mid-walk, so it keeps its line whatever its status column says.
  // `!= null`, not `!==`: an API older than this client sends no `waiting` key at all.
  const running = plan.phases.filter((phase) => phase.status === 'running' || phase.ruling === 'asked' || phase.waiting != null);
  const next = running.length === 0 ? plan.phases.find((phase) => phase.status === 'not started') ?? null : null;
  if (running.length === 0 && next === null) return null;
  const more = running.length - NOW_LIMIT;

  return (
    <ul className="flex min-w-0 flex-col gap-1" data-plan-now>
      {next !== null ? (
        <NowLine phase={next} lead={t('dispatcher.now.next')} />
      ) : (
        running.slice(0, NOW_LIMIT).map((phase) => <NowLine key={phase.key} phase={phase} lead={null} />)
      )}
      {more > 0 && (
        <li className="pl-8 text-xs text-muted-foreground" data-now-more>{t('dispatcher.now.more', { count: more })}</li>
      )}
    </ul>
  );
}

/**
 * One line of `PlanNow`. `lead` is the `Next` word, drawn before the mark on the one line that is not
 * running; a running line's state is its mark, spoken to a screen reader as the phase's own word. The
 * mark is the track node's own circle, tone and glyph, so the eye can match a line to its node.
 */
function NowLine({ phase, lead }: { phase: DispatcherPhase; lead: string | null }) {
  const { t } = useTranslation();
  const word = phaseWord(phase);
  // Who is out on it, with the crew the pipeline gave it: the type's key (and case), and its reviewers when more than one sits.
  // A phase with a crew to say draws it on a line of its own that wraps, because a touch screen cannot hover a cut word.
  const work = workWordOf(phase);
  const reviewers = reviewersWordOf(phase);
  const hasCrewLine = work !== null || reviewers !== null;
  const crew = [phase.assignee, work, reviewers === null ? null : t('dispatcher.reviewedBy', { names: reviewers })].filter((part): part is string => part !== null).join(' · ');
  return (
    <li
      className="flex min-w-0 flex-col gap-0.5 text-xs"
      data-now-phase={phase.key}
      data-now-next={lead !== null ? 'true' : undefined}
    >
      <div className="flex min-w-0 items-center gap-2">
      {lead !== null && <span className="flex-none font-medium text-muted-foreground">{lead}</span>}
      <Badge
        as="span"
        tone={word.tone}
        aria-hidden="true"
        className="size-6 flex-none justify-center rounded-full p-0 text-[11px] font-bold leading-none"
      >
        {word.mark}
      </Badge>
      {lead === null && <span className="sr-only">{t(word.copy)}</span>}
      {/* A phase not started wears its position AS its mark, so the eye does not read the number
          twice; the mark is hidden from a screen reader, so the number is spoken here instead. */}
      {word.key !== 'notStarted' ? (
        <span className="flex-none font-mono tabular-nums text-muted-foreground">{phase.position}</span>
      ) : (
        <span className="sr-only">{phase.position}</span>
      )}
      <span className="min-w-[30%] flex-1 truncate text-sm text-foreground" title={phase.title}>{phase.title}</span>
      {/* The title is what is moving and the soul is secondary, so on a narrow card the soul's name
          gives way first: capped at a quarter of the line, and the one of the two that shrinks. */}
      {phase.ruling === 'asked' ? (
        <Badge as="span" tone="warn" className="min-w-0 shrink truncate" data-now-ruling>
          {t('dispatcher.now.ruling')}
        </Badge>
      ) : phase.waiting != null ? (
        <>
          {/* The title is the task's name and keeps its floor; on a phone the badge gives way first
              and the reason, which a phone cannot hover, is left to the full task list. */}
          <Badge as="span" tone="neutral" className="min-w-0 shrink truncate" title={t('dispatcher.now.waiting', { time: clockOf(phase.waiting.until) })} data-now-waiting>
            {t('dispatcher.now.waiting', { time: clockOf(phase.waiting.until) })}
          </Badge>
          <span className="hidden min-w-0 max-w-[40%] shrink truncate text-muted-foreground sm:inline" title={phase.waiting.why}>
            {phase.waiting.why}
          </span>
        </>
      ) : (
        !hasCrewLine && (
          <span className="min-w-0 max-w-[25%] shrink truncate font-mono text-muted-foreground" title={phase.assignee}>
            {phase.assignee}
          </span>
        )
      )}
      </div>
      {hasCrewLine && (
        <span className="min-w-0 break-words pl-8 font-mono text-muted-foreground" data-now-crew>
          {crew}
        </span>
      )}
    </li>
  );
}
