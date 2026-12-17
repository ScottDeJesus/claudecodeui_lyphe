import { Clock, RefreshCw } from 'lucide-react';
import { useState } from 'react';

import { ScheduleDetail } from '@/modules/schedules/ScheduleDetail';
import { LAST_RUN_CELL, SCHEDULE_CELL, ScheduleRow, WHERE_CELL } from '@/modules/schedules/ScheduleRow';
import { useMinuteTick } from '@/modules/schedules/hooks/useMinuteTick';
import { useSchedules } from '@/modules/schedules/hooks/useSchedules';
import { DRIFT_BADGE, STATE_BADGE, needsLook, syncFreshness } from '@/modules/schedules/scheduleReadings';
import { HEAD_WORD_PRESS, SCREEN_FRAME } from '@/shared/constants';
import { HeadTools } from '@/shared/context/HeadToolsContext';
import { useDeskRoom } from '@/shared/hooks/useDeskRoom';
import type { CronJob } from '@/shared/types';
import { Badge, Banner, Button, EmptyState, ScrollArea, Spinner } from '@/shared/ui';
import { cn, formatRelativeTime } from '@/shared/utils';

/** The one group's heading. The OS's own cron is not read, so every row here is one this house made. */
const GROUP_TITLE = 'Your jobs';

/** Jobs that need a look float to the top of their group; the rest keep a stable order by name. */
function byAttention(a: CronJob, b: CronJob): number {
  return Number(needsLook(b)) - Number(needsLook(a)) || a.name.localeCompare(b.name);
}

/**
 * The Schedules tab: every scheduled job the registry tracks — the operator's crontab and his
 * scheduled prompts — read from the store, never scanned from the box.
 *
 * THE HEADER LEADS WITH THE SYNC'S AGE. A stored registry is only as true as its last sync, and
 * that sync can die silently, so its age is the first fact here and it carries its own tone: a
 * recent clean sync is neutral, and an old, failed or absent one is `warn` WITH a sentence under
 * the header saying the rows may be stale. A dead sync must never look like confident rows.
 *
 * READ-ONLY. Refresh is the one control, and it runs a sync: there is no run-now or pause here,
 * because a control the backend cannot serve is a promise the app breaks. It stands in the screen's
 * head, before the Menu (`HeadTools`), and the rows are read in the page's frame (`SCREEN_FRAME`).
 */
export function SchedulesPanel() {
  const { snapshot, loading, syncing, error, refresh } = useSchedules();
  // The header's Refresh and the empty state's, as one handler: a sync, then a re-read.
  const onRefresh = refresh;
  // A render clock, not a poll: it fetches nothing; it lets the sync's age cross the one-hour line, and every "ago" advance, while the tab stays open.
  const now = useMinuteTick();

  const jobs = snapshot?.jobs ?? [];
  const lastSync = snapshot?.lastSync ?? null;
  const freshness = snapshot ? syncFreshness(lastSync, now) : null;
  const sorted = [...jobs].sort(byAttention);
  const attention = sorted.filter(needsLook).length;
  // A desk's room: the jobs as a list with the chosen one read whole beside it.
  const desk = useDeskRoom();
  // The job he chose; none until he does, when the pane holds the first (the one that most needs a look).
  const [chosenId, setChosenId] = useState<string | null>(null);
  const chosen = sorted.find((job) => job.id === chosenId) ?? sorted[0];

  return (
    <section aria-label="Schedules" className="flex h-full min-h-0 flex-col">
      {/* The screen's own head names it (`ScreenHead`) and holds its one press, Refresh, before the Menu: its word at a desk, its
          mark under a finger with the word kept as its name. */}
      <HeadTools>
        <Button variant="outline" size="sm" className={HEAD_WORD_PRESS} disabled={syncing || loading} onClick={onRefresh} title={syncing ? 'Syncing…' : 'Refresh'}>
          <RefreshCw className={cn(syncing && 'animate-spin')} aria-hidden="true" />
          <span className="finger:sr-only">{syncing ? 'Syncing…' : 'Refresh'}</span>
        </Button>
      </HeadTools>

      {/* This row is what the registry's sync says, in the page's frame: its age and its counts travel together, and wrap under
          themselves on a narrow screen. */}
      {freshness && (
        <header className="flex-none border-b border-border">
          <div className={cn(SCREEN_FRAME, 'flex flex-wrap items-center gap-x-2.5 gap-y-1 py-3')}>
            <Badge as="span" tone={freshness.tone} title={lastSync ? `${lastSync.ranAt} · took ${lastSync.ms} ms` : undefined}>
              {freshness.label}
            </Badge>
            {lastSync?.ok && (
              <span className="text-[12.5px] tabular-nums text-muted-foreground">
                {lastSync.seen} lines seen · {lastSync.adopted} adopted · {lastSync.missing} missing · {lastSync.changed} changed
              </span>
            )}
          </div>
        </header>
      )}

      {/* Above the rows and beside them, never instead of them: a failed refresh leaves the last
          good read on screen, and a stale sync is said over the rows it cannot vouch for. */}
      {(error || (freshness?.warning && jobs.length > 0)) && (
        <div className={cn(SCREEN_FRAME, 'flex flex-none flex-col gap-2 py-3')}>
          {error && (
            <Banner tone="warn">
              {!snapshot && `The registry could not be read — ${error}. Refresh tries again.`}
              {snapshot && `Refresh failed — ${error}.${jobs.length > 0 ? ' The rows below are the last good read.' : ''}`}
            </Banner>
          )}
          {freshness?.warning && jobs.length > 0 && <Banner tone="warn">{freshness.warning}</Banner>}
        </div>
      )}

      {loading && !snapshot && !error && (
        <div className="flex flex-1 items-center justify-center p-4">
          <Spinner size={28} label="Reading the registry…" />
        </div>
      )}

      {/* Shown under a failed refresh too: the registry WAS read and holds nothing, and Refresh is
          still the way to fill it. Only a read that never answered has no empty state to show. */}
      {snapshot && jobs.length === 0 && (
        <div className="flex flex-1 items-center justify-center p-4">
          <EmptyState
            icon={Clock}
            title="Nothing is tracked yet"
            message="Refresh reads this box's crontabs and adopts every job it finds into the registry."
            actionLabel="Refresh"
            onAction={onRefresh}
          />
        </div>
      )}

      {/* AT A DESK, TWO PANES in the page's frame: every job as a short row in a column at the frame's start, and beside it the chosen
          job read whole (`ScheduleDetail`). One is always chosen: the first, which is the one that most needs a look. A row's name and its
          schedule line are cut to the column on purpose (`data-cut="intended"`), the name whole in its `title`: the pane beside it reads the chosen job whole. */}
      {jobs.length > 0 && desk && chosen !== undefined && (
        <div className={cn(SCREEN_FRAME, 'flex min-h-0 flex-1 pt-4')} data-schedules-desk="">
          <div className="flex w-[30rem] flex-none flex-col border-r border-border pr-6" data-schedules-list="">
            <p className="flex flex-none items-baseline gap-2 pb-2 text-xs text-muted-foreground">
              <span className="font-medium">{GROUP_TITLE}</span>
              <span className="tabular-nums text-ink-faint">{sorted.length}</span>
              {attention > 0 && <span className="text-warn-ink">▲ {attention} {attention === 1 ? 'needs' : 'need'} a look</span>}
            </p>
            <ScrollArea className="-ml-3 min-h-0 flex-1">
              <ul className="pb-8" aria-label={GROUP_TITLE}>
                {sorted.map((job) => {
                  const state = STATE_BADGE[job.state];
                  const drift = job.drift === 'none' ? null : DRIFT_BADGE[job.drift];
                  return (
                    <li key={job.id} className="border-b border-border last:border-b-0">
                      <Button
                        variant="ghost"
                        className={cn('flex h-auto min-h-14 w-full items-center justify-start gap-3 rounded-md px-3 py-2.5 text-left font-normal', job.id === chosen.id && 'bg-muted')}
                        aria-current={job.id === chosen.id ? 'true' : undefined}
                        data-schedule-row={job.id}
                        onClick={() => setChosenId(job.id)}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-foreground" data-cut="intended" title={job.name}>{job.name}</span>
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground" data-cut="intended">
                            {job.scheduleText} · {job.lastRunAt ? formatRelativeTime(job.lastRunAt) : 'never run'}
                          </span>
                        </span>
                        {drift?.tone === 'warn' && <Badge as="span" tone={drift.tone} className="vv-badge--compact flex-none">{drift.label}</Badge>}
                        {state.tone !== 'positive' && <Badge as="span" tone={state.tone} className="vv-badge--compact flex-none">{state.label}</Badge>}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </ScrollArea>
          </div>
          <ScrollArea className="min-h-0 min-w-0 flex-1">
            <div className="pl-10 pt-1">
              <ScheduleDetail job={chosen} />
            </div>
          </ScrollArea>
        </div>
      )}

      {jobs.length > 0 && !desk && (
        <ScrollArea className="min-h-0 flex-1">
          {/* The table in the page's frame, standing a cell's inset out into the gutter, so its words start under the sync's. */}
          <div className={SCREEN_FRAME}>
            <div className="-mx-3.5">
              <div className="sticky top-0 z-10 hidden items-center gap-3 border-b border-border bg-background px-3.5 py-2 text-xs uppercase tracking-[0.14em] text-ink-faint lg:flex">
                <span className="min-w-0 flex-1">Name</span>
                <span className={SCHEDULE_CELL}>Schedule</span>
                <span className={LAST_RUN_CELL}>Last run</span>
                <span className={WHERE_CELL}>Where</span>
              </div>
              <section aria-label={GROUP_TITLE}>
                <h3 className="flex items-baseline gap-2 border-b border-border bg-muted/60 px-3.5 py-1.5 text-[12px] font-medium text-muted-foreground">
                  <span>{GROUP_TITLE}</span>
                  <span className="tabular-nums text-ink-faint">{sorted.length}</span>
                  {attention > 0 && (
                    <span className="text-warn-ink">▲ {attention} {attention === 1 ? 'needs' : 'need'} a look</span>
                  )}
                </h3>
                <ul>
                  {sorted.map((job) => (
                    <ScheduleRow key={job.id} job={job} />
                  ))}
                </ul>
              </section>
            </div>
          </div>
        </ScrollArea>
      )}
    </section>
  );
}
