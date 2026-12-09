import { Check, EqualNot, Plus, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { ProvingBadge } from '@/modules/proving-views/ProvingBadge';
import { ProvingTrouble } from '@/modules/proving-views/ProvingTrouble';
import { count } from '@/modules/proving-views/shadow-scoreboard/scoreboardShapes';
import type { JobLine, JobShape, RecentJob } from '@/modules/proving-views/shadow-scoreboard/scoreboardShapes';
import type { DataTableColumn, Tone } from '@/shared/types';
import { Button, DataTable, EmptyState, Input, Readout, Spinner } from '@/shared/ui';

/**
 * A line's outcome as a tone and a glyph: both had it is the good one; a differing quantity is a note; a line only one side
 * wrote is the miss to look at, and its glyph and words say which side. Nothing here is red: nobody was refused anything.
 */
const OUTCOMES: Partial<Record<string, { tone: Tone; icon: LucideIcon }>> = {
  UNCHANGED: { tone: 'positive', icon: Check },
  QTY_CHANGED: { tone: 'info', icon: EqualNot },
  ADDED: { tone: 'warn', icon: Plus },
  REMOVED: { tone: 'warn', icon: X },
};

type ScoreboardJobPickerProps = {
  jobs: RecentJob[];
  /** The job-ID field's text as typed. */
  idText: string;
  /** Show was pressed on a text that is no job ID: nothing was looked up, and the field says why. */
  idRefused: boolean;
  /** The job open line by line, whose row is marked; null with none open. */
  openJobId: string | null;
  onIdText: (text: string) => void;
  onShow: () => void;
  onOpenJob: (jobId: string) => void;
};

/** The rows the recent-jobs list shows before it scrolls: past it, a line under the list says how many there are. */
const RECENT_SHOWN = 5;

/**
 * THE JOB PICKER: a field for a pasted job ID with Show (Enter does the same), and under it the recent jobs, each a press
 * that opens that job line by line: the customer, the loss, and the date of the estimator's estimate.
 *
 * States: a typed text that is no job ID (the field in the amber of a refused value and one sentence saying nothing was looked
 * up and what an ID looks like); no recent job; more recent jobs than the list shows at once (a line under it says how many, and that it scrolls); a job with no customer on file (its ID stands in the name's place).
 *
 * Used by the proving-views module's `ScoreboardScreen`, beside the corpus at a desk and under it on a phone.
 */
export function ScoreboardJobPicker({ jobs, idText, idRefused, openJobId, onIdText, onShow, onOpenJob }: ScoreboardJobPickerProps) {
  const { t } = useTranslation();
  const headingId = useId();
  const hintId = useId();
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3" data-scoreboard="job-picker">
      <h3 id={headingId} className="text-[15px] leading-snug font-semibold text-foreground">{t('cerberus.provingViews.shadowScoreboard.job.pickerTitle')}</h3>
      <form
        className="flex min-w-0 items-start gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          onShow();
        }}
      >
        <Input
          className="min-w-0 flex-1 @max-[40rem]:h-11 finger:h-11"
          aria-label={t('cerberus.provingViews.shadowScoreboard.job.idLabel')}
          aria-describedby={idRefused ? hintId : undefined}
          placeholder={t('cerberus.provingViews.shadowScoreboard.job.idPlaceholder')}
          autoComplete="off"
          spellCheck={false}
          invalid={idRefused}
          value={idText}
          onChange={(event) => onIdText(event.target.value)}
        />
        <Button type="submit" variant="outline" className="flex-none @max-[40rem]:h-11 finger:h-11">{t('cerberus.provingViews.shadowScoreboard.job.show')}</Button>
      </form>
      {idRefused && (
        <p id={hintId} role="alert" data-tone="warn" className="text-[13px] leading-relaxed text-tone-ink">{t('cerberus.provingViews.shadowScoreboard.job.idRefused')}</p>
      )}
      {jobs.length === 0 ? (
        <EmptyState size="sm" title={t('cerberus.provingViews.shadowScoreboard.job.noRecent')} />
      ) : (
        <>
          <div className="flex items-baseline justify-between gap-4 text-xs text-muted-foreground">
            <span>{t('cerberus.provingViews.shadowScoreboard.job.recent')}</span>
            <span className="text-right">{t('cerberus.provingViews.shadowScoreboard.job.date')}</span>
          </div>
          <ul className="m-0 max-h-70 list-none divide-y divide-border overflow-y-auto border-y border-border p-0">
            {jobs.map((job) => (
              <li key={job.id}>
                <Button
                  variant="ghost"
                  className="h-auto min-h-11 w-full justify-between gap-4 rounded-none px-2 py-2 text-left font-normal whitespace-normal aria-pressed:bg-muted"
                  aria-pressed={job.id === openJobId}
                  aria-label={t('cerberus.provingViews.shadowScoreboard.job.open', { customer: job.customer ?? job.id, loss: job.loss ?? t('cerberus.provingViews.shadowScoreboard.job.unknownLoss') })}
                  onClick={() => onOpenJob(job.id)}
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="text-sm font-medium break-words text-foreground">{job.customer ?? job.id}</span>
                    <span className="text-xs text-muted-foreground">{job.loss ?? '—'}</span>
                  </span>
                  <span className="flex-none text-xs whitespace-nowrap text-muted-foreground tabular-nums">{job.date ?? '—'}</span>
                </Button>
              </li>
            ))}
          </ul>
          {jobs.length > RECENT_SHOWN && (
            <p className="text-xs text-muted-foreground">{t('cerberus.provingViews.shadowScoreboard.job.recentCount', { n: jobs.length })}</p>
          )}
        </>
      )}
    </section>
  );
}

type ScoreboardJobLinesProps = {
  job: JobShape;
  onRetry: () => void;
};

/**
 * ONE JOB, LINE BY LINE, across the page's full width under the picker: eight columns do not fit beside it. First five figures
 * (the machine's picks the estimator also had, the estimator's lines the machine found, the estimator's dollars those lines
 * carry, the lines matched with the lines only one side wrote, and the machine's total with what it leaves out), then every
 * line: its outcome as the face's badge, whose glyph tells the outcomes apart without colour, its work type over its line code, both quantities, both amounts, the
 * machine's confidence and where the line came from.
 *
 * A measured quantity names the rooms it was read from, under the figure. An amount the machine worked out for a line with no
 * catalog price wears a tilde, in the amber of a thing to verify, and one sentence under the table says it is not in the total.
 *
 * States: the read out; no shadow estimate frozen for this job yet (the engine's 404, a statement and not a fault); a shadow
 * estimate with nothing on file to score against; any other read that brought no answer (the face's banner with Try again).
 *
 * Used by the proving-views module's `ScoreboardScreen`, drawn once a job is asked for.
 */
export function ScoreboardJobLines({ job, onRetry }: ScoreboardJobLinesProps) {
  const { t } = useTranslation();
  const headingId = useId();
  const unknown = t('cerberus.provingViews.shadowScoreboard.unknown');
  const title = t('cerberus.provingViews.shadowScoreboard.job.linesTitle');
  const columns: DataTableColumn<JobLine>[] = [
    {
      key: 'outcome',
      label: t('cerberus.provingViews.shadowScoreboard.job.columns.outcome'),
      render: (line) => {
        const outcome = OUTCOMES[line.status];
        return <ProvingBadge tone={outcome?.tone ?? 'neutral'} icon={outcome?.icon} words={t('cerberus.provingViews.shadowScoreboard.job.outcomes.' + line.status, { defaultValue: line.status })} />;
      },
    },
    {
      key: 'type',
      label: t('cerberus.provingViews.shadowScoreboard.job.columns.type'),
      render: (line) => (
        <span className="flex min-w-34 flex-col whitespace-normal">
          <span>{line.workType}</span>
          <span className="font-mono text-xs text-muted-foreground">{line.line}</span>
        </span>
      ),
    },
    {
      key: 'machineQty',
      label: t('cerberus.provingViews.shadowScoreboard.job.columns.machineQty'),
      align: 'end',
      render: (line) => (
        <span className="flex flex-col items-end">
          <span>{line.machineQty}</span>
          {line.measured !== null && (
            <span data-tone="positive" className="max-w-52 whitespace-normal text-right text-xs text-tone-ink">
              {line.measured.rooms.length > 0
                ? t('cerberus.provingViews.shadowScoreboard.job.measuredRooms', { rooms: line.measured.rooms.join(', ') })
                : t('cerberus.provingViews.shadowScoreboard.job.measured')}
            </span>
          )}
        </span>
      ),
    },
    { key: 'estimatorQty', label: t('cerberus.provingViews.shadowScoreboard.job.columns.estimatorQty'), align: 'end', render: (line) => line.estimatorQty },
    {
      key: 'machineAmount',
      label: t('cerberus.provingViews.shadowScoreboard.job.columns.machineAmount'),
      align: 'end',
      render: (line) => {
        if (line.machineAmount === null) return '—';
        if (!line.inferred) return line.machineAmount;
        return <span data-tone="warn" className="text-tone-ink italic">~{line.machineAmount}</span>;
      },
    },
    { key: 'estimatorAmount', label: t('cerberus.provingViews.shadowScoreboard.job.columns.estimatorAmount'), align: 'end', render: (line) => line.estimatorAmount },
    { key: 'confidence', label: t('cerberus.provingViews.shadowScoreboard.job.columns.confidence'), align: 'end', render: (line) => line.confidence },
    {
      key: 'source',
      label: t('cerberus.provingViews.shadowScoreboard.job.columns.source'),
      render: (line) => (line.source === null ? '—' : t('cerberus.provingViews.shadowScoreboard.job.sources.' + line.source, { defaultValue: line.source })),
    },
  ];

  let body;
  if (job.state === 'reading') {
    body = (
      <div className="flex justify-center py-8" aria-busy="true">
        <Spinner label={t('cerberus.provingViews.shadowScoreboard.job.reading')} />
      </div>
    );
  } else if (job.state === 'trouble') body = <ProvingTrouble trouble={job.trouble} subject="job" onRetry={onRetry} />;
  else if (job.state === 'notFrozen') body = <EmptyState size="sm" title={t('cerberus.provingViews.shadowScoreboard.job.notFrozen')} />;
  else if (job.state === 'noComparison') body = <EmptyState size="sm" title={t('cerberus.provingViews.shadowScoreboard.job.noComparison')} />;
  else {
    let totalNote;
    if (job.unpriced === 'allPriced') totalNote = t('cerberus.provingViews.shadowScoreboard.job.tiles.allPriced');
    else if (job.unpriced !== null) totalNote = t('cerberus.provingViews.shadowScoreboard.job.tiles.unpriced', { lines: count(job.unpriced.lines), gap: job.unpriced.gap });
    body = (
      <>
        <div className="grid min-w-0 gap-x-6 gap-y-5 @min-[40rem]:grid-cols-2 @min-[62rem]:grid-cols-3">
          <Readout label={t('cerberus.provingViews.shadowScoreboard.workTypes.columns.picks')} value={job.picks} unknownLabel={unknown} />
          <Readout label={t('cerberus.provingViews.shadowScoreboard.workTypes.columns.coverage')} value={job.coverage} unknownLabel={unknown} />
          <Readout label={t('cerberus.provingViews.shadowScoreboard.workTypes.columns.dollars')} value={job.dollars} unknownLabel={unknown} />
          <Readout
            label={t('cerberus.provingViews.shadowScoreboard.job.tiles.matched')}
            value={job.matched}
            note={t('cerberus.provingViews.shadowScoreboard.job.tiles.matchedNote', { machine: count(job.machineOnly), estimator: count(job.estimatorOnly) })}
            unknownLabel={unknown}
          />
          <Readout label={t('cerberus.provingViews.shadowScoreboard.job.tiles.total')} value={job.total} note={totalNote} unknownLabel={unknown} />
        </div>
        <DataTable rows={job.lines} columns={columns} rowKey={(line) => line.key} label={title} />
        <p className="text-xs text-muted-foreground @min-[1204px]:hidden" data-scoreboard="sideways">{t('cerberus.provingViews.shadowScoreboard.sideways')}</p>
        {job.lines.some((line) => line.inferred) && (
          <p className="text-[13px] leading-relaxed text-muted-foreground">{t('cerberus.provingViews.shadowScoreboard.job.inferred')}</p>
        )}
      </>
    );
  }

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-4" data-scoreboard="job-lines">
      <h3 id={headingId} className="text-[15px] leading-snug font-semibold text-foreground">{title}</h3>
      {body}
    </section>
  );
}
