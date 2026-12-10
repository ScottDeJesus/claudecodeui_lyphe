import { Minus, TrendingDown, TrendingUp } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useId } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { ProvingBadge } from '@/modules/proving-views/ProvingBadge';
import type { CohortFigures, ComparedFigure, ScoreboardTest } from '@/modules/proving-views/shadow-scoreboard/scoreboardShapes';
import type { Tone } from '@/shared/types';
import { Button, Card, CardFoldBody, Collapsible, FoldChevron, Readout } from '@/shared/ui';

type SideViewProps = {
  /** The line over the title saying this is not the score at the top, and what it is drawn over ("Side view · all time · …"). */
  caption: string;
  title: string;
  /** The engine's own sentence about the view, under the title; an empty one draws nothing. */
  note: string;
  /** The engine's caveat, drawn last in the full ink behind a hairline: part of the result, never small print. */
  caveat?: string | null;
  children?: ReactNode;
};

/**
 * A SIDE VIEW of the Shadow scoreboard: one framed card for a second way of scoring the machine. The frame is the point: the
 * score at the top stands open on the page, and each side view is set apart in the kit's `Card` under a caption that says it is
 * not that score, so a figure in here is never mistaken for it.
 *
 * Used by the proving-views module's `ScoreboardSideViews` and `ScoreboardCohorts`.
 */
export function SideView({ caption, title, note, caveat, children }: SideViewProps) {
  const headingId = useId();
  return (
    <Card role="region" aria-labelledby={headingId} className="@container flex min-w-0 flex-col gap-3 p-4 @min-[34rem]:p-5" data-scoreboard="side-view">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase">{caption}</p>
        <h3 id={headingId} className="text-[15px] leading-snug font-semibold text-foreground">{title}</h3>
      </div>
      {note !== '' && <p className="text-[13px] leading-relaxed text-muted-foreground">{note}</p>}
      {children}
      {caveat !== undefined && caveat !== null && caveat !== '' && (
        <p className="border-l-2 border-border pl-3 text-[13px] leading-relaxed text-foreground" data-scoreboard="caveat">{caveat}</p>
      )}
    </Card>
  );
}

/** Which way a figure moved, as a glyph: the direction is read without the colour, and without the sign. */
const DELTA_ICON: Partial<Record<Tone, LucideIcon>> = { positive: TrendingUp, warn: TrendingDown, neutral: Minus };

type CompareTableProps = {
  rows: ComparedFigure[];
  /** What each column measures against ("At the estimate date", "With 7 more days of measurements"): each figure's own label. */
  baseLabel: string;
  otherLabel: string;
  /** What passing each test means on this card's yardstick, under the test's name. */
  subs: Record<ScoreboardTest, string>;
};

/**
 * THE THREE TESTS ON TWO YARDSTICKS: a row a test, its name and meaning first, then the kit's `Readout` for each yardstick,
 * the two figures on one baseline however their labels wrap, and under the second how it moved in percentage points, as the
 * face's badge with a glyph for the direction. In a narrow card the name stands over the two figures; in a wide one the
 * three share a line.
 *
 * Used by the proving-views module's `ScoreboardSideViews` and `ScoreboardCohorts`.
 */
export function CompareTable({ rows, baseLabel, otherLabel, subs }: CompareTableProps) {
  const { t } = useTranslation();
  const unknown = t('cerberus.provingViews.shadowScoreboard.unknown');
  return (
    <ul className="m-0 flex list-none flex-col divide-y divide-border border-y border-border p-0">
      {rows.map((row) => (
        <li key={row.test} className="grid min-w-0 grid-cols-2 items-end gap-x-6 gap-y-2 py-3 @min-[30rem]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <div className="col-span-2 flex min-w-0 flex-col self-start @min-[30rem]:col-span-1">
            <span className="text-sm font-semibold text-foreground">{t('cerberus.provingViews.shadowScoreboard.side.tests.' + row.test)}</span>
            <span className="text-xs leading-snug text-muted-foreground">{subs[row.test]}</span>
          </div>
          <Readout label={baseLabel} value={row.base} unknownLabel={unknown} />
          <Readout label={otherLabel} value={row.other} unknownLabel={unknown} />
          {row.delta !== null && (
            <div className="col-start-2 @min-[30rem]:col-start-3">
              <ProvingBadge tone={row.delta.tone} icon={DELTA_ICON[row.delta.tone]} words={t('cerberus.provingViews.shadowScoreboard.side.points', { points: row.delta.points })} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * A SET OF JOBS' OWN THREE FIGURES, with no second column: the set is too small and too new to be given a fair one.
 *
 * Used by the proving-views module's `ScoreboardCohorts`.
 */
export function CohortReadouts({ figures }: { figures: CohortFigures }) {
  const { t } = useTranslation();
  const unknown = t('cerberus.provingViews.shadowScoreboard.unknown');
  return (
    <div className="grid min-w-0 gap-x-6 gap-y-4 border-y border-border py-3 @min-[40rem]:grid-cols-3">
      <Readout label={t('cerberus.provingViews.shadowScoreboard.side.tests.estimate')} value={figures.estimate} note={t('cerberus.provingViews.shadowScoreboard.side.subs.estimate')} unknownLabel={unknown} />
      <Readout label={t('cerberus.provingViews.shadowScoreboard.side.tests.lines')} value={figures.lines} note={t('cerberus.provingViews.shadowScoreboard.side.subs.lines')} unknownLabel={unknown} />
      <Readout label={t('cerberus.provingViews.shadowScoreboard.side.tests.dollars')} value={figures.dollars} note={t('cerberus.provingViews.shadowScoreboard.side.subs.dollars')} unknownLabel={unknown} />
    </div>
  );
}

type ScoreboardFoldProps = {
  /** The one line that opens it. */
  label: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
};

/**
 * A FOLD of the Shadow scoreboard: detail one press away, behind a worded line with the kit's chevron. Closed, its body is out
 * of the tab order and the accessibility tree (`CardFoldBody`).
 *
 * Used by the proving-views module's `ScoreboardWorkTypes`, for what the table's columns mean and for the confidence calibration.
 */
export function ScoreboardFold({ label, open, onOpenChange, children }: ScoreboardFoldProps) {
  const bodyId = useId();
  return (
    <Collapsible open={open} onOpenChange={onOpenChange} className="flex min-w-0 flex-col gap-2">
      <Button
        variant="ghost"
        size="sm"
        className="-ml-3 h-auto min-h-9 self-start py-1.5 text-left whitespace-normal text-muted-foreground finger:min-h-11"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => onOpenChange(!open)}
      >
        <FoldChevron collapsed={!open} />
        {label}
      </Button>
      <CardFoldBody>
        <div id={bodyId} className="pt-1">{children}</div>
      </CardFoldBody>
    </Collapsible>
  );
}
