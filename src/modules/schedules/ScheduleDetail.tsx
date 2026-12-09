import { DRIFT_BADGE, STATE_BADGE } from '@/modules/schedules/scheduleReadings';
import type { CronJob } from '@/shared/types';
import { Badge, KeyValueList, Rule } from '@/shared/ui';
import { formatRelativeTime } from '@/shared/utils';

/**
 * ONE JOB, READ WHOLE: the pane beside the list at a desk. Its name large with how it stands, what it is for as the lead line, what
 * needs a look said in the warn ink, then when it runs, how its last run went, the command itself in full (a row only has room to
 * hint at it), where its output goes, and the registry's own facts. It only reads: nothing here changes a job.
 *
 * Rendered by `SchedulesPanel`, for the row chosen in its list.
 */
export function ScheduleDetail({ job }: { job: CronJob }) {
  const state = STATE_BADGE[job.state];
  const drift = job.drift === 'none' ? null : DRIFT_BADGE[job.drift];
  const where = job.logPath ?? (job.kind === 'cron' ? 'journal' : 'chat session');

  return (
    <article className="flex flex-col gap-7 pb-10" data-schedule-detail={job.id}>
      <header className="flex flex-col gap-3">
        <p className="font-mono text-[10px] font-medium uppercase leading-3 tracking-[0.18em] text-muted-foreground">
          {job.kind === 'scheduled-prompt' ? 'Scheduled prompt' : 'Cron job'} · {job.owner}
        </p>
        <div className="flex items-start gap-4">
          <h2 className="min-w-0 flex-1 break-words text-2xl font-normal leading-8 text-foreground">{job.name}</h2>
          <div className="mt-1.5 flex flex-none flex-wrap justify-end gap-1.5">
            <Badge as="span" tone={state.tone}>{state.label}</Badge>
            {drift && <Badge as="span" tone={drift.tone}>{drift.label}</Badge>}
          </div>
        </div>
        <p className={job.purpose ? 'text-base leading-7 text-foreground' : 'text-base italic leading-7 text-ink-faint'}>{job.purpose ?? 'No purpose recorded'}</p>
        {job.driftDetail && <p className={drift?.tone === 'warn' ? 'text-sm text-warn-ink' : 'text-sm text-muted-foreground'}>{drift?.tone === 'warn' ? '▲ ' : ''}{job.driftDetail}</p>}
        {job.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {job.tags.map((tag) => (
              <Badge key={tag} as="span" tone="neutral" className="lowercase">{tag}</Badge>
            ))}
          </div>
        )}
      </header>

      <div className="grid grid-cols-1 gap-x-10 gap-y-7 2xl:grid-cols-2">
        <section className="flex flex-col gap-2">
          <Rule level={4}>When it runs</Rule>
          <p className="text-base leading-7 text-foreground">{job.scheduleText}</p>
          <KeyValueList
            items={[
              ...(job.expression ? [['Expression', <span key="expression" className="font-mono text-xs">{job.expression}</span>] as const] : []),
              ...(job.nextRunAt ? [['Next run', formatRelativeTime(job.nextRunAt)] as const] : []),
            ]}
          />
        </section>
        <section className="flex flex-col gap-2">
          <Rule level={4}>Last run</Rule>
          <p className="text-base leading-7 text-foreground">{job.lastRunAt ? formatRelativeTime(job.lastRunAt) : 'Never seen running'}</p>
          <KeyValueList items={[...(job.lastResult ? [['Result', job.lastResult] as const] : []), ...(job.lastRunAt ? [['At', new Date(job.lastRunAt).toLocaleString()] as const] : [])]} />
        </section>
      </div>

      <section className="flex flex-col gap-2">
        <Rule level={4}>{job.kind === 'scheduled-prompt' ? 'What it sends' : 'Command'}</Rule>
        <pre className="whitespace-pre-wrap break-all border-y border-border py-3 font-mono text-xs leading-5 text-foreground">{job.command}</pre>
      </section>

      <section className="flex flex-col gap-2">
        <Rule level={4}>Where and who</Rule>
        <KeyValueList
          labelWidth="fit"
          items={[
            ['Output', <span key="where" className="break-all font-mono text-xs">{where}</span>],
            ['Runs as', job.owner],
            ['Read from', job.source],
            ['Tracked', formatRelativeTime(job.trackedAt)],
            ['Last touched', formatRelativeTime(job.updatedAt)],
            ...(job.note ? [['Note', job.note] as const] : []),
          ]}
        />
      </section>
    </article>
  );
}
