import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import { useCpuReading } from '@/modules/at-work/hooks/useCpuReading';
import { SCREEN_FRAME, SUBAGENT_DOT_FILL } from '@/shared/constants';
import { useCpuRelease } from '@/shared/hooks/useCpuRelease';
import { useElapsed } from '@/shared/hooks/useElapsed';
import { modelMaterialOf } from '@/shared/modelLabels';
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
 * Empty is absent: with no reading of the box and nobody waiting, there is no bench.
 *
 * Used by this module's `AtWorkPanel`, under the floor and the list alike.
 */
export function AtWorkBench({ waiting, openId, onOpen }: AtWorkBenchProps) {
  const { t } = useTranslation();
  const { busy, limit } = useCpuReading();
  if (busy === null && waiting.length === 0) return null;
  const percent = busy === null ? null : Math.round(busy * 100);
  const over = percent !== null && typeof limit === 'number' && percent >= limit;
  const lineWords = limit === 'off'
    ? t('atWork.bench.off', { defaultValue: 'No CPU limit' })
    : typeof limit === 'number' ? t('atWork.bench.limit', { defaultValue: 'Limit {{percent}}%', percent: limit }) : null;
  return (
    <div className="at-work-bench flex-none border-t border-border" data-at-work-bench={waiting.length}>
      <div className={cn(SCREEN_FRAME, 'flex min-h-14 flex-wrap items-center gap-x-6 gap-y-2 py-2')}>
        {percent !== null && (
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
        )}
        {waiting.length > 0 && (
          // On a phone a row of its own under the meter, its caption over the agents; beside the meter where there is room.
          <div className="flex w-full min-w-0 flex-col items-start gap-1 sm:w-auto sm:flex-1 sm:flex-row sm:items-center sm:gap-4">
            <span className="flex-none font-mono text-[10px] uppercase tracking-[0.24em] text-muted-foreground">{t('cpuWait.waiting')}</span>
            <ul className="flex w-full min-w-0 flex-1 items-center gap-5 overflow-x-auto [scrollbar-width:none]">
              {waiting.map((each) => (
                // Never wider than the bench: a long name is cut, and the Start now stays in reach.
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

/** One agent the line holds: its loop at rest, its name and how long it has waited, and its Start now. */
function BenchRow({ waiting, open, onOpen }: { waiting: AtWorkWaiting; open: boolean; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const { release, busy } = useCpuRelease(waiting.launchId);
  const waited = useElapsed(waiting.since / 1000);
  const id = `soul:${waiting.launchId}`;
  const material = modelMaterialOf(waiting.model ?? '');
  const label = [waiting.title, waiting.role, t('cpuWait.line', { clause: waiting.words })].join(' · ');
  return (
    <div className="flex max-w-105 items-center gap-2" data-at-work-waiting={waiting.launchId}>
      <button type="button" className="at-work-bench-press" data-at-work-agent={id} data-ast-keeps-opening="" aria-label={label} aria-expanded={open} title={label} onClick={() => onOpen(id)}>
        <span className="at-work-row-mark" data-at-work-anchor={id} style={{ '--at-work-helper': SUBAGENT_DOT_FILL[material] } as CSSProperties}>
          <SignalLoop state="idle" size={16} />
        </span>
        <span className="flex min-w-0 flex-col items-start">
          <span className="max-w-full truncate text-sm text-foreground">{waiting.title}</span>
          <span className="max-w-full truncate font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground">
            {t('atWork.bench.waited', { defaultValue: '{{role}} · waiting {{time}}', role: waiting.role, time: waited })}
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
