import { useTranslation } from 'react-i18next';

import { clockOf } from '@/modules/dispatcher/dispatcherState';
import type { DispatcherPhase } from '@/shared/types';
import { Badge } from '@/shared/ui';

/**
 * WHAT HOLDS A PLAN ONE SESSION BUILDS, under its gates: the ruling its walk waits on, or the instant its proof needs with the
 * builder's own reason, whole and wrapped. It says only what the Waiting gate's one word cannot. The task's number, its title and
 * its crew are not repeated: on this card the one task is the feature, and the card's head has said all three.
 *
 * The two badges are `PlanNow`'s own words and tones (`dispatcher.now.ruling`, `dispatcher.now.waiting`), so a hold reads the same
 * on every plan card. `data-plan-hold` is the browser harness's handle and says which hold it is (`ruling` or `waiting`).
 *
 * Used by `PlanFace`, under `PlanGates`, while the plan's task is held.
 */
export function PlanHold({ phase }: { phase: DispatcherPhase }) {
  const { t } = useTranslation();
  if (phase.ruling === 'asked') {
    return (
      <p className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-xs" data-plan-hold="ruling">
        <Badge as="span" tone="warn" className="flex-none">{t('dispatcher.now.ruling')}</Badge>
      </p>
    );
  }
  if (phase.waiting == null) return null;
  return (
    <p className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-xs" data-plan-hold="waiting">
      <Badge as="span" tone="neutral" className="flex-none">{t('dispatcher.now.waiting', { time: clockOf(phase.waiting.until) })}</Badge>
      {phase.waiting.why ? <span className="min-w-0 break-words text-muted-foreground">{phase.waiting.why}</span> : null}
    </p>
  );
}
