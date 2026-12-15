import { useTranslation } from 'react-i18next';

import { SCREEN_FRAME } from '@/shared/constants';
import { useAutopilot } from '@/shared/hooks/useAutopilot';
import type { AutopilotRoutine, AutopilotRoutineKey } from '@/shared/types';
import { Switch } from '@/shared/ui';
import { cn } from '@/shared/utils';

/** When a routine next starts by itself, in the reader's own clock: its weekday and time. */
function nextWords(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
}

/**
 * THE AUTOPILOT'S SWITCHES, over the floor: the master, and under it the seven routines that start themselves, each with its own
 * switch, how many of its agents are out and when it next runs. The master off leaves every routine's own switch showing its kept
 * value, drawn as held (`data-overridden`), and says how many agents are still finishing: off stops nothing already out.
 *
 * Every switch shows what the server answered (`useAutopilot`): a press waits for the house's answer and never moves ahead of it.
 *
 * Used by this module's `AtWorkPanel`, which hands it the roster's size so a running count follows the floor.
 */
export function AtWorkSwitches({ refreshKey }: { refreshKey: number }) {
  const { t } = useTranslation();
  const { picture, pending, error, setMaster, setRoutine } = useAutopilot(refreshKey);
  if (picture === null) return null;
  const { master, stillRunning } = picture;
  const masterWords = t('atWork.autopilot.master', { defaultValue: 'Autopilot' });
  const line = master
    ? t('atWork.autopilot.on', { defaultValue: 'Runs by itself' })
    : t('atWork.autopilot.off', { defaultValue: 'Autopilot is off — {{count}} still finishing', count: stillRunning });
  return (
    <section className={cn(SCREEN_FRAME, 'flex-none border-b border-border py-2')} data-autopilot-switches={master ? 'on' : 'off'} aria-label={masterWords}>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <Switch checked={master} onChange={(next) => void setMaster(next)} label={masterWords} disabled={pending !== null} />
        <span className="text-sm font-medium text-foreground">{masterWords}</span>
        <span className="min-w-0 font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground" data-autopilot-line="">{line}</span>
        {error !== null && <span role="alert" className="min-w-0 basis-full break-words text-xs text-foreground" data-autopilot-error="">{error}</span>}
      </div>
      <ul className="mt-1 grid grid-cols-1 gap-x-6 sm:grid-cols-2 xl:grid-cols-4" data-autopilot-routines="" aria-label={t('atWork.autopilot.routines', { defaultValue: 'What runs by itself' })}>
        {picture.routines.map((routine) => (
          <RoutineRow key={routine.key} routine={routine} held={!master} waiting={pending !== null} onChange={setRoutine} />
        ))}
      </ul>
    </section>
  );
}

/** One routine: its switch (its own kept value), its name, and how many of its agents are out and when it next runs. */
function RoutineRow({ routine, held, waiting, onChange }: { routine: AutopilotRoutine; held: boolean; waiting: boolean; onChange: (key: AutopilotRoutineKey, on: boolean) => Promise<void> }) {
  const { t } = useTranslation();
  const name = t(`atWork.autopilot.names.${routine.key}`, { defaultValue: routine.name });
  const running = routine.running === null ? null : t('atWork.autopilot.running', { defaultValue: '{{count}} running', count: routine.running });
  const next = routine.next === null ? t('atWork.autopilot.noNext', { defaultValue: 'no schedule' }) : t('atWork.autopilot.next', { defaultValue: 'next {{when}}', when: nextWords(routine.next) });
  const heldWords = t('atWork.autopilot.held', { defaultValue: 'Held by the master switch' });
  return (
    <li
      className={cn('flex min-w-0 items-center gap-3 py-1', held && 'opacity-50')}
      data-autopilot-routine={routine.key}
      data-on={routine.on === null ? 'unknown' : String(routine.on)}
      data-overridden={held ? 'true' : undefined}
      title={held ? heldWords : undefined}
    >
      <Switch checked={routine.on === true} onChange={(on) => void onChange(routine.key, on)} label={name} disabled={waiting || routine.on === null} />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm text-foreground">{name}</span>
        <span className="truncate font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground">
          {[running, next].filter(Boolean).join(' · ')}
        </span>
      </span>
    </li>
  );
}
