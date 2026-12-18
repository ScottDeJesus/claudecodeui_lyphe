import type { CSSProperties, ReactNode } from 'react';

import { cn } from '@/shared/utils';

/** One part every bar may hold, named once in the legend; `fill` picks its fill (FILLS), its place by default. */
type StackSeries = { key: string; label: string; fill?: number };

/** One thing's whole as one bar, cut into its parts in the series' order. */
type StackBarsRow = {
  /** The row's key among its siblings. */
  key: string;
  /** Its name, over the bar. */
  label: string;
  /** Quiet marks under the name (RowMarks). */
  marks?: ReactNode;
  /** The row that sums the others: its name in the strong weight. */
  strong?: boolean;
  /** Each series' amount, in the series' order; null where the row has none. */
  parts: (number | null)[];
  /** The same in words, shown under the bar beside each part's swatch. */
  partFigures: (string | null)[];
  /** The bar's length on the shared scale (the whole) and its words past its end. */
  total: number | null;
  totalFigure: string | null;
  /** What stands in the bar's place when the whole is unknown or nothing. */
  missing?: string;
};

type StackBarsProps = {
  /** The parts, in the order every bar is cut. */
  series: StackSeries[];
  /** The rows, in the order they are drawn. */
  rows: StackBarsRow[];
  /** The chart's one spoken name. */
  label: string;
};

/** Each part's fill, told apart by its shape (solid, light, striped, hollow, dotted), never by hue alone. */
const FILLS: CSSProperties[] = [
  { background: 'var(--chart-ink)' },
  { background: 'color-mix(in oklab, var(--chart-ink) 45%, var(--canvas))' },
  { backgroundImage: 'repeating-linear-gradient(135deg, var(--chart-ink) 0 2px, transparent 2px 5px)', boxShadow: 'inset 0 0 0 1px var(--chart-ink)' },
  { background: 'color-mix(in oklab, var(--chart-ink) 14%, var(--canvas))', boxShadow: 'inset 0 0 0 1px var(--chart-ink)' },
  { backgroundImage: 'radial-gradient(var(--chart-ink) 1px, transparent 1.5px)', backgroundSize: '4px 4px', boxShadow: 'inset 0 0 0 1px var(--chart-ink)' },
];
/** A whole whose split is unknown is drawn hollow: nothing in it is told apart. */
const UNSPLIT: CSSProperties = { background: 'color-mix(in oklab, var(--chart-ink) 14%, var(--canvas))', boxShadow: 'inset 0 0 0 1px var(--chart-ink)' };

function fillOf(series: StackSeries, at: number): CSSProperties {
  return FILLS[(series.fill ?? at) % FILLS.length] ?? UNSPLIT;
}

/**
 * Used by the analytics module's Usage-saving mode section (each single-session build's cost, gate by gate) and Lean context
 * section (the tokens each Lean chat set aside, cut at the share fetched back): a whole and its parts, a bar a row.
 *
 * EVERY BAR ON ONE SCALE, so a row's length is its whole against the others' and its parts are where that whole went. Each part
 * wears a fill told apart by its shape, named once in the legend over the chart, and under each bar its figure stands beside a
 * swatch of its fill. A whole that is unknown or nothing says so in the bar's place.
 */
export function StackBars({ series, rows, label }: StackBarsProps) {
  const peak = Math.max(0, ...rows.map((row) => row.total ?? 0));
  const room = `calc(${Math.max(1, ...rows.map((row) => row.totalFigure?.length ?? 0)) + 1}ch + 0.5rem)`;

  return (
    <div className="flex max-w-4xl min-w-0 flex-col gap-3" role="group" aria-label={label} data-stack-bars="">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-hidden="true">
        {series.map((each, at) => (
          <span key={each.key} className="inline-flex items-center gap-1.5">
            <span className="block size-2.5 flex-none rounded-[2px]" style={fillOf(each, at)} />
            {each.label}
          </span>
        ))}
      </div>
      <ul className="flex min-w-0 flex-col gap-4">
        {rows.map((row) => {
          const total = row.total !== null && row.total > 0 && peak > 0 ? row.total : null;
          const parts = series.map((each, at) => ({ each, at, amount: row.parts[at] ?? null, words: row.partFigures[at] ?? null }));
          const split = parts.some((part) => part.amount !== null && part.amount > 0);
          const said = parts.filter((part) => part.words !== null).map((part) => `${part.each.label} ${part.words ?? ''}`);
          const spoken = total === null ? (row.missing ?? '') : [row.totalFigure ?? '', ...said].join('; ');
          return (
            <li key={row.key} className="flex min-w-0 flex-col gap-1" data-stack-row={row.key}>
              <span className="flex min-w-0 flex-col gap-1">
                <span className={cn('text-[13px] leading-tight [overflow-wrap:anywhere] text-foreground', row.strong ? 'font-semibold' : 'font-medium')}>{row.label}</span>
                {row.marks}
              </span>
              {total === null ? (
                <p className="text-xs leading-5 text-muted-foreground" data-bar-missing="">
                  {row.missing}
                </p>
              ) : (
                <div className="flex min-w-0 items-center gap-2 font-mono text-[11px] leading-5" aria-hidden="true">
                  <span className="flex h-3 flex-none gap-[2px] overflow-hidden rounded-[2px]" style={{ width: `calc((100% - ${room}) * ${total / peak})`, minWidth: 2 }}>
                    {split ? (
                      parts.map((part) =>
                        part.amount === null || part.amount <= 0 ? null : (
                          <span key={part.each.key} className="block h-full min-w-[2px]" style={{ ...fillOf(part.each, part.at), flexGrow: part.amount, flexBasis: 0 }} />
                        ),
                      )
                    ) : (
                      <span className="block h-full w-full" style={UNSPLIT} />
                    )}
                  </span>
                  <span className="whitespace-nowrap text-foreground tabular-nums" data-bar-words="total">
                    {row.totalFigure}
                  </span>
                </div>
              )}
              {total !== null && split && (
                <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] leading-4" aria-hidden="true">
                  {parts.map((part) =>
                    part.words === null ? null : (
                      <span key={part.each.key} className="inline-flex items-center gap-1" data-part={part.each.key}>
                        <span className="block size-2 flex-none rounded-[1px]" style={fillOf(part.each, part.at)} />
                        <span className="font-mono text-foreground tabular-nums">{part.words}</span>
                      </span>
                    ),
                  )}
                </span>
              )}
              <span className="sr-only">{spoken}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
