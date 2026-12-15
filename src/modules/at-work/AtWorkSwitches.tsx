import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { SCREEN_FRAME } from '@/shared/constants';
import { useAutopilot } from '@/shared/hooks/useAutopilot';
import type { AutopilotRoutine, AutopilotRoutineKey } from '@/shared/types';
import { Button, Switch } from '@/shared/ui';
import { cn } from '@/shared/utils';

/** How many routines the house answers (`AUTOPILOT_ROUTINE_KEYS`, server/modules/autopilot): the rows the room holds until they are read. */
const ROUTINE_ROWS = 7;
/** The group's frame, the same whether its switches are read or not. */
const FRAME = cn(SCREEN_FRAME, 'flex-none border-b border-border py-2');
/** The routines' columns: one on a phone, two from `sm`, four from `xl`. */
const ROUTINES = 'mt-1 grid grid-cols-1 gap-x-6 sm:grid-cols-2 xl:grid-cols-4';
/** One routine's row. */
const ROW = 'flex min-w-0 items-center gap-3 py-1';
/** The group's small mono type: a caption's, and that of the few words that stand beside a name. */
const MONO = 'font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground';
/** The small mono line by a name: one line always (cut, never wrapped), so a row is as tall whatever it says. */
const CAPTION = cn('min-w-0 truncate', MONO);
/** A few mono words beside a name, on the name's own line: never cut, and never a line of their own. */
const BESIDE = cn(MONO, 'flex-none whitespace-nowrap leading-none');
/** The press of a switch that stands for nothing: the unseen ones that hold the room. */
const NO_PRESS = () => undefined;
/**
 * A row whose own switch was not read. The design system fades a disabled switch; in such a row the switch keeps full strength, so
 * no row of the group is told by a fade: the row's mono line says it was not read.
 */
const UNREAD = '[&_.vv-switch:disabled]:!opacity-100';

/** When a routine next starts by itself, in the reader's own clock: its weekday and time. */
function nextWords(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
}

/**
 * THE AUTOPILOT'S SWITCHES, over the floor: the master, and under it the seven routines that start themselves, each with its own
 * switch, how many of its agents are out and when it next runs. The master off leaves every routine's own switch showing its kept
 * value and still taking a press (`data-overridden`), and each row says in its mono line, at full strength, that the master holds it;
 * the master's line says how many agents are still finishing: off stops nothing already out. A routine whose own switch was not
 * read says so in the same place, master on or off: held and not read are told apart by their words, and no row by a fade.
 *
 * Every switch shows what the server answered (`useAutopilot`): a press waits for the house's answer and never moves ahead of it.
 *
 * States, all in the same room, so the floor under the group does not move when the read answers:
 * - reading (the first read, or Try again's, still out): the room held (`SwitchesRoom`) with one quiet line where the master will stand;
 * - failed with nothing read yet: the room held, an alert saying the switches could not be read, and Try again;
 * - read: the switches;
 * - read, and a later read failed: the switches stay as last read (a momentary fault takes none away) and beside the master's name stands
 *   "Last read failed" (on the name's own line on a phone, before the master's line from `sm`), so nothing moves and nothing is cut;
 *   the next read that answers, or a press's own answer, clears it.
 *
 * Used by this module's `AtWorkPanel`, which hands it the roster's size so a running count follows the floor.
 */
export function AtWorkSwitches({ refreshKey }: { refreshKey: number }) {
  const { t } = useTranslation();
  const { picture, status, pending, error, setMaster, setRoutine, reread } = useAutopilot(refreshKey);
  const masterWords = t('atWork.autopilot.master', { defaultValue: 'Autopilot' });
  // Until a first picture arrives its room is held, with the reading line or the failure and Try again. Once one is held the switches
  // stay: a later read that fails takes none away, and the master's row says the last read failed.
  if (picture === null) return <SwitchesRoom failed={status === 'failed'} name={masterWords} onRetry={reread} />;
  const { master, stillRunning } = picture;
  const stale = status === 'failed';
  const line = master
    ? t('atWork.autopilot.on', { defaultValue: 'Runs by itself' })
    : t('atWork.autopilot.off', { defaultValue: 'Autopilot is off — {{count}} still finishing', count: stillRunning });
  return (
    <section className={FRAME} data-autopilot-switches={master ? 'on' : 'off'} aria-label={masterWords}>
      <MasterLay
        control={<Switch checked={master} onChange={(next) => void setMaster(next)} label={masterWords} disabled={pending !== null} />}
        name={masterWords}
        aside={stale ? <span className={BESIDE} data-autopilot-stale="">{t('atWork.autopilot.stale', { defaultValue: 'Last read failed' })}</span> : null}
        line={<span className={CAPTION} data-autopilot-line="">{line}</span>}
      />
      {error !== null && <p role="alert" className="mt-1 min-w-0 text-xs break-words text-foreground" data-autopilot-error="">{error}</p>}
      <ul className={ROUTINES} data-autopilot-routines="" aria-label={t('atWork.autopilot.routines', { defaultValue: 'What runs by itself' })}>
        {picture.routines.map((routine) => (
          <RoutineRow key={routine.key} routine={routine} held={!master} waiting={pending !== null} onChange={setRoutine} />
        ))}
      </ul>
    </section>
  );
}

/**
 * THE GROUP'S ROOM, held until its switches are read: the group's own rows drawn unseen (the master's, then one for each routine, on
 * the lays the read group is drawn on), and in front of them, where the master will stand, what is known. The room is therefore the
 * group's own height at every width, whatever the line in front of it says.
 * - reading: one quiet line.
 * - failed: an alert that the switches could not be read, with Try again (the hook's own read, asked for by the press, never a clock).
 */
function SwitchesRoom({ failed, name, onRetry }: { failed: boolean; name: string; onRetry: () => void }) {
  const { t } = useTranslation();
  const unseen = <Switch checked={false} onChange={NO_PRESS} label={name} disabled />;
  return (
    <section className={FRAME} data-autopilot-room={failed ? 'failed' : 'reading'} aria-label={name} aria-busy={!failed}>
      <div className="grid grid-cols-1">
        <div className="invisible col-start-1 row-start-1" aria-hidden="true">
          <MasterLay control={unseen} name={name} line={<span className={CAPTION}>{name}</span>} />
          <ul className={ROUTINES}>
            {Array.from({ length: ROUTINE_ROWS }, (_, index) => (
              <li key={index} className={ROW}>
                <RowLay control={unseen} name={name} caption={name} />
              </li>
            ))}
          </ul>
        </div>
        <div className="col-start-1 row-start-1 flex min-h-8 min-w-0 flex-wrap items-center gap-x-3 gap-y-2 self-start">
          {failed ? (
            <>
              <p role="alert" className="min-w-0 text-sm text-foreground" data-autopilot-unread="">
                {t('atWork.autopilot.unread', { defaultValue: 'The autopilot switches could not be read.' })}
              </p>
              <Button type="button" variant="secondary" size="sm" className="h-8 flex-none finger:h-11" onClick={onRetry}>
                {t('atWork.autopilot.retry', { defaultValue: 'Try again' })}
              </Button>
            </>
          ) : (
            <p role="status" className={CAPTION}>{t('atWork.autopilot.reading', { defaultValue: 'Reading the switches…' })}</p>
          )}
        </div>
      </div>
    </section>
  );
}

/**
 * THE MASTER'S ROW AS IT IS LAID OUT: the switch, then its name with its line under it on a phone and beside it from `sm`. The line
 * never wraps, so the row is as tall with the autopilot off as on. `aside` is a few words beside the name, on the name's own line on a
 * phone and before the line from `sm`: the row is as tall with them as without. Drawn by the read group and, unseen, by the room held
 * for it.
 */
function MasterLay({ control, name, aside, line }: { control: ReactNode; name: string; aside?: ReactNode; line: ReactNode }) {
  const title = <span className="truncate text-sm font-medium text-foreground">{name}</span>;
  return (
    <div className="flex min-w-0 items-center gap-3">
      {control}
      <span className="flex min-w-0 flex-col sm:flex-row sm:items-center sm:gap-3">
        {aside ? <span className="flex min-w-0 items-baseline gap-2 sm:items-center sm:gap-3">{title}{aside}</span> : title}
        {line}
      </span>
    </div>
  );
}

/**
 * ONE ROUTINE'S ROW AS IT IS LAID OUT: a switch, then a name over a mono line, each one line. Drawn by every routine and, unseen, by
 * the rows that hold the room, which is what makes the room the group's own height. `aside` is a count that stands beside the name,
 * on the name's own line, for a row whose mono line is taken by a sentence: the row is as tall with it as without.
 */
function RowLay({ control, name, aside, caption }: { control: ReactNode; name: string; aside?: string | null; caption: string }) {
  const title = <span className="truncate text-sm text-foreground">{name}</span>;
  return (
    <>
      {control}
      <span className="flex min-w-0 flex-col">
        {aside ? (
          <span className="flex min-w-0 items-baseline gap-2">
            {title}
            <span className={BESIDE}>{aside}</span>
          </span>
        ) : title}
        <span className={CAPTION}>{caption}</span>
      </span>
    </>
  );
}

/**
 * One routine: its switch (its own kept value), its name, and how many of its agents are out and when it next runs.
 * Two states take the mono line with a sentence instead, and then the count stands beside the name when agents are out:
 * - not read (`on` null): "Switch not read", its switch disabled; said first, since nothing else is known of the row;
 * - held (the master off): "Held by the master switch"; the switch still takes a press, and no next run is promised.
 */
function RoutineRow({ routine, held, waiting, onChange }: { routine: AutopilotRoutine; held: boolean; waiting: boolean; onChange: (key: AutopilotRoutineKey, on: boolean) => Promise<void> }) {
  const { t } = useTranslation();
  const name = t(`atWork.autopilot.names.${routine.key}`, { defaultValue: routine.name });
  const running = routine.running === null ? null : t('atWork.autopilot.running', { defaultValue: '{{count}} running', count: routine.running });
  const next = routine.next === null ? t('atWork.autopilot.noNext', { defaultValue: 'no schedule' }) : t('atWork.autopilot.next', { defaultValue: 'next {{when}}', when: nextWords(routine.next) });
  const unknown = routine.on === null;
  const heldWords = held ? t('atWork.autopilot.held', { defaultValue: 'Held by the master switch' }) : null;
  const said = unknown ? t('atWork.autopilot.unknown', { defaultValue: 'Switch not read' }) : heldWords;
  return (
    <li
      className={cn(ROW, unknown && UNREAD)}
      data-autopilot-routine={routine.key}
      data-on={unknown ? 'unknown' : String(routine.on)}
      data-overridden={held ? 'true' : undefined}
    >
      <RowLay
        control={<Switch checked={routine.on === true} onChange={(on) => void onChange(routine.key, on)} label={name} disabled={waiting || unknown} />}
        name={name}
        aside={said !== null && (routine.running ?? 0) > 0 ? running : null}
        caption={said ?? [running, next].filter(Boolean).join(' · ')}
      />
    </li>
  );
}
