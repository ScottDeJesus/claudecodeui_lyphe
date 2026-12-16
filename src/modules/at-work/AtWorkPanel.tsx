import '@/modules/at-work/atWork.css';

import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AtWorkBench } from '@/modules/at-work/AtWorkBench';
import { AtWorkFloor } from '@/modules/at-work/AtWorkFloor';
import { AtWorkList } from '@/modules/at-work/AtWorkList';
import { AtWorkOpening } from '@/modules/at-work/AtWorkOpening';
import { AtWorkSwitches } from '@/modules/at-work/AtWorkSwitches';
import { useAtWorkRoster } from '@/modules/at-work/hooks/useAtWorkRoster';
import { SCREEN_FRAME } from '@/shared/constants';
import { SegmentedControl, SignalLoop } from '@/shared/ui';
import { cn } from '@/shared/utils';

/** Where the view last chosen is kept, on this device. */
const VIEW_KEY = 'at-work.view';

type AtWorkView = 'floor' | 'list';

/** The view kept on this device, the floor where none is. */
function rememberedView(): AtWorkView {
  try {
    return window.localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'floor';
  } catch {
    // A window with no storage opens on the floor.
    return 'floor';
  }
}

/**
 * AT WORK, Autopilot's first face: every agent running now, as a floor of places where each stands as its own core (`AtWorkFloor`), or the
 * same agents as rows (`AtWorkList`); the line over them counts who is at work and what landed today, and the bench
 * under them (`AtWorkBench`) shows the box's CPU and who its limit holds at the door. Over them the autopilot's switches (`AtWorkSwitches`):
 * the master and the seven routines that start themselves. A press on an agent opens it (`AtWorkOpening`).
 *
 * Everything on it is read from what the app already holds (`useAtWorkRoster`); nothing on it is staged or sampled.
 *
 * Used by the project-workspace module's `WorkspaceMain`, which hands it to the R&D place as its At work face (the R&D view's faces are
 * Autopilot's), inside the core drawing a chat's core is drawn with.
 */
export function AtWorkPanel() {
  const { t } = useTranslation();
  const { agents, waiting, landedToday, landedUnread } = useAtWorkRoster();
  // The view you chose, kept on the device: the floor to watch, the list to scan. Essential: your choice, not the data's.
  const [view, setView] = useState<AtWorkView>(rememberedView);
  // The agent whose opening is up, by id. Essential: a press opens it, and nothing else says which.
  const [openId, setOpenId] = useState<string | null>(null);
  // An agent that has left the floor takes its opening with it.
  if (openId !== null && !agents.some((agent) => agent.id === openId) && !waiting.some((each) => `soul:${each.launchId}` === openId)) setOpenId(null);

  const pickView = useCallback((next: AtWorkView) => {
    setView(next);
    setOpenId(null);
    try {
      window.localStorage.setItem(VIEW_KEY, next);
    } catch {
      // Not kept: the page opens on the floor next time.
    }
  }, []);
  const open = useCallback((id: string) => setOpenId((held) => (held === id ? null : id)), []);
  const close = useCallback(() => {
    setOpenId((held) => {
      // Focus goes back to the press the opening came out of.
      if (held !== null) window.requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-at-work-agent="${CSS.escape(held)}"]`)?.focus({ preventScroll: true }));
      return null;
    });
  }, []);

  // At work: working, and Kaylee only while Kaylee is doing something.
  const working = agents.filter((agent) => agent.phase === 'working' && !(agent.id === 'kaylee' && agent.state === 'idle')).length;
  const landed = Object.values(landedToday).reduce((sum, count) => sum + (count ?? 0), 0);

  return (
    <div className="relative flex h-full min-h-0 flex-col" data-at-work={view}>
      <div className={cn(SCREEN_FRAME, 'flex flex-none flex-wrap items-center gap-x-4 gap-y-2 py-2')}>
        <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground" data-at-work-counts="">
          <span className="flex items-center gap-2" data-at-work-working={working}>
            <SignalLoop state={working > 0 ? 'working' : 'idle'} size={14} />
            <span className="text-foreground">{t('atWork.counts.working', { defaultValue: '{{count}} at work', count: working })}</span>
          </span>
          {landed > 0 && (
            <span className="flex items-center gap-1.5" data-at-work-landed={landed}>
              <span className="size-1.5 rounded-full bg-[var(--pos-dot)]" aria-hidden="true" />
              <span>{t('atWork.counts.landed', { defaultValue: '{{count}} landed today', count: landed })}</span>
            </span>
          )}
          {landedUnread.length > 0 && (
            // A count that could not be read is named, so the figure beside it is not taken for the whole day.
            <span data-at-work-landed-unread={landedUnread.join(' ')}>
              {t('atWork.counts.landedUnread', { defaultValue: '{{places}}: landed today not read', places: landedUnread.map((place) => t(`atWork.places.${place}`, { defaultValue: place })).join(', ') })}
            </span>
          )}
        </p>
        <SegmentedControl
          label={t('atWork.view.label', { defaultValue: 'Show the agents as' })}
          options={[
            { value: 'floor', label: t('atWork.view.floor', { defaultValue: 'Floor' }) },
            { value: 'list', label: t('atWork.view.list', { defaultValue: 'List' }) },
          ]}
          value={view}
          onChange={pickView}
        />
      </div>
      <AtWorkSwitches refreshKey={agents.length + waiting.length} />
      {view === 'floor' ? (
        <AtWorkFloor agents={agents} landedToday={landedToday} landedUnread={landedUnread} openId={openId} onOpen={open} onShowAll={() => pickView('list')} />
      ) : (
        <div className="min-h-0 flex-1">
          <AtWorkList agents={agents} openId={openId} onOpen={open} />
        </div>
      )}
      <AtWorkBench waiting={waiting} openId={openId} onOpen={open} />
      <AtWorkOpening openId={openId} agents={agents} waiting={waiting} onClose={close} />
    </div>
  );
}
