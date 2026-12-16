import { useTranslation } from 'react-i18next';

import { FINGER_CATCH } from '@/shared/ui/fingerCatch';
import { SCREEN_FRAME } from '@/shared/constants';
import { usePlaceStrip } from '@/shared/context/PlaceStripContext';
import { useAutopilot } from '@/shared/hooks/useAutopilot';
import type { AutopilotRoutineKey } from '@/shared/types';
import { cn } from '@/shared/utils';

/** Which routines each Autopilot face is the page of. At work draws the switches themselves, so it has no line. */
const FACE_ROUTINES: Record<string, readonly AutopilotRoutineKey[]> = {
  bugs: ['bug-hunters', 'bug-fixers'],
  suite: ['test-suite'],
  rnd: ['rnd-scouts'],
  arete: ['optimizations'],
  housekeeping: ['housekeeping'],
  heal: ['heals'],
};

/**
 * ONE QUIET LINE over an Autopilot face whose routine will not start by itself now — the master off, or its own switch — saying
 * where to turn it on (At work), with the press that turns there. Nothing when every routine of the face may start.
 *
 * Used by this module's `WorkspaceMain`, over the Bugs board, the Test Suite and the R&D place's faces.
 */
export function AutopilotOffNote({ face }: { face: string }) {
  const { t } = useTranslation();
  const strip = usePlaceStrip();
  const { picture } = useAutopilot();
  const keys = FACE_ROUTINES[face];
  if (picture === null || keys === undefined) return null;
  const stopped = picture.routines.filter((routine) => keys.includes(routine.key) && !routine.effective);
  if (stopped.length === 0) return null;
  const names = stopped.map((routine) => t(`atWork.autopilot.names.${routine.key}`, { defaultValue: routine.name })).join(' and ');
  const count = stopped.length;
  const words = picture.master
    ? t('autopilotNote.own', { defaultValue: count === 1 ? '{{names}} is switched off and will not start by itself.' : '{{names}} are switched off and will not start by themselves.', names, count })
    : t('autopilotNote.master', { defaultValue: count === 1 ? 'Autopilot is off — {{names}} will not start by itself.' : 'Autopilot is off — {{names}} will not start by themselves.', names, count });
  return (
    <p className={cn(SCREEN_FRAME, 'flex flex-none flex-wrap items-center gap-x-2 border-b border-border py-1.5 text-xs text-muted-foreground finger:py-3.5')} data-autopilot-note={face}>
      <span className="min-w-0">{words}</span>
      {strip !== null ? (
        <button type="button" className={cn('underline underline-offset-2 hover:text-foreground', FINGER_CATCH)} onClick={() => strip.pick('atwork')}>
          {t('autopilotNote.where', { defaultValue: 'Turn it on at At work' })}
        </button>
      ) : (
        <span>{t('autopilotNote.where', { defaultValue: 'Turn it on at At work' })}</span>
      )}
    </p>
  );
}
