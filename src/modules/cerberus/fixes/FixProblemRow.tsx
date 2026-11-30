import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { pillOf, problemId } from '@/modules/cerberus/fixes/fixModel';
import type { FixEntry, FixPill } from '@/modules/cerberus/fixes/fixModel';
import { STATUS_TABLE } from '@/modules/cerberus/utils/cerberusStatus';
import type { CerberusFixProblem } from '@/shared/cerberus-types';
import { Badge, Button, Switch } from '@/shared/ui';

type FixProblemRowProps = {
  problem: CerberusFixProblem;
  /** The catalog entry an automation's row offers, or null for every other row. */
  entry: FixEntry | null;
  /** A press on this row is out: its presses wait. */
  busy: boolean;
  /** The sentence the last press on this row was refused with, as it came, or null. */
  refusal: string | null;
  /** Opens the row's ticket in the board's own card drawer, hung from the press. */
  onOpenTicket: (problem: CerberusFixProblem, from: HTMLElement) => void;
  /** Opens the row's proposal, hung from the press. */
  onOpenProposal: (problem: CerberusFixProblem, from: HTMLElement) => void;
  /** Opens the check's sheet at its Diagnosis panel, where the command is run once or added to the catalog. */
  onOpenDiagnosis: (problem: CerberusFixProblem) => void;
  onRun: (entryId: string) => void;
  onAuto: (entryId: string, on: boolean) => void;
  onRestart: (problem: CerberusFixProblem) => void;
  onCloseTicket: (problem: CerberusFixProblem) => void;
};

/** The status a warning check carries: its row is painted as a warning. */
const WARN_STATUS = 'warn';

/** Sized is a fact, not an alarm: "No cause found" already has a ticket whose work is to find it, so it asks nothing of you. */
const PILL_TONE: Record<FixPill, 'neutral' | 'info'> = { fixable: 'neutral', feature: 'info', noCause: 'neutral' };

/**
 * ONE PROBLEM ON THE FIXES VIEW, read left to right: what it is (its label, its size as a pill, its check and node in the mono),
 * where it stands (the standing's own words, its why beneath in the quiet ink), and the one thing a person can do about it.
 *
 * ONE ACTION, BY STANDING, and none where there is nothing to do, so a press on the page always means something waits:
 * a walk's question is "Answer" (the board's own card drawer, on its card); a suggested feature is "Review" (the proposal, with
 * Promote, Send back and Dismiss); a fix an automation offers is "Run it" beside that entry's own "Run it on its own" switch; one
 * a command offers is "Open the diagnosis" (the check's sheet, where it is run once or added to the catalog); a problem nobody
 * is working — a warning or a red no press has asked about among them — is "Start again" or "Close the ticket".
 *
 * A WARNING IS PAINTED AS ONE: a check whose status is warn wears the status table's warn badge beside its label.
 *
 * A ROW WITH A TICKET OPENS IT FROM ITS LABEL, whatever its standing, as a Needs-you card opens its check from its label.
 *
 * A REFUSAL IS SAID AS IT CAME, under the why, in the warn ink, and stays until the next press on the row.
 *
 * Rendered by FixesView, one per problem.
 */
export function FixProblemRow({ problem, entry, busy, refusal, onOpenTicket, onOpenProposal, onOpenDiagnosis, onRun, onAuto, onRestart, onCloseTicket }: FixProblemRowProps) {
  const { t } = useTranslation();
  const { standing, sizing, ticket } = problem;
  const pill = pillOf(problem);
  const offered = standing.kind === 'offered' && sizing !== null && sizing.size === 'fixable' ? sizing : null;

  let action = null;
  if (standing.kind === 'asking' && ticket !== null) {
    action = (
      <Button size="sm" className="finger:h-11" disabled={busy} onClick={(event) => onOpenTicket(problem, event.currentTarget)}>
        {t('cerberus.fixes.act.answer')}
      </Button>
    );
  } else if (standing.kind === 'suggested' && problem.proposalId !== null) {
    action = (
      <Button size="sm" className="finger:h-11" disabled={busy} onClick={(event) => onOpenProposal(problem, event.currentTarget)}>
        {t('cerberus.fixes.act.review')}
      </Button>
    );
  } else if (offered !== null && offered.by === 'automation' && entry !== null) {
    action = (
      <>
        <Button variant="tonal" size="sm" className="finger:h-11" disabled={busy || entry.running} onClick={() => onRun(entry.id)}>
          {entry.running ? t('cerberus.fixes.act.running') : t('cerberus.fixes.act.run')}
        </Button>
        <label className="flex min-w-0 items-center gap-2 text-[12.5px] text-secondary-foreground">
          <Switch checked={entry.auto} disabled={busy} onChange={(on) => onAuto(entry.id, on)} label={t('cerberus.fixes.act.autoFor', { name: entry.name })} />
          <span>{t('cerberus.fixes.act.auto')}</span>
        </label>
      </>
    );
  } else if (offered !== null && offered.by === 'command') {
    action = (
      <Button variant="outline" size="sm" className="finger:h-11" disabled={busy} onClick={() => onOpenDiagnosis(problem)}>
        {t('cerberus.fixes.act.diagnosis')}
      </Button>
    );
  } else if ((standing.kind === 'not_worked' || standing.kind === 'watching') && standing.can === 'restart') {
    action = (
      <Button variant="tonal" size="sm" className="finger:h-11" disabled={busy} onClick={() => onRestart(problem)}>
        {t('cerberus.fixes.act.restart')}
      </Button>
    );
  } else if (standing.kind === 'not_worked' && standing.can === 'close') {
    action = (
      <Button variant="outline" size="sm" className="finger:h-11" disabled={busy} onClick={() => onCloseTicket(problem)}>
        {t('cerberus.fixes.act.close')}
      </Button>
    );
  }

  return (
    <li
      data-fix-problem={problemId(problem)}
      data-fix-standing={standing.kind}
      aria-busy={busy || undefined}
      className="flex flex-col gap-y-3 border-t border-border py-4 first:border-t-0 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_17rem] md:items-start md:gap-x-6"
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h4 className="min-w-0 text-[15px] font-medium [overflow-wrap:anywhere]">
            {ticket !== null ? (
              <button
                type="button"
                title={t('cerberus.fixes.act.openTicket')}
                className="inline-flex items-center gap-1 text-left hover:underline finger:min-h-11"
                onClick={(event) => onOpenTicket(problem, event.currentTarget)}
              >
                {problem.label}
                <ChevronRight aria-hidden="true" className="size-4 flex-none text-muted-foreground" />
              </button>
            ) : problem.label}
          </h4>
          {problem.status === WARN_STATUS && (
            <Badge as="span" tone={STATUS_TABLE.warn.tone}>
              {t(STATUS_TABLE.warn.wordKey)}
            </Badge>
          )}
          {pill !== null && (
            <Badge as="span" tone={PILL_TONE[pill]} title={sizing === null ? undefined : sizing.why}>
              {t('cerberus.fixes.pill.' + pill)}
            </Badge>
          )}
        </div>
        <p className="font-mono text-[11.5px] [overflow-wrap:anywhere] text-muted-foreground">{t('cerberus.fixes.where', { key: problem.key, node: problem.node })}</p>
      </div>

      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="text-[13.5px] font-medium">{standing.words}</p>
        {standing.why !== null && <p className="text-[12.5px] text-pretty text-muted-foreground">{standing.why}</p>}
        {refusal !== null && (
          <p role="alert" data-tone="warn" className="mt-1 text-[12.5px] [overflow-wrap:anywhere] text-tone-ink">{refusal}</p>
        )}
      </div>

      {action !== null && <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 md:justify-end">{action}</div>}
    </li>
  );
}
