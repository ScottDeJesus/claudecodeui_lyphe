import { useCallback, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { fixSections, problemId } from '@/modules/cerberus/fixes/fixModel';
import type { FixSectionId } from '@/modules/cerberus/fixes/fixModel';
import { FixOpenings } from '@/modules/cerberus/fixes/FixOpenings';
import { FixProblemRow } from '@/modules/cerberus/fixes/FixProblemRow';
import { useFixActions } from '@/modules/cerberus/fixes/useFixActions';
import { useFixSweep } from '@/modules/cerberus/fixes/useFixSweep';
import { useCerberusFix } from '@/modules/cerberus/hooks/useCerberusFix';
import type { CerberusFixProblem } from '@/shared/cerberus-types';
import { UnreachableBanner } from '@/modules/cerberus/UnreachableBanner';
import type { AstrolabePoint, CerberusSheetTarget } from '@/shared/types';
import { Button, Readout, Rule, Slider, Switch } from '@/shared/ui';

/** The page's frame: the Catalog's own, so the two faces stand in one column. */
const FRAME = 'flex max-w-[1180px] flex-col gap-5 px-[clamp(16px,4cqi,32px)] pb-7 pt-5';

/** The three counts of the head, in the order they matter to a person. */
const COUNTS = ['waiting', 'notWorked', 'fixing'] as const satisfies readonly FixSectionId[];

/** The lane's width: the first stop and the last. */
const FIXERS_MIN = 1;
const FIXERS_MAX = 4;

/** The head's row of counts and the band of the two settings: one spelling each, so the loading shapes hold the room the read fills. */
const COUNTS_ROW = 'flex flex-wrap items-end gap-x-10 gap-y-3 max-sm:[&>*:first-child]:basis-full';
const CONTROLS = 'grid gap-x-12 gap-y-6 border-y border-border py-5 md:grid-cols-2';

/** A section's figure takes a tone where what it counts is owed (a person's move) or finished. */
const END_TONE: Partial<Record<FixSectionId, 'warn' | 'positive'>> = { waiting: 'warn', notWorked: 'warn', fixed: 'positive' };

/** Which row's ticket or proposal is open, by its problem's key. */
type Open = { kind: 'card' | 'proposal'; id: string };

/** The rows' shapes, shimmering, while the first read is out. */
function ReadingRows({ label }: { label: string }) {
  return (
    <ul aria-busy="true" aria-label={label}>
      {[0, 1, 2].map((row) => (
        <li key={row} className="flex flex-col gap-3 border-t border-border py-4 first:border-t-0 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_17rem] md:gap-x-6">
          <div className="flex flex-col gap-1.5">
            <div className="vv-skeleton h-[18px] w-3/5" />
            <div className="vv-skeleton h-3 w-2/5" />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="vv-skeleton h-3.5 w-2/5" />
            <div className="vv-skeleton h-3 w-4/5" />
          </div>
          <div className="vv-skeleton h-9 w-26 md:justify-self-end" />
        </li>
      ))}
    </ul>
  );
}

/**
 * FIXES: what Cerberus is doing about every red check, and what waits for a person. The Cerberus tab's third face, beside the
 * Catalog.
 *
 * THE HEAD ANSWERS FIRST: how many wait for you (the page's one large number), how many nobody is working, how many are being
 * fixed, each the kit's Readout. Beside them, the way to Cerberus's board on the Bugs view.
 *
 * THEN THE TWO THINGS A PERSON SETS: "Fix on its own" (the Autonomy of Cerberus's board, said in a sentence for each side) and
 * "Fixers at once" (the lane's width, 1 to 4, on the kit's Slider, drawn as it is moved and saved when the knob is let go), each
 * with what it does under it.
 *
 * THEN THE PROBLEMS, IN THE ORDER A PERSON IS NEEDED: Waiting for you, Not being worked, Being fixed, Waiting its turn, Being
 * diagnosed, Fixed lately. A section with nothing in it is not drawn. Each row is a FixProblemRow.
 *
 * ITS STATES: the shapes of the head, the two settings and three rows, shimmering, until the first read answers; "Cerberus can't be reached" with Try again when it failed; one
 * sentence when nothing is red and nothing waits. The two settings are drawn only once they are read (until then their room is
 * held by a shape): a switch that guesses is worse than none.
 *
 * A row's ticket and a suggested feature open in the bug board's own pieces (FixOpenings), drawn in Cerberus's room, which this
 * face finds by its mark (data-cerberus-room), so an Opening stands in the screen's room and not in the scrolled list.
 *
 * For the cerberus module's CerberusPanel, which draws it as the Fixes face.
 */
export function FixesView({ onOpenSheet }: { onOpenSheet: (target: CerberusSheetTarget) => void }) {
  const { t } = useTranslation();
  const headingId = useId();
  const [open, setOpen] = useState<Open | null>(null);
  // The press the open thing hangs from, and takes focus back to when it folds.
  const fromRef = useRef<HTMLElement | null>(null);
  const [room, setRoom] = useState<HTMLElement | null>(null);
  const rootRef = useCallback((element: HTMLDivElement | null) => {
    setRoom(element === null ? null : element.closest<HTMLElement>('[data-cerberus-room]'));
  }, []);
  const anchor = useCallback((): AstrolabePoint | null => {
    const box = fromRef.current?.getBoundingClientRect();
    return box === undefined ? null : { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }, []);

  // The read of GET /api/cerberus/fix, read again on the cerberus_changed hint and on the dispatcher_state frame (hooks/useCerberusFix).
  const { reading, refresh } = useCerberusFix();
  const onRetry = () => {
    void refresh();
  };
  // Every press of the page and what it holds while one is out (useFixActions), each through the door that already owns it.
  const actions = useFixActions({ view: reading.status === 'ready' ? reading.view : null, refresh, onOpenSheet });
  // POST /api/cerberus/fix/sweep: every check not passing (failing and warn) with no fix yet, taken up at one press.
  const { sweeping, onSweep } = useFixSweep({ refresh });
  const sweepNoneId = useId();
  // The catalog's entries by id: an automation's row reads its name, its own switch and whether a run of it is out.
  const { entries } = actions;
  // The row whose press is out, by its problem's key.
  const { busyRow } = actions;
  // Each row's last refusal, as the server said it.
  const { refusals } = actions;
  // The number the knob is held at, or null once it is let go. While it is held, the knob, its valueText and the figure beside the
  // caption all read it over the lane's own width; onFixersMove is what sets it.
  const { fixersHeld } = actions;

  // The Autonomy of Cerberus's board, through the kanban board's own PATCH.
  const { onAutonomy } = actions;
  // The number to draw while the knob is held.
  const { onFixersMove } = actions;
  // The knob let go: PUT /api/kanban-dispatch/settings, diagnosedWidth.
  const { onFixers } = actions;
  // The Bugs view, on Cerberus's board.
  const { onOpenBoard } = actions;
  // The check's sheet, at its Diagnosis panel ("Run it once", "Add to catalog").
  const { onOpenDiagnosis } = actions;
  // POST /api/cerberus/catalog/:id/run.
  const { onRun } = actions;
  // PUT /api/cerberus/catalog/:id/auto.
  const { onAuto } = actions;
  // POST /api/cerberus/fix/:node/:service/:check/restart.
  const { onRestart } = actions;
  // POST /api/cerberus/fix/:node/:service/:check/close.
  const { onCloseTicket } = actions;

  const openFrom = (kind: Open['kind']) => (problem: CerberusFixProblem, from: HTMLElement) => {
    fromRef.current = from;
    setOpen({ kind, id: problemId(problem) });
  };
  const close = () => {
    setOpen(null);
    fromRef.current?.focus();
  };

  if (reading.status === 'failed') {
    return (
      <div className={FRAME} data-cerberus-fixes="failed">
        <h2 className="text-[22px] leading-7 font-light">{t('cerberus.fixes.title')}</h2>
        <div className="border-y border-border py-4">
          <UnreachableBanner onRetry={onRetry} />
        </div>
      </div>
    );
  }
  if (reading.status === 'loading') {
    return (
      <div className={FRAME} data-cerberus-fixes="loading">
        {/* The head's and the settings' shapes, in the ready face's own rows, so the first rows do not drop when the read answers. */}
        <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
          <div className="flex min-w-0 flex-col gap-3">
            <h2 className="text-[22px] leading-7 font-light">{t('cerberus.fixes.title')}</h2>
            <div className={COUNTS_ROW} aria-hidden="true">
              <div><div className="vv-skeleton h-[58px] w-28" /></div>
              <div><div className="vv-skeleton h-10 w-32" /></div>
              <div><div className="vv-skeleton h-10 w-24" /></div>
            </div>
          </div>
          <div className="vv-skeleton h-9 w-[168px] finger:h-11" aria-hidden="true" />
        </header>
        <div className={CONTROLS} aria-hidden="true">
          <div className="vv-skeleton h-[42px] w-4/5" />
          <div className="vv-skeleton h-[88px] w-full" />
        </div>
        <ReadingRows label={t('cerberus.fixes.loading')} />
      </div>
    );
  }

  const { view } = reading;
  const fixers = fixersHeld ?? view.fixers;
  const sections = fixSections(view);
  const count = (id: FixSectionId) => sections.find((section) => section.id === id)?.problems.length ?? 0;
  const opened = open === null ? null : ([...view.problems, ...view.fixedLately].find((problem) => problemId(problem) === open.id) ?? null);

  return (
    <div ref={rootRef} className={FRAME} data-cerberus-fixes="ready">
      <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
        <div className="flex min-w-0 flex-col gap-3">
          <h2 id={headingId} className="text-[22px] leading-7 font-light">{t('cerberus.fixes.title')}</h2>
          {/* On a phone the one large number takes the first line, and the other two share the second. */}
          <div className={COUNTS_ROW} data-fix-counts="">
            {COUNTS.map((id) => (
              <Readout
                key={id}
                label={t('cerberus.fixes.count.' + id)}
                value={count(id)}
                size={id === 'waiting' ? 'lg' : 'md'}
                tone={id !== 'fixing' && count(id) > 0 ? 'warn' : undefined}
                unknownLabel={t('cerberus.fixes.count.unknown')}
              />
            ))}
          </div>
        </div>
        <Button variant="outline" size="sm" className="finger:h-11" onClick={onOpenBoard}>
          {t('cerberus.fixes.openBoard')}
        </Button>
      </header>

      <section aria-label={t('cerberus.fixes.controls')} className={CONTROLS} data-fix-controls="">
        {/* A label, as a row's "Run it on its own" is: a press on the words is a press on the switch. */}
        <label className="flex min-w-0 items-start gap-3">
          <Switch checked={view.board.autonomy} onChange={onAutonomy} label={t('cerberus.fixes.auto.label')} />
          <span className="min-w-0">
            <span className="block text-[14px] font-medium">{t('cerberus.fixes.auto.label')}</span>
            <span className="block text-[12.5px] text-pretty text-muted-foreground">{t(view.board.autonomy ? 'cerberus.fixes.auto.on' : 'cerberus.fixes.auto.off')}</span>
          </span>
        </label>
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-[14px] font-medium">{t('cerberus.fixes.fixers.label')}</p>
            <span className="font-mono text-sm font-medium text-foreground tabular-nums" aria-hidden="true">{fixers}</span>
          </div>
          <Slider
            value={fixers}
            min={FIXERS_MIN}
            max={FIXERS_MAX}
            label={t('cerberus.fixes.fixers.label')}
            valueText={t('cerberus.fixes.fixers.value', { count: fixers })}
            onChange={onFixersMove}
            onCommit={onFixers}
          />
          <p className="text-[12.5px] text-pretty text-muted-foreground">{t('cerberus.fixes.fixers.helper')}</p>
        </div>
        <div className="flex min-w-0 flex-col items-start gap-2" data-fix-sweep="">
          <p className="text-[14px] font-medium">{t('cerberus.fixes.sweep.label')}</p>
          <p className="text-[12.5px] text-pretty text-muted-foreground">{t('cerberus.fixes.sweep.helper')}</p>
          <Button variant="outline" size="sm" className="finger:h-11" onClick={onSweep} disabled={sweeping || view.sweepable === 0} aria-describedby={view.sweepable === 0 ? sweepNoneId : undefined}>
            {sweeping ? t('cerberus.fixes.sweep.sweeping') : t('cerberus.fixes.sweep.press', { count: view.sweepable })}
          </Button>
          {view.sweepable === 0 && !sweeping && <p id={sweepNoneId} className="text-[12.5px] text-pretty text-muted-foreground">{t('cerberus.fixes.sweep.none')}</p>}
        </div>
      </section>

      {sections.length === 0 && <p className="text-[13.5px] text-muted-foreground">{t('cerberus.fixes.empty')}</p>}
      {sections.map((section) => (
        <section key={section.id} aria-labelledby={headingId + '-' + section.id} data-fix-section={section.id}>
          <Rule id={headingId + '-' + section.id} end={section.problems.length} endTone={END_TONE[section.id]}>
            {t('cerberus.fixes.section.' + section.id)}
          </Rule>
          <ul>
            {section.problems.map((problem) => (
              <FixProblemRow
                key={problemId(problem)}
                problem={problem}
                entry={problem.entryId === null ? null : (entries.get(problem.entryId) ?? null)}
                busy={busyRow === problemId(problem)}
                refusal={refusals.get(problemId(problem)) ?? null}
                onOpenTicket={openFrom('card')}
                onOpenProposal={openFrom('proposal')}
                onOpenDiagnosis={onOpenDiagnosis}
                onRun={onRun}
                onAuto={onAuto}
                onRestart={onRestart}
                onCloseTicket={onCloseTicket}
              />
            ))}
          </ul>
        </section>
      ))}

      {room !== null && createPortal(
        <FixOpenings
          card={open !== null && open.kind === 'card' ? opened : null}
          suggested={open !== null && open.kind === 'proposal' ? opened : null}
          board={view.board}
          anchor={anchor}
          onClose={close}
        />,
        room,
      )}
    </div>
  );
}
