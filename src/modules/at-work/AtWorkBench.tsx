import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import { useCpuReading } from '@/modules/at-work/hooks/useCpuReading';
import { SCREEN_FRAME, SUBAGENT_DOT_FILL } from '@/shared/constants';
import { useCpuRelease } from '@/shared/hooks/useCpuRelease';
import { useElapsed } from '@/shared/hooks/useElapsed';
import { useCoreMaterials } from '@/shared/hooks/useCoreMaterials';
import type { AtWorkWaiting } from '@/shared/types';
import { Button, Meter, SignalLoop } from '@/shared/ui';
import { cn } from '@/shared/utils';

type AtWorkBenchProps = {
  waiting: readonly AtWorkWaiting[];
  /** The agent whose opening is up, by id (`soul:<launch id>` for one on the bench). */
  openId: string | null;
  onOpen: (id: string) => void;
};

/**
 * THE BENCH, under the floor: how busy the box's CPU is against the line the runner holds new agents at, and the agents it holds at the
 * door now, each with the gate's own words and its Start now, which lets that one agent start now and leaves the check on for every
 * other (`useCpuRelease`, the Override the cards and pins already press). Nothing is optimistic: an agent let go leaves the bench and
 * stands on the floor when the next frame says it started.
 *
 * Always there, so the floor over it does not move when the box is read: until the load answers, its place says the CPU is being read;
 * a load that could not be read (none ever read, or three samples missed in a row: one missed sample leaves the meter standing) says
 * so in words, with Try again; a limit that could
 * not be read is said beside the meter, never drawn as no limit.
 *
 * Used by this module's `AtWorkPanel`, under the floor and the list alike.
 */
export function AtWorkBench({ waiting, openId, onOpen }: AtWorkBenchProps) {
  const { t } = useTranslation();
  const { busy, limit, loadFailed, limitFailed, reread } = useCpuReading();
  const percent = busy === null ? null : Math.round(busy * 100);
  const over = percent !== null && typeof limit === 'number' && percent >= limit;
  const lineWords = limit === 'off'
    ? t('atWork.bench.off', { defaultValue: 'No CPU limit' })
    : typeof limit === 'number' ? t('atWork.bench.limit', { defaultValue: 'Limit {{percent}}%', percent: limit })
      : limitFailed ? t('atWork.bench.limitUnread', { defaultValue: 'Limit not read' }) : null;
  return (
    <div className="at-work-bench flex-none border-t border-border" data-at-work-bench={waiting.length}>
      <div className={cn(SCREEN_FRAME, 'flex min-h-14 flex-wrap items-center gap-x-6 gap-y-2 py-2')}>
        {percent !== null ? (
          <div className="flex w-64 max-w-full flex-none items-center gap-3" data-at-work-cpu={percent}>
            <div className="min-w-0 flex-1">
              <Meter
                variant="inline"
                percent={percent}
                tone={over ? 'warn' : 'accent'}
                label={t('atWork.bench.cpu', { defaultValue: 'CPU' })}
                ariaLabel={t('atWork.bench.cpuName', { defaultValue: 'How busy the CPU is' })}
                value={`${percent}%`}
                tickAt={typeof limit === 'number' ? limit : null}
              />
            </div>
            {lineWords !== null && <span className="flex-none font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground">{lineWords}</span>}
          </div>
        ) : loadFailed ? (
          <p role="status" className="min-w-0 text-sm text-foreground" data-at-work-unread="cpu">{t('atWork.bench.unread', { defaultValue: 'The CPU could not be read.' })}</p>
        ) : (
          <p role="status" className="min-w-0 font-mono text-[10.5px] tracking-wider text-muted-foreground uppercase" data-at-work-reading="cpu">{t('atWork.bench.reading', { defaultValue: 'Reading the CPU…' })}</p>
        )}
        {(loadFailed || limitFailed) && (
          <Button type="button" variant="secondary" size="sm" className="h-8 flex-none finger:h-11" onClick={reread}>
            {t('atWork.bench.retry', { defaultValue: 'Try again' })}
          </Button>
        )}
        {waiting.length > 0 && (
          // On a phone a row of its own under the meter, its caption over the agents; beside the meter where there is room.
          <div className="flex w-full min-w-0 flex-col items-start gap-1 sm:w-auto sm:flex-1 sm:flex-row sm:items-center sm:gap-4">
            <span className="flex-none font-mono text-[10px] uppercase tracking-[0.24em] text-muted-foreground">{t('cpuWait.waiting')}</span>
            <ul className="flex w-full min-w-0 flex-1 items-center gap-5 overflow-x-auto [scrollbar-width:none]">
              {waiting.map((each) => (
                // Never wider than the bench: a long name wraps and the row grows, and the Start now stays in reach.
                <li key={each.launchId} className="min-w-0 max-w-full flex-none">
                  <BenchRow waiting={each} open={openId === `soul:${each.launchId}`} onOpen={onOpen} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

/** One agent the line holds: its loop at rest, its name and how long it has waited (both whole: they wrap and the row grows), and its Start now. */
function BenchRow({ waiting, open, onOpen }: { waiting: AtWorkWaiting; open: boolean; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const { release, busy } = useCpuRelease(waiting.launchId);
  const waited = useElapsed(waiting.since / 1000);
  const id = `soul:${waiting.launchId}`;
  const material = useCoreMaterials().materialOf(waiting.model ?? '');
  const label = [waiting.title, waiting.role, t('cpuWait.line', { clause: waiting.words })].join(' · ');
  return (
    <div className="flex max-w-105 items-center gap-2" data-at-work-waiting={waiting.launchId}>
      <button type="button" className="at-work-bench-press" data-at-work-agent={id} data-ast-keeps-opening="" aria-label={label} aria-expanded={open} title={label} onClick={() => onOpen(id)}>
        <span className="at-work-row-mark" data-at-work-anchor={id} style={{ '--at-work-helper': SUBAGENT_DOT_FILL[material] } as CSSProperties}>
          <SignalLoop state="idle" size={16} />
        </span>
        <span className="flex min-w-0 flex-col items-start">
          <span className="max-w-full text-sm text-foreground [overflow-wrap:anywhere]">{waiting.title}</span>
          <span className="max-w-full font-mono text-[10.5px] uppercase leading-4 tracking-wider text-muted-foreground [overflow-wrap:anywhere]">
            {t('atWork.bench.waited', { defaultValue: '{{role}} · waiting {{time}}', role: waiting.role, time: waited.replace(/ /g, ' ') })}
          </span>
        </span>
      </button>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="h-8 flex-none finger:h-11"
        disabled={busy}
        title={t('cpuWait.overrideTitle')}
        onClick={() => void release()}
        data-cpu-wait-override=""
        data-launch-id={waiting.launchId}
      >
        {t('atWork.bench.start', { defaultValue: 'Start now' })}
      </Button>
    </div>
  );
}
