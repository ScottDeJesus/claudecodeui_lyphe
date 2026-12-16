import type { CSSProperties, ReactNode } from 'react';

import { cn } from '@/shared/utils';

type KeyValueListProps = {
  /** The rows, in order: a label (a noun, said in capitals) and its value, a word, a number or an element; an empty value is an em dash. */
  items: ReadonlyArray<readonly [string, ReactNode]>;
  /** The label column: `'fit'` is as wide as the longest label, up to half the list; a number is a width in px. Left out, the kit's 78 px. */
  labelWidth?: number | 'fit';
  className?: string;
};

/** What `labelWidth` asks of the list: the `--ast-kv-label` column that `.ast-kv` reads (verve/astrolabe.css). */
function labelColumn(labelWidth: KeyValueListProps['labelWidth']): CSSProperties | undefined {
  if (labelWidth === 'fit') return { '--ast-kv-label': 'fit-content(50%)' } as CSSProperties;
  // A width that is no positive number would break the grid into one column: the list keeps the kit's own.
  if (labelWidth === undefined || !Number.isFinite(labelWidth) || labelWidth <= 0) return undefined;
  return { '--ast-kv-label': `${labelWidth}px` } as CSSProperties;
}

/**
 * THE DESIGN SYSTEM'S KEY-VALUE LIST: label and value rows on the telemetry grid, a label column in the muted ink and the values
 * in the rest, each drawn whole: a long value wraps under itself and an unbroken run (a path) breaks where the column ends, so
 * a finger reads all of it. The column is 78 px, about eleven characters; a list whose labels are longer
 * asks for `labelWidth`, so no label breaks onto a second line. It is words and numbers, so it lives in what a click opened,
 * never on a screen by default.
 *
 * Used by the at-work module's opened agent (`AtWorkOpening`), the kanban module's board Opening, card drawer and proposal
 * (`BugBoardOpening`, `DrawerIssuesAndTokens`, `ProposalOpening`), the proving-views module's entry side (`EntrySide`), the rnd
 * module's open candidate (`CandidateOpening`), the schedules module's detail (`ScheduleDetail`) and the test-suite module's case
 * sheet (`CaseSheet`).
 */
export function KeyValueList({ items, labelWidth, className }: KeyValueListProps) {
  return (
    <dl className={cn('ast-kv', className)} style={labelColumn(labelWidth)}>
      {items.map(([label, value]) => (
        <div key={label} className="contents">
          <dt>{label}</dt>
          <dd>{value === null || value === undefined || value === '' ? '—' : value}</dd>
        </div>
      ))}
    </dl>
  );
}
