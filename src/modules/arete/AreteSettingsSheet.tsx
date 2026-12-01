import { ChevronDown, ChevronUp } from 'lucide-react';
import { useId, useState } from 'react';

import { AgentLaunchChoice } from '@/modules/agent-launch';
import { GlobList } from '@/modules/arete/AreteGlobs';
import { useAreteWords } from '@/modules/arete/areteLine';
import { LINE_GROUND } from '@/modules/arete/areteModel';
import type { AreteBusy, AreteLaunch, AreteLaunchKind, AreteRefusal, AreteWhere } from '@/modules/arete/areteModel';
import { RndScheduleSection } from '@/modules/rnd';
import type { AreteBoard, AreteLineName, AreteSettings } from '@/shared/arete-types';
import type { RndScheduleChange } from '@/shared/rnd-types';
import { Banner, Button, Field, Input, Rule, Sheet, Spinner, Switch } from '@/shared/ui';
import { cn } from '@/shared/utils';

/** The three typed fields of a run, with the bounds charters/arete.toml takes. */
const RUN_FIELDS = [
  { where: 'minutes', min: 15, max: 600 },
  { where: 'tickets', min: 1, max: 50 },
  { where: 'judges', min: 1, max: 4 },
] as const;
/** A refusal of one of these is said at the sheet's top; a typed field's is said under that field. */
const SAID_AT_TOP: readonly AreteWhere[] = ['schedule', 'launch', 'autonomy', 'projects'];
/** Each line's two launch rows, by their names under arete. in the launch table: who goes out, then who judges. */
const LAUNCH_KINDS: Record<AreteLineName, readonly AreteLaunchKind[]> = { arete: ['scout', 'judge'], housekeeping: ['housekeeping', 'housekeeping-judge'] };

export type AreteSettingsSheetProps = {
  open: boolean;
  onClose: () => void;
  settings: AreteSettings;
  /** Her board, or null before her first ticket made it. */
  board: AreteBoard | null;
  /** Her two launch rows, or null until the launch table has been read. */
  launch: AreteLaunch | null;
  /** The sentence a failed read of the launch table answered with, or null. */
  launchFailure: string | null;
  /** The press that is out, or null. */
  busy: AreteBusy | null;
  /** The dispatcher's sentence for the last change it refused, with where that change was made, or null. */
  refusal: AreteRefusal | null;
  onDismissRefusal: () => void;
  /** Any of the schedule's three words: how often she goes out by herself. */
  onSchedule: (change: RndScheduleChange) => void;
  onMinutes: (next: number) => void;
  onTickets: (next: number) => void;
  onJudges: (next: number) => void;
  /** A word pins the slot; null clears the pin. */
  onLaunch: (kind: AreteLaunchKind, slot: 'model' | 'effort', next: string | null) => void;
  /** Her board's Autonomy. */
  onAutonomy: (next: boolean) => void;
  /** The projects she scouts, whole and in her order: every switch and every move hands the full list. */
  onProjects: (names: string[]) => void;
  /** The files a sweep takes, whole: every add and every removal hands the full list. Drawn on a line whose run is the file sweep. */
  onInclude: (globs: string[]) => void;
  /** The files a sweep leaves, whole. */
  onExclude: (globs: string[]) => void;
};

type RunFieldProps = { id: string; label: string; value: number; min: number; max: number; busy: boolean; refusal: string | null; onCommit: (next: number) => void };

/**
 * One typed number of a run. It saves when the field is left or Enter is pressed, so a half-typed value never moves her config;
 * a value outside its bounds says the bounds and saves nothing; a refused save puts the stored value back and says the
 * dispatcher's sentence under this field.
 */
function RunField({ id, label, value, min, max, busy, refusal, onCommit }: RunFieldProps) {
  const { t } = useAreteWords();
  const [draft, setDraft] = useState(String(value));
  // A save that ended refused leaves the stored value as it was: the draft goes back to it, set while rendering.
  const [wasBusy, setWasBusy] = useState(busy);
  if (wasBusy !== busy) {
    setWasBusy(busy);
    if (!busy) setDraft(String(value));
  }
  const typed = Number(draft);
  const isValid = draft.trim() !== '' && Number.isInteger(typed) && typed >= min && typed <= max;
  return (
    <Field label={label} htmlFor={id} helper={t('arete.settings.fromTo', { min, max })} error={isValid ? (refusal ?? undefined) : t('arete.settings.range', { min, max })}>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={draft}
        disabled={busy}
        invalid={!isValid || refusal !== null}
        aria-describedby={id + '-helper'}
        className="finger:h-11"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          if (isValid && typed !== value) onCommit(typed);
        }}
        onKeyDown={(event) => {
          // An Enter that ends an IME composition is the composition's, not a save.
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur();
        }}
      />
    </Field>
  );
}

/** Her order with one project moved a place up or down. */
function moved(names: string[], from: number, step: -1 | 1): string[] {
  const next = [...names];
  const [name] = next.splice(from, 1);
  if (name !== undefined) next.splice(from + step, 0, name);
  return next;
}

/**
 * ARETE'S SETTINGS, a sheet called up from her station's gear, in the order he changes them: how often she goes out, how long
 * and how much a run is, what she and her judge launch at, whether her board works on its own, and which projects she scouts.
 * Every change is saved as it is made; nothing here waits for a Save.
 *
 * HOW OFTEN is the R&D scout's own schedule section, as it stands. A RUN is three typed numbers, each saved on blur or Enter and
 * each saying a refusal under itself. SCOUT AND JUDGE each hold the two slots of their launch row, drawn by the launch table's
 * own control: the table is their one home (INV-5703) and the sheet holds no copy. WORK ON ITS OWN is her board's Autonomy,
 * said as what it means for a ticket Athena ends To do. PROJECTS lists every project: a switch says she scouts it, and the
 * arrows move it among the ones she scouts, which stand first in her order.
 *
 * FILES, on a line whose run is the file sweep, are two lists of patterns: the files it takes and the files it leaves. A
 * pattern is added by typing it, and each stands on a row with its own way out; a refusal of either is said under that list.
 *
 * A REFUSAL that is not a typed field's stays at the sheet's top while the body scrolls, and closes once read.
 *
 * Rendered by AreteStation.
 */
export function AreteSettingsSheet({ open, onClose, settings, board, launch, launchFailure, busy, refusal, onDismissRefusal, onSchedule, onMinutes, onTickets, onJudges, onLaunch, onAutonomy, onProjects, onInclude, onExclude }: AreteSettingsSheetProps) {
  const { t, line } = useAreteWords();
  const runId = useId();
  const launchId = useId();
  const autonomyId = useId();
  const projectsId = useId();
  const mapId = useId();
  // A change made in the sheet is out: every control of it waits.
  const waiting = busy !== null && busy.where !== 'head' && busy.where !== 'ticket';
  const saidAtTop = refusal !== null && SAID_AT_TOP.includes(refusal.where) ? refusal.sentence : null;
  const commits = { minutes: onMinutes, tickets: onTickets, judges: onJudges };
  const scouted = settings.projects.filter((project) => project.scouts).map((project) => project.name);
  // The line's two launch rows, each with the slots the table read for it.
  const launches = launch === null ? [] : LAUNCH_KINDS[line].flatMap((kind) => {
    const row = launch[kind];
    return row === undefined ? [] : [{ kind, row }];
  });

  return (
    <Sheet open={open} onClose={onClose} title={t('arete.settings.title')} titleAccent={t('arete.settings.accent')}>
      <div className="flex flex-col gap-8" data-arete-settings-sheet="">
        {saidAtTop !== null && (
          <div className="sticky -top-[18px] z-10 -mt-[18px] bg-popover pt-[18px]">
            <Banner tone="warn" onClose={onDismissRefusal}>{saidAtTop}</Banner>
          </div>
        )}

        <RndScheduleSection schedule={settings.schedule} busy={waiting} onSchedule={onSchedule} about={t('arete.settings.frequencyAbout')} />

        <section aria-labelledby={runId} className="flex flex-col gap-3" data-arete-run-fields="">
          <Rule id={runId}>{t('arete.settings.run')}</Rule>
          <p className="text-xs leading-relaxed text-muted-foreground">{t('arete.settings.runAbout')}</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {RUN_FIELDS.map((field) => (
              <RunField
                key={field.where + settings[field.where]}
                id={runId + field.where}
                label={t('arete.settings.' + field.where)}
                value={settings[field.where]}
                min={field.min}
                max={field.max}
                busy={waiting}
                refusal={refusal !== null && refusal.where === field.where ? refusal.sentence : null}
                onCommit={commits[field.where]}
              />
            ))}
          </div>
        </section>

        {launches.length === 0 ? (
          <section aria-labelledby={launchId} className="flex flex-col gap-3">
            <Rule id={launchId}>{t('arete.settings.launch')}</Rule>
            {launch === null && launchFailure === null ? <Spinner size={20} label={t('arete.settings.launchLoading')} /> : <Banner tone="warn">{launchFailure ?? t('arete.launchMissing')}</Banner>}
          </section>
        ) : launches.map(({ kind, row }) => (
          <section key={kind} aria-labelledby={launchId + kind} className="flex flex-col gap-3" data-arete-launch={kind}>
            <Rule id={launchId + kind}>{t('arete.settings.' + kind)}</Rule>
            <p className="text-xs leading-relaxed text-muted-foreground">{t('arete.settings.' + kind + 'About')}</p>
            <div className="grid grid-cols-1 gap-2">
              <AgentLaunchChoice
                label={t('agentLaunch.row.model')}
                ariaLabel={t('arete.settings.modelLabel', { who: t('arete.settings.' + kind) })}
                choices={row.model.choices}
                current={row.model.current}
                pinned={row.model.pinned}
                defaultWord={row.model.defaultWord}
                onChange={(next) => onLaunch(kind, 'model', next)}
              />
              <AgentLaunchChoice
                label={t('agentLaunch.row.effort')}
                ariaLabel={t('arete.settings.effortLabel', { who: t('arete.settings.' + kind) })}
                choices={row.effort.choices}
                current={row.effort.current}
                pinned={row.effort.pinned}
                defaultWord={row.effort.defaultWord}
                onChange={(next) => onLaunch(kind, 'effort', next)}
              />
            </div>
          </section>
        ))}

        <section aria-labelledby={autonomyId} className="flex flex-col gap-3" data-arete-autonomy={board === null ? 'none' : board.autonomy ? 'on' : 'off'}>
          <Rule id={autonomyId}>{t('arete.settings.autonomy')}</Rule>
          {board === null ? (
            <p className="text-sm leading-relaxed text-muted-foreground">{t('arete.settings.noBoard')}</p>
          ) : (
            <div className="flex items-center justify-between gap-4">
              <p className="text-sm leading-relaxed text-muted-foreground">{board.autonomy ? t('arete.settings.autonomyOn') : t('arete.settings.autonomyOff')}</p>
              <Switch checked={board.autonomy} onChange={onAutonomy} label={t('arete.settings.autonomy')} disabled={waiting} />
            </div>
          )}
        </section>

        <section aria-labelledby={projectsId} className="flex flex-col gap-3" data-arete-projects="">
          <Rule id={projectsId} end={t('arete.settings.projectsCount', { scouts: scouted.length, total: settings.projects.length })}>{t('arete.settings.projects')}</Rule>
          <p className="text-xs leading-relaxed text-muted-foreground">{t('arete.settings.projectsAbout')}</p>
          {scouted.length === 0 && <Banner tone="warn">{t('arete.settings.noProjects')}</Banner>}
          <ul className="flex flex-col">
            {settings.projects.map((project) => {
              const place = scouted.indexOf(project.name);
              return (
                <li key={project.name} className="flex items-center gap-1 border-b border-border py-2 last:border-b-0" data-arete-project={project.scouts ? 'scouts' : 'rests'}>
                  <span className="min-w-0 flex-1 pr-2">
                    <span className={cn('block truncate text-sm', project.scouts ? 'text-foreground' : 'text-muted-foreground')} title={project.name}>{project.name}</span>
                    <span className="block truncate font-mono text-xs text-muted-foreground" title={project.path}>{project.path}</span>
                  </span>
                  {project.scouts && (
                    <>
                      <Button variant="ghost" size="icon" className="size-9 flex-none finger:size-11" disabled={waiting || place === 0} aria-label={t('arete.settings.moveUp', { project: project.name })} title={t('arete.settings.moveUp', { project: project.name })} onClick={() => onProjects(moved(scouted, place, -1))}>
                        <ChevronUp aria-hidden="true" />
                      </Button>
                      <Button variant="ghost" size="icon" className="size-9 flex-none finger:size-11" disabled={waiting || place === scouted.length - 1} aria-label={t('arete.settings.moveDown', { project: project.name })} title={t('arete.settings.moveDown', { project: project.name })} onClick={() => onProjects(moved(scouted, place, 1))}>
                        <ChevronDown aria-hidden="true" />
                      </Button>
                    </>
                  )}
                  <span className="flex-none pl-2">
                    <Switch
                      checked={project.scouts}
                      onChange={(next) => onProjects(next ? [...scouted, project.name] : scouted.filter((name) => name !== project.name))}
                      label={t('arete.settings.scoutsLabel', { project: project.name })}
                      disabled={waiting}
                    />
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        {LINE_GROUND[line] === 'pass' && (
          <section aria-labelledby={mapId} className="flex flex-col gap-3" data-arete-map="">
            <Rule id={mapId}>{t('arete.settings.map')}</Rule>
            <p className="text-xs leading-relaxed text-muted-foreground">{t('arete.settings.mapAbout')}</p>
            <div className="flex flex-col gap-6">
              <GlobList
                where="include"
                id={mapId + 'include'}
                label={t('arete.settings.include')}
                helper={t('arete.settings.includeHelp')}
                empty={t('arete.settings.includeEmpty')}
                example={t('arete.settings.includeExample')}
                globs={settings.include ?? []}
                busy={waiting}
                refusal={refusal !== null && refusal.where === 'include' ? refusal.sentence : null}
                onCommit={onInclude}
              />
              <GlobList
                where="exclude"
                id={mapId + 'exclude'}
                label={t('arete.settings.exclude')}
                helper={t('arete.settings.excludeHelp')}
                empty={t('arete.settings.excludeEmpty')}
                example={t('arete.settings.excludeExample')}
                globs={settings.exclude ?? []}
                busy={waiting}
                refusal={refusal !== null && refusal.where === 'exclude' ? refusal.sentence : null}
                onCommit={onExclude}
              />
            </div>
          </section>
        )}
      </div>
    </Sheet>
  );
}
