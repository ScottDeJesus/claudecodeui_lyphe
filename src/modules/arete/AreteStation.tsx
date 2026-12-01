import { Play, Settings, Square } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import { AreteOpenings } from '@/modules/arete/AreteOpenings';
import { ExpenseRow, SuggestionRow, TicketRow } from '@/modules/arete/AreteRows';
import { AreteSettingsSheet } from '@/modules/arete/AreteSettingsSheet';
import type { AreteSettingsSheetProps } from '@/modules/arete/AreteSettingsSheet';
import { SweepGround, SweepRemoved } from '@/modules/arete/AreteSweep';
import type { AreteLiveRead } from '@/modules/arete/hooks/useArete';
import { useAreteLaunch } from '@/modules/arete/hooks/useAreteLaunch';
import { useAreteWrites } from '@/modules/arete/hooks/useAreteWrites';
import { AreteLineContext, useAreteWords } from '@/modules/arete/areteLine';
import { LINE_GROUND, projectNameOf, totalOf } from '@/modules/arete/areteModel';
import type { AreteOpen } from '@/modules/arete/areteModel';
import { headLine, scheduleLine } from '@/modules/arete/areteWords';
import type { KanbanCardTarget } from '@/modules/kanban';
import { useProjectEffectsState } from '@/modules/project-workspace';
import type { AreteLineName, AreteSuggestion } from '@/shared/arete-types';
import { HEAD_PRESS, SCREEN_FRAME } from '@/shared/constants';
import { HeadTools } from '@/shared/context/HeadToolsContext';
import { AsleepMark, Banner, Button, EmptyState, Readout, Rule, ScrollArea, SignalLoop, Spinner } from '@/shared/ui';
import { cn, formatRelativeTime } from '@/shared/utils';

/**
 * Go and Stop in the head: a press tall at a desk; under a finger the head's own 28 px, caught at 44 by an area grown 8 px past
 * its box as every head press is, and still wearing its word, because the page's sentences name it ("Go sends her out now").
 */
const HEAD_GO_PRESS = "relative h-9 flex-none finger:h-7 finger:px-2.5 finger:before:absolute finger:before:-inset-2 finger:before:content-['']";

/**
 * ARETE'S STATION, the R&D place's second face: what she found that could be better, and what Athena decided about each.
 *
 * THE HEAD HOLDS HER PRESSES (HeadTools): Go, the page's one filled press, with Stop standing in its place while a run is out,
 * and the settings. Under it one line says where she is, the first that holds: out now (the project, the minutes left, the
 * tickets filed), no project switched on, never gone out, or her last run and why it closed; beside it, when she next goes out
 * by herself.
 *
 * THE ANSWER IS THREE NUMBERS: Waiting for Athena, the large one, then To do and Won't do. They are calm on purpose. Won't do is
 * a decision and is never red; the one thing that asks for him is a ticket Athena could not judge, which turns the tickets'
 * heading warm and offers Judge again on its own row.
 *
 * THEN, TOP TO BOTTOM: the way to her board; her tickets newest first, each with where it stands in a word and the first line of
 * Athena's reasoning, a row opening its card in the board's drawer; Suggested features and Suggested epics, a row opening the
 * board's own proposal; and what her line works. On Optimizations (line arete, the default) that is the list of what costs the
 * most. On Housekeeping it is Where she left off, one row a project, then what a run removed without a card, run by run with
 * Bring back on each file, last because it is the long one. At a desk the tickets take the wide column and the rest stand beside them; on a phone it is one
 * column in that order. Either line is drawn in its own words (areteLine).
 *
 * EVERY STATE IS A SCREEN: not read yet, not answering (its sentence and Try again), read but out of touch (the last picture
 * under a line saying how old it is), and nothing yet (the line says she has not gone out and the tickets say what lands there).
 *
 * Rendered by the rnd module's RndPlace, above the place's foot.
 */
export function AreteStation({ live, line = 'arete' }: { live: AreteLiveRead; line?: AreteLineName }) {
  return <AreteLineContext.Provider value={line}><AreteFace live={live} /></AreteLineContext.Provider>;
}

/** The station's one screen, in the words of the line AreteStation names. */
function AreteFace({ live }: { live: AreteLiveRead }) {
  const { t, i18n, line } = useAreteWords();
  // What a run of this line works: the expense list, or the file sweep.
  const works = LINE_GROUND[line];
  const headingId = useId();
  // The line's one read: Arete's held by RndPlace (the foot counts from the same picture), Housekeeping's by HousekeepingStation.
  const { read, refresh } = live;
  // The line's own doors: api.arete, or api.housekeeping on the Housekeeping face.
  const writes = useAreteWrites(refresh, line);
  const { busy, refusal } = writes;
  // The line's two launch rows (the sheet's LAUNCH_KINDS).
  const { launch, launchFailure, save: saveLaunch } = useAreteLaunch(line);
  const { setActiveTab } = useProjectEffectsState();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [open, setOpen] = useState<AreteOpen | null>(null);
  // The row last pressed: what its Opening hangs from.
  const openedFrom = useRef<HTMLElement | null>(null);
  const anchor = () => {
    const box = openedFrom.current?.getBoundingClientRect();
    return box === undefined ? null : { x: box.right, y: box.top + box.height / 2 };
  };

  const openFrom = (kind: AreteOpen['kind'], id: number) => (node: HTMLElement) => {
    openedFrom.current = node;
    setOpen((before) => (before !== null && before.kind === kind && before.id === id ? null : { kind, id }));
  };
  // The picture as last drawn, or null while none is: a press that needs her board or a ticket waits for it.
  const drawn = read.status === 'ready' ? read.picture : null;
  const areteBoard = drawn === null ? null : drawn.board;
  const openTicket = drawn === null || open === null || open.kind !== 'ticket' ? undefined : drawn.tickets.items.find((each) => each.id === open.id);
  // A ticket her board has not taken yet has no card to open.
  const openCard: KanbanCardTarget | null = openTicket === undefined || openTicket.board === null || openTicket.card === null ? null : { boardId: openTicket.board, cardId: openTicket.card };
  const onRetry = () => {
    void refresh();
  };
  const onGo = () => writes.go();
  const onStop = () => writes.stop();
  const onDismissRefusal = () => writes.dismiss();
  // As Cerberus's board opens: selected on the kanban tab, then the tab is turned to.
  const onOpenBoard = () => {
    if (areteBoard !== null) writes.openBoard(areteBoard.id, () => setActiveTab('kanban'));
  };
  const onJudgeAgain = (ticket: number) => writes.judge(ticket);
  const onSchedule: AreteSettingsSheetProps['onSchedule'] = (change) => writes.settings('schedule', change);
  const onMinutes: AreteSettingsSheetProps['onMinutes'] = (minutes) => writes.settings('minutes', { minutes });
  const onTickets: AreteSettingsSheetProps['onTickets'] = (tickets) => writes.settings('tickets', { tickets });
  const onJudges: AreteSettingsSheetProps['onJudges'] = (judges) => writes.settings('judges', { judges });
  const onLaunch: AreteSettingsSheetProps['onLaunch'] = (kind, slot, next) => writes.saveLaunch(() => saveLaunch(kind, slot, next));
  const onAutonomy: AreteSettingsSheetProps['onAutonomy'] = (next) => {
    if (areteBoard !== null) writes.autonomy(areteBoard.id, next);
  };
  // Every switch and every move hands the whole order: one PUT of it.
  const onProjects: AreteSettingsSheetProps['onProjects'] = (projects) => writes.settings('projects', { projects });
  // Every add and every removal hands the whole list: one PUT of it, its refusal held where that list is.
  const onInclude: AreteSettingsSheetProps['onInclude'] = (include) => writes.settings('include', { include });
  const onExclude: AreteSettingsSheetProps['onExclude'] = (exclude) => writes.settings('exclude', { exclude });
  // Bring back on one removal: the line's restore door, then the read; the press out and its refusal, by the removal's id.
  const onRestore = (removal: number) => writes.restore(removal);
  const { restoring, restoreRefusal } = writes;

  if (read.status === 'loading') {
    return (
      <div className="grid h-full place-items-center p-4" data-arete-station="loading">
        <Spinner label={t('arete.loading')} />
      </div>
    );
  }
  if (read.status === 'unreachable') {
    return (
      <div className="flex h-full items-center justify-center p-4" data-arete-station="unreachable">
        <EmptyState icon={AsleepMark} title={t('arete.unreachable.title')} message={read.sentence} actionLabel={t('arete.retry')} onAction={onRetry} />
      </div>
    );
  }

  const { picture, failure } = read;
  const { standing, items } = picture.tickets;
  const { features, epics } = picture.suggestions;
  const out = picture.run.out;
  const hasProject = picture.settings.projects.some((project) => project.scouts);
  const headRefusal = refusal !== null && refusal.where === 'head' ? refusal.sentence : null;
  // Nothing filed, nothing to measure against: the zero stands alone.
  const waitingNote = totalOf(standing) === 0 ? undefined : [t('arete.counts.ofFiled', { count: totalOf(standing) }), standing.judging > 0 ? t('arete.counts.judging', { count: standing.judging }) : null].filter((part) => part !== null).join(' · ');
  const openSuggestion = open !== null && open.kind === 'suggestion' ? ([...features, ...epics].find((each) => each.id === open.id) ?? null) : null;
  const isOpen = (kind: AreteOpen['kind'], id: number) => open !== null && open.kind === kind && open.id === id;

  const suggested = (id: 'features' | 'epics', rows: AreteSuggestion[]) => rows.length > 0 && (
    <section aria-labelledby={headingId + id} data-arete-suggested={id}>
      <Rule id={headingId + id} level={2} end={rows.length} endTone={rows.some((row) => row.priority === 'high') ? 'warn' : undefined}>{t('arete.suggested.' + id)}</Rule>
      <ul className="-mx-3">
        {rows.map((row) => (
          <SuggestionRow key={row.id} suggestion={row} project={projectNameOf(row.path, picture.settings.projects)} open={isOpen('suggestion', row.id)} onOpen={openFrom('suggestion', row.id)} />
        ))}
      </ul>
    </section>
  );

  return (
    <div className="relative flex h-full min-h-0 flex-col" data-arete-station={failure === null ? 'ready' : 'stale'} data-arete-line={line}>
      <HeadTools>
        {out === null ? (
          <Button size="sm" className={HEAD_GO_PRESS} busy={busy !== null && busy.where === 'head'} disabled={!hasProject} onClick={onGo} title={t('arete.goTitle')} data-arete-act="go">
            <Play aria-hidden="true" />
            <span>{t('arete.go')}</span>
          </Button>
        ) : (
          <Button variant="outline" size="sm" className={HEAD_GO_PRESS} busy={busy !== null && busy.where === 'head'} onClick={onStop} title={t('arete.stopTitle')} data-arete-act="stop">
            <Square aria-hidden="true" />
            <span>{t('arete.stop')}</span>
          </Button>
        )}
        <Button variant="outline" size="icon" className={HEAD_PRESS} aria-label={t('arete.settingsOpen')} title={t('arete.settingsOpen')} onClick={() => setSheetOpen(true)} data-arete-settings="">
          <Settings aria-hidden="true" />
        </Button>
      </HeadTools>

      <header className={cn(SCREEN_FRAME, 'flex flex-none flex-col gap-0.5 pt-2 lg:flex-row lg:items-baseline lg:justify-between lg:gap-8 finger:pt-4')}>
        <p className="flex min-w-0 items-start gap-2 text-sm text-muted-foreground" data-arete-run={out === null ? 'in' : 'out'}>
          {out !== null && <span className="mt-1 flex-none" data-arete-loop=""><SignalLoop state="working" signal="secondary" /></span>}
          <span className="min-w-0">{headLine(picture, t)}</span>
        </p>
        <p className="text-xs text-muted-foreground lg:flex-none">{scheduleLine(picture.settings.schedule, t, i18n.language)}</p>
      </header>

      {(failure !== null || headRefusal !== null) && (
        <div className={cn(SCREEN_FRAME, 'flex flex-none flex-col gap-2 pt-3')}>
          {failure !== null && (
            <Banner tone="warn" action={<Button variant="outline" size="sm" className="finger:h-11" onClick={onRetry}>{t('arete.retry')}</Button>}>
              {t('arete.stale', { ago: formatRelativeTime(picture.generated_at), sentence: failure })}
            </Banner>
          )}
          {headRefusal !== null && <Banner tone="warn" onClose={onDismissRefusal}>{headRefusal}</Banner>}
        </div>
      )}

      {/* A clear band between the head (or the banner under it) and the scroller, so a row passing under the head's line is never
          read as part of it. The band is taken out of the content's own top padding: the page at rest stands where it stood. */}
      <ScrollArea className="mt-3 min-h-0 flex-1">
        <div data-arete-scroller="" className={cn(SCREEN_FRAME, 'flex flex-col gap-8 pt-2 pb-10')}>
          <section aria-label={t('arete.counts.label')} className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
            {/* On a phone the one large number takes the first line, and the other two share the second. */}
            <div className="grid grid-cols-2 gap-x-10 gap-y-4 sm:flex sm:items-start sm:gap-x-12" data-arete-counts="">
              <div className="col-span-2">
                <Readout label={t('arete.counts.waiting')} value={standing.awaiting + standing.judging} size="lg" note={waitingNote} unknownLabel={t('arete.counts.unknown')} />
              </div>
              <Readout label={t('arete.counts.todo')} value={standing.todo} note={standing.by_hand > 0 ? t('arete.counts.byHand', { count: standing.by_hand }) : undefined} unknownLabel={t('arete.counts.unknown')} />
              <Readout label={t('arete.counts.wontDo')} value={standing.wont_do} unknownLabel={t('arete.counts.unknown')} />
            </div>
            {picture.board !== null && (
              <Button variant="outline" size="sm" className="finger:h-11" onClick={onOpenBoard} data-arete-act="board">
                {t('arete.openBoard')}
              </Button>
            )}
          </section>

          <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start lg:gap-x-12">
            <section aria-labelledby={headingId + 'tickets'} data-arete-tickets="">
              <Rule
                id={headingId + 'tickets'}
                level={2}
                end={standing.unjudged > 0 ? t('arete.tickets.unjudged', { count: standing.unjudged }) : totalOf(standing)}
                endTone={standing.unjudged > 0 ? 'warn' : undefined}
              >
                {t('arete.tickets.title')}
              </Rule>
              {items.length === 0 ? (
                <div className="py-6">
                  <EmptyState size="sm" title={t('arete.tickets.empty.title')} message={t('arete.tickets.empty.message')} />
                </div>
              ) : (
                <ul className="-mx-3">
                  {items.map((ticket) => (
                    <TicketRow
                      key={ticket.id}
                      ticket={ticket}
                      open={isOpen('ticket', ticket.id)}
                      busy={busy !== null && busy.where === 'ticket' && busy.ticket === ticket.id}
                      refusal={refusal !== null && refusal.where === 'ticket' && refusal.ticket === ticket.id ? refusal.sentence : null}
                      onOpen={openFrom('ticket', ticket.id)}
                      onJudgeAgain={() => onJudgeAgain(ticket.id)}
                    />
                  ))}
                </ul>
              )}
            </section>

            <div className="flex min-w-0 flex-col gap-8">
              {suggested('features', features)}
              {suggested('epics', epics)}
              {(picture.expense !== null || works === 'list') && (
                <section aria-labelledby={headingId + 'expense'} data-arete-expense-list="">
                  <Rule id={headingId + 'expense'} level={2} end={picture.expense === null ? undefined : t('arete.expense.end', { studied: picture.expense.studied, total: picture.expense.total })}>
                    {t('arete.expense.title')}
                  </Rule>
                  {picture.expense === null ? (
                    <p className="py-2.5 text-xs text-muted-foreground">{t('arete.expense.empty')}</p>
                  ) : (
                    <>
                      <p className="pt-1 text-xs text-muted-foreground">{t('arete.expense.measured', { ago: formatRelativeTime(picture.expense.measured_at), days: picture.expense.window_days })}</p>
                      <ul>{picture.expense.entries.map((entry) => <ExpenseRow key={entry.key} entry={entry} />)}</ul>
                    </>
                  )}
                </section>
              )}
              {works === 'pass' && <SweepGround headingId={headingId + 'ground'} ground={picture.ground} />}
              {picture.removed !== undefined && (
                <SweepRemoved headingId={headingId + 'removed'} removed={picture.removed} run={picture.run} restoring={restoring} refusal={restoreRefusal} onRestore={onRestore} />
              )}
            </div>
          </div>
        </div>
      </ScrollArea>

      <AreteOpenings card={openCard} suggested={openSuggestion} board={picture.board} anchor={anchor} onClose={() => setOpen(null)} />

      <AreteSettingsSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        settings={picture.settings}
        board={picture.board}
        launch={launch}
        launchFailure={launchFailure}
        busy={busy}
        refusal={refusal}
        onDismissRefusal={onDismissRefusal}
        onSchedule={onSchedule}
        onMinutes={onMinutes}
        onTickets={onTickets}
        onJudges={onJudges}
        onLaunch={onLaunch}
        onAutonomy={onAutonomy}
        onProjects={onProjects}
        onInclude={onInclude}
        onExclude={onExclude}
      />
    </div>
  );
}
