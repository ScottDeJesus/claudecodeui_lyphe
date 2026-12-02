import { useAreteWords } from '@/modules/arete/areteLine';
import { STANDING_TONE, expenseLine, groundLine, linesOf, reasoningOf } from '@/modules/arete/areteWords';
import type { AreteExpenseEntry, AreteGround, AreteSuggestion, AreteTicket } from '@/shared/arete-types';
import { Badge, Banner, Button } from '@/shared/ui';
import { cn, formatRelativeTime } from '@/shared/utils';

/** A row's press: a thumb high, its words first and where it stands at its end. The rows stand a row's inset out into the gutter, so their words start under the heading; the hairline between two rows keeps to the column (the li's after). */
const ROW = 'flex min-h-14 min-w-0 items-center gap-3 rounded-md px-3 py-2.5 text-left';

type TicketRowProps = {
  ticket: AreteTicket;
  /** Its card is open in the drawer: the row stays lit while he reads. */
  open: boolean;
  /** Judge again is out on this ticket. */
  busy: boolean;
  /** The dispatcher's sentence for a Judge again it refused, or null. */
  refusal: string | null;
  /** A press on the row, with the row's node for the drawer to hang from. */
  onOpen: (node: HTMLElement) => void;
  onJudgeAgain: () => void;
};

/**
 * ONE TICKET OF HERS AS A LINE: its title, the project it is in and when she filed it, the first line of Athena's reasoning once
 * she has answered, and where it stands in a word at the row's end. The row opens its card in the board's drawer; a ticket no
 * board has taken yet is words and no press. Only a ticket Athena could not judge offers a press of its own, Judge again, which
 * stands beside the row at a desk and under it on a phone, and whose refusal is said under that row.
 *
 * A batch ticket also says how many lines it holds and how many of them Athena struck.
 *
 * A cut is meant only where a press opens the rest: in a row that opens its card the title, the line under it and the reasoning are
 * clamped and marked data-cut="intended"; a ticket with no card draws every word whole.
 *
 * Rendered by AreteStation, one for each ticket, newest first.
 */
export function TicketRow({ ticket, open, busy, refusal, onOpen, onJudgeAgain }: TicketRowProps) {
  const { t } = useAreteWords();
  const reasoning = reasoningOf(ticket, t);
  const lines = linesOf(ticket, t);
  /** The row is a press that opens its card: only there may its words be cut, the rest being one press away. */
  const opens = ticket.card !== null;
  const words = (
    <>
      <span className="min-w-0 flex-1">
        <span className={cn('text-sm font-medium text-foreground', opens ? 'line-clamp-2' : 'block break-words')} data-cut={opens ? 'intended' : undefined} title={opens ? ticket.title : undefined}>{ticket.title}</span>
        <span className={cn('mt-0.5 block text-xs text-muted-foreground', opens && 'truncate')} data-cut={opens ? 'intended' : undefined}>
          {t('arete.tickets.meta', { project: ticket.project, ago: formatRelativeTime(ticket.filed_at) })}
        </span>
        {lines !== null && <span className="mt-0.5 block text-xs text-muted-foreground" data-arete-lines="">{lines}</span>}
        {reasoning !== null && (
          <span className={cn('mt-1 text-xs text-foreground', opens ? 'line-clamp-2' : 'block break-words')} data-cut={opens ? 'intended' : undefined} data-arete-reasoning="">{reasoning}</span>
        )}
      </span>
      <Badge as="span" tone={STANDING_TONE[ticket.standing]} className="flex-none">
        {t('arete.tickets.standing.' + ticket.standing)}
      </Badge>
    </>
  );
  return (
    <li className="relative flex flex-wrap items-center gap-x-2 after:pointer-events-none after:absolute after:inset-x-3 after:bottom-0 after:h-px after:bg-border after:content-[''] last:after:hidden" data-arete-ticket={ticket.standing}>
      {ticket.card === null ? (
        <div className={cn(ROW, 'basis-full sm:flex-1 sm:basis-0')}>{words}</div>
      ) : (
        <button
          type="button"
          className={cn(ROW, 'basis-full hover:bg-muted sm:flex-1 sm:basis-0', open && 'bg-muted')}
          aria-expanded={open}
          data-ast-keeps-opening=""
          onClick={(event) => onOpen(event.currentTarget)}
        >
          {words}
        </button>
      )}
      {ticket.standing === 'unjudged' && (
        <Button
          variant="outline"
          size="sm"
          className="mb-2.5 ml-3 flex-none sm:mr-3 sm:mb-0 sm:ml-0 finger:h-11"
          busy={busy}
          aria-label={t('arete.tickets.judgeAgainLabel', { title: ticket.title })}
          onClick={onJudgeAgain}
          data-arete-act="judge"
        >
          {t('arete.tickets.judgeAgain')}
        </Button>
      )}
      {refusal !== null && (
        <div className="basis-full px-3 pb-2.5">
          <Banner tone="warn">{refusal}</Banner>
        </div>
      )}
    </li>
  );
}

type SuggestionRowProps = {
  suggestion: AreteSuggestion;
  /** The name of the project its folder is in. */
  project: string;
  open: boolean;
  onOpen: (node: HTMLElement) => void;
};

/**
 * ONE SUGGESTION AS A LINE: what she suggests, the project and how long ago. It says its priority only when it is high, the one
 * that asks for his call first. The row opens it in the board's own proposal, where Promote and Dismiss are.
 *
 * Rendered by AreteStation under Suggested features and Suggested epics.
 */
export function SuggestionRow({ suggestion, project, open, onOpen }: SuggestionRowProps) {
  const { t } = useAreteWords();
  return (
    <li className="relative after:pointer-events-none after:absolute after:inset-x-3 after:bottom-0 after:h-px after:bg-border after:content-[''] last:after:hidden" data-arete-suggestion={suggestion.kind}>
      <button
        type="button"
        className={cn(ROW, 'w-full hover:bg-muted', open && 'bg-muted')}
        aria-expanded={open}
        data-ast-keeps-opening=""
        onClick={(event) => onOpen(event.currentTarget)}
      >
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-sm font-medium text-foreground" data-cut="intended" title={suggestion.title}>{suggestion.title}</span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground" data-cut="intended">
            {t('arete.suggested.meta', { project, ago: formatRelativeTime(suggestion.proposed_at) })}
          </span>
        </span>
        {suggestion.priority === 'high' && (
          <Badge as="span" tone="warn" className="flex-none">{t('kanban.priority.high')}</Badge>
        )}
      </button>
    </li>
  );
}

/**
 * ONE ENTRY OF THE LIST SHE WORKS: what costs this machine, its CPU over the list's window, how often it runs and the repo it
 * lives in, and where it stands at the row's end: hers to study, studied and sound, become a ticket, or in a repo she does not
 * scout. Once she has studied it, when and the first line of what she found. Words, no press, so its name wraps whole.
 *
 * Rendered by AreteStation, one for each entry at the top of the list her newest run worked, most expensive first.
 */
export function ExpenseRow({ entry }: { entry: AreteExpenseEntry }) {
  const { t, i18n } = useAreteWords();
  return (
    <li className="border-b border-border py-2.5 last:border-b-0" data-arete-expense={entry.standing}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 text-sm font-medium break-words text-foreground">{entry.title}</span>
        <span className="flex-none text-xs text-muted-foreground">{t('arete.expense.standing.' + entry.standing)}</span>
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground">{expenseLine(entry, t, i18n.language)}</p>
      {entry.why !== null && entry.studied_at !== null && (
        <p className="mt-0.5 text-xs text-muted-foreground" data-arete-studied="">{t('arete.expense.studied', { ago: formatRelativeTime(entry.studied_at), why: entry.why })}</p>
      )}
    </li>
  );
}

/**
 * WHERE SHE LEFT OFF IN ONE PROJECT: its name and the pass she is on, how far through it she is (covered of total, skipped, not
 * reached) and how many of its files a finder flagged for her to check, and when she last marked a file, with that file's whole
 * path on a line of its own. A project she has not started says so in one line. Words, no press, so its name wraps whole.
 *
 * Rendered by AreteSweep's SweepGround, one for each project she sweeps, in her order.
 */
export function GroundRow({ ground }: { ground: AreteGround }) {
  const { t, i18n } = useAreteWords();
  const line = groundLine(ground, t, i18n.language);
  const flagged = ground.flagged ?? 0;
  return (
    <li className="border-b border-border py-2.5 last:border-b-0" data-arete-ground={line === null ? 'unstarted' : 'started'}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 text-sm font-medium break-words text-foreground">{ground.project}</span>
        {line !== null && <span className="flex-none text-xs text-muted-foreground">{t('arete.ground.pass', { pass: ground.pass })}</span>}
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {line ?? t('arete.ground.never')}
        {line !== null && flagged > 0 && <span data-arete-flagged="">{' · ' + t('arete.ground.flagged', { n: flagged.toLocaleString(i18n.language) })}</span>}
      </p>
      {ground.last_unit !== null && (
        <div className="mt-0.5 text-xs text-muted-foreground" data-arete-last="">
          <p>{ground.last_marked_at === null ? t('arete.ground.last') : t('arete.ground.lastAgo', { ago: formatRelativeTime(ground.last_marked_at) })}</p>
          {/* The whole path, wrapped where it must: the file's name is the end of it and is never cut. */}
          <p className="font-mono break-all">{ground.last_unit}</p>
        </div>
      )}
    </li>
  );
}
