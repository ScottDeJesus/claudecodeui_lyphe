import type { ReactNode } from 'react';

import type { Tone } from '@/shared/types';
import { cn } from '@/shared/utils';

/** How a row's figure differs from its comparison: words already signed, the tone they wear, and the mark the row carries. */
type ChartChange = { words: string; tone: Tone; mark: string };

/** One thing's pair: its figure as a full bar over its comparison's as a hollow bar, both on the chart's one scale. */
type PairBarsRow = {
  /** The row's key among its siblings. */
  key: string;
  /** Its name, over the bars. */
  label: string;
  /** Quiet marks under the name (RowMarks): a model, files, a gate sent back; never a sentence. */
  marks?: ReactNode;
  /** The full bar: its value on the scale and its words. Null draws the chart's first `missing` words in its place. */
  value: number | null;
  figure: string | null;
  /** The hollow bar, what the figure is compared to. Null draws the second `missing` words. */
  against: number | null;
  againstFigure: string | null;
  /** Of each bar, the part hatched inside it from its start (of tokens read, the cached ones). */
  part?: { value: number | null; against: number | null };
  /** The change at the row's end; none when either side has no figure. */
  change?: ChartChange | null;
};

type PairBarsProps = {
  /** The rows, in the order they are drawn. */
  rows: PairBarsRow[];
  /** The two bars' names, the full one then the hollow one: the legend's words and each row's spoken words. */
  legend: [string, string];
  /** The hatched part's name, when the rows carry one. */
  partLegend?: string;
  /** What stands in a bar's place when it has no figure: the full bar's words, then the hollow one's. */
  missing: [string, string];
  /** The chart's one spoken name. */
  label: string;
  /** A small multiple's measure, drawn over it. */
  title?: string;
  /** Off when one PairLegend over several charts already names the bars. */
  showLegend?: boolean;
  /** The section's first answer: thicker bars, so it ranks above the small multiples. */
  lead?: boolean;
};

/** A part inside a bar: the bar's own fill cut with the page's ground, so it reads in greyscale. */
const HATCH = 'repeating-linear-gradient(135deg, var(--canvas) 0 1.5px, transparent 1.5px 4.5px)';
/** The same part inside a hollow bar: the ink's stripes on its light fill. */
const HATCH_HOLLOW = 'repeating-linear-gradient(135deg, var(--chart-ink) 0 1.5px, transparent 1.5px 4.5px)';
const FULL = 'bg-[var(--chart-ink)]';
/** The companion: the ink's outline round a light tint of it, read as hollow in either theme. */
const HOLLOW = 'border border-[color:var(--chart-ink)] bg-[color-mix(in_oklab,var(--chart-ink)_14%,var(--canvas))]';
const SWATCH = 'block h-2.5 w-4 flex-none rounded-[2px]';

/** The room kept after the longest bar for the longest words, counted in the mono face's own character width. */
function roomFor(words: (string | null)[]): string {
  const longest = Math.max(1, ...words.map((each) => (each === null ? 0 : each.length)));
  return `calc(${longest + 1}ch + 0.5rem)`;
}

/** A value's length on a scale whose top is `peak`; null stays null (nothing to draw). */
function lengthOf(value: number | null, peak: number): number | null {
  if (value === null) return null;
  return peak > 0 ? Math.min(1, Math.max(0, value / peak)) : 0;
}

/** Of a bar, the share its part fills; null when either is unknown. */
function partOf(whole: number | null, part: number | null | undefined): number | null {
  if (whole === null || part === null || part === undefined || whole <= 0) return null;
  return Math.min(1, Math.max(0, part / whole));
}

type BarLineProps = { length: number | null; part: number | null; words: string | null; hollow: boolean; missing: string; room: string; lead: boolean };

/** One bar with its words just past its end; with no figure, the words that say so stand in the bar's place. */
function BarLine({ length, part, words, hollow, missing, room, lead }: BarLineProps) {
  if (length === null) {
    return (
      <p className="text-xs leading-5 text-muted-foreground" data-bar-missing={hollow ? 'against' : 'figure'}>
        {missing}
      </p>
    );
  }
  return (
    <div className={cn('flex min-w-0 items-center gap-2 font-mono leading-5', lead ? 'text-xs' : 'text-[11px]')} aria-hidden="true">
      <span
        className={cn('relative block flex-none overflow-hidden rounded-[2px]', lead ? 'h-4' : 'h-3', hollow ? HOLLOW : FULL)}
        style={{ width: `calc((100% - ${room}) * ${length})`, minWidth: 2 }}
      >
        {part !== null && <span className="absolute inset-y-0 left-0 block" style={{ width: `${part * 100}%`, backgroundImage: hollow ? HATCH_HOLLOW : HATCH }} />}
      </span>
      <span className="whitespace-nowrap text-foreground tabular-nums" data-bar-words={hollow ? 'against' : 'figure'}>
        {words}
      </span>
    </div>
  );
}

/**
 * Used by PairBars, and by the analytics module's Usage-saving mode and Lean context sections over a grid of small multiples:
 * the full bar's name, the hollow bar's, and the hatched part's when there is one, said once for every chart under it.
 */
export function PairLegend({ legend, partLegend }: { legend: [string, string]; partLegend?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-hidden="true">
      <span className="inline-flex items-center gap-1.5">
        <span className={cn(SWATCH, FULL)} />
        {legend[0]}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className={cn(SWATCH, HOLLOW)} />
        {legend[1]}
      </span>
      {partLegend !== undefined && (
        <span className="inline-flex items-center gap-1.5">
          <span className={cn(SWATCH, FULL)} style={{ backgroundImage: HATCH }} />
          {partLegend}
        </span>
      )}
    </div>
  );
}

/**
 * Used by the analytics module's Usage-saving mode section (one session against the ordinary pipeline, per kind and per build)
 * and Lean context section (Lean chats against ordinary chats, per model): the Code Mode comparison's language of one figure
 * against its companion, drawn as lengths from zero because these figures are costs and amounts.
 *
 * A ROW A THING: its name and quiet marks, then its figure as a full bar in the chart ink and its comparison as a hollow bar under
 * it, every bar on the chart's one scale, its words just past its end. The change stands at the row's end, signed, in its tone's
 * ink with the tone's glyph, so the direction never rests on colour. A side with no figure says so in its bar's place; it is never
 * drawn as a zero.
 */
export function PairBars({ rows, legend, partLegend, missing, label, title, showLegend = true, lead = false }: PairBarsProps) {
  const peak = Math.max(0, ...rows.flatMap((row) => [row.value ?? 0, row.against ?? 0]));
  const room = roomFor(rows.flatMap((row) => [row.figure, row.againstFigure]));

  return (
    <div className="flex max-w-4xl min-w-0 flex-col gap-3" role="group" aria-label={label} data-pair-bars="">
      {title !== undefined && <h4 className="text-sm font-medium text-foreground">{title}</h4>}
      {showLegend && <PairLegend legend={legend} partLegend={partLegend} />}
      <ul className="flex min-w-0 flex-col gap-4">
        {rows.map((row) => {
          const spoken = [
            row.value === null ? missing[0] : `${legend[0]} ${row.figure ?? ''}`,
            row.against === null ? missing[1] : `${legend[1]} ${row.againstFigure ?? ''}`,
            row.change?.words,
          ]
            .filter((part) => part !== undefined)
            .join('; ');
          return (
            <li key={row.key} className="flex min-w-0 flex-col gap-1" data-pair-row={row.key} data-change-tone={row.change?.mark}>
              <div className="flex min-w-0 items-start justify-between gap-3">
                <span className="flex min-w-0 flex-col gap-1">
                  <span className={cn('leading-tight font-medium [overflow-wrap:anywhere] text-foreground', lead ? 'text-sm' : 'text-[13px]')}>{row.label}</span>
                  {row.marks}
                </span>
                {row.change && (
                  <span
                    className="shrink-0 text-xs leading-tight font-medium whitespace-nowrap text-muted-foreground tabular-nums data-[tone]:text-[color:var(--tone-ink)] data-[tone]:before:mr-1 data-[tone]:before:content-[var(--tone-glyph)]"
                    data-tone={row.change.tone === 'neutral' ? undefined : row.change.tone}
                    data-change-words=""
                    aria-hidden="true"
                  >
                    {row.change.words}
                  </span>
                )}
              </div>
              <BarLine length={lengthOf(row.value, peak)} part={partOf(row.value, row.part?.value)} words={row.figure} hollow={false} missing={missing[0]} room={room} lead={lead} />
              <BarLine length={lengthOf(row.against, peak)} part={partOf(row.against, row.part?.against)} words={row.againstFigure} hollow missing={missing[1]} room={room} lead={lead} />
              <span className="sr-only">{spoken}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
