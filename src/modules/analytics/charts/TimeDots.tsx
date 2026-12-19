import { useId, useLayoutEffect, useRef, useState } from 'react';

import { zeroScale } from '@/shared/ui/chartScale';

/** One thing on the time line: when, how much, its figure in words and its name. */
type TimeDot = { key: string; at: number; value: number; figure: string; label: string };

type TimeDotsProps = {
  /** The dots, in any order; they are drawn by `at`. */
  dots: TimeDot[];
  /** The line the dots are read against (an ordinary median) and its words for the legend; null draws none. */
  reference: { value: number; words: string } | null;
  /** The dots' name in the legend. */
  dotsLegend: string;
  /** What the chart is of, drawn over it. */
  title: string;
  /** The chart's one spoken name. */
  label: string;
  /** A step of the scale in words ("$5"). */
  tickWords: (value: number) => string;
  /** A moment (epoch seconds) in words, for the line's two ends and each dot's spoken words. */
  dateWords: (at: number) => string;
  /** Said under the plot when a figure was left off because every place for it would cover another: where to read it instead. */
  crowdedWords: string;
};

/** A dot where it is drawn, in the plot's pixels from its left edge and its foot. */
type Point = { dot: TimeDot; x: number; y: number };
/** A box in the same pixels. */
type Box = { left: number; right: number; bottom: number; top: number };

/** The plot's height in pixels (h-40), and the room over it (pt-4) a figure may rise into. */
const PLOT_H = 160;
const HEADROOM = 16;
/** How far in from each end the first and last dots stand, in percent of the line. */
const INSET = 7;
/** A dot's side, and the step between dots that land on one spot and are fanned out side by side. */
const DOT = 10;
const FAN_STEP = 12;
/** A figure's box: a character of the mono face at 10.5px, its line, the gap kept from its dot, and the step between rows. */
const CHAR_W = 6.5;
const FIGURE_H = 12;
const FIGURE_GAP = 3;
const ROW_STEP = FIGURE_H + 2;
/** Where a figure may stand, tried in this order: over its dot, under it, then a row further out each way. */
const SLOTS: { over: boolean; row: number }[] = [
  { over: true, row: 0 },
  { over: false, row: 0 },
  { over: true, row: 1 },
  { over: false, row: 1 },
  { over: true, row: 2 },
];

function meets(a: Box, b: Box): boolean {
  return Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.top, b.top) > Math.max(a.bottom, b.bottom);
}

/** Dots on one spot (each within a dot of the one before it, both ways) fanned out side by side, FAN_STEP apart, inside the plot. */
function fanOut(points: Point[], width: number): Point[] {
  const spots: Point[][] = [];
  for (const point of points) {
    const spot = spots[spots.length - 1];
    const last = spot?.[spot.length - 1];
    if (spot !== undefined && last !== undefined && point.x - last.x < DOT && Math.abs(point.y - last.y) < DOT) spot.push(point);
    else spots.push([point]);
  }
  return spots.flatMap((spot) => {
    if (spot.length === 1) return spot;
    const span = (spot.length - 1) * FAN_STEP;
    const centre = spot.reduce((sum, point) => sum + point.x, 0) / spot.length;
    const start = Math.max(DOT / 2, Math.min(centre - span / 2, width - DOT / 2 - span));
    return spot.map((point, rank) => ({ ...point, x: start + rank * FAN_STEP }));
  });
}

/** Each dot's figure in the first slot that covers no figure placed before it and no dot, the highest dots choosing first; null when none is free. */
function placeFigures(points: Point[], width: number): (Point & { figure: Box | null })[] {
  const placed = points.map((point) => ({ ...point, figure: null as Box | null }));
  const dots: Box[] = points.map(({ x, y }) => ({ left: x - DOT / 2, right: x + DOT / 2, bottom: y - DOT / 2, top: y + DOT / 2 }));
  const taken: Box[] = [];
  for (const point of [...placed].sort((a, b) => b.y - a.y)) {
    const wide = point.dot.figure.length * CHAR_W;
    const left = Math.max(0, Math.min(point.x - wide / 2, width - wide));
    for (const slot of SLOTS) {
      const bottom = slot.over ? point.y + DOT / 2 + FIGURE_GAP + slot.row * ROW_STEP : point.y - DOT / 2 - FIGURE_GAP - FIGURE_H - slot.row * ROW_STEP;
      const box = { left, right: left + wide, bottom, top: bottom + FIGURE_H };
      if (box.bottom < 0 || box.top > PLOT_H + HEADROOM || taken.some((other) => meets(box, other)) || dots.some((other) => meets(box, other))) continue;
      point.figure = box;
      taken.push(box);
      break;
    }
  }
  return placed;
}

/**
 * Used by the analytics module's Usage-saving mode section: each single-session build's cost on the day it finished, against
 * the ordinary median of its kind.
 *
 * DOTS ON A TIME LINE over a scale from zero, its round steps ruled faint and named at the side; the reference as one dashed line
 * across, named in the legend. The plot is laid out in its own measured pixels: dots that land on one spot (builds finished
 * together at one cost) are fanned out side by side so each is seen, and each figure takes the first place over or under its dot
 * that covers no other figure and no dot. A figure with no free place is left off the plot and `crowdedWords` says so under it.
 * The line's two ends name their days, and a screen reader hears every dot.
 */
export function TimeDots({ dots, reference, dotsLegend, title, label, tickWords, dateWords, crowdedWords }: TimeDotsProps) {
  const titleId = useId();
  const plotRef = useRef<HTMLDivElement>(null);
  // The plot's width in pixels, read before paint and again whenever it resizes: dots are fanned out and figures kept off each
  // other in pixels, which a share of the line cannot do.
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const plot = plotRef.current;
    const observer = new ResizeObserver(() => setWidth(plot?.clientWidth ?? 0));
    if (plot !== null) {
      setWidth(plot.clientWidth);
      observer.observe(plot);
    }
    return () => observer.disconnect();
  }, []);

  const sorted = [...dots].sort((a, b) => a.at - b.at);
  const scale = zeroScale(Math.max(0, reference?.value ?? 0, ...sorted.map((dot) => dot.value)));
  const yAt = (value: number) => (scale.high > 0 ? Math.min(100, (value / scale.high) * 100) : 0);
  const first = sorted[0]?.at ?? 0;
  const last = sorted[sorted.length - 1]?.at ?? first;
  const xAt = (at: number) => (last > first ? INSET + ((at - first) / (last - first)) * (100 - 2 * INSET) : 50);
  const placed = placeFigures(fanOut(sorted.map((dot) => ({ dot, x: (xAt(dot.at) / 100) * width, y: (yAt(dot.value) / 100) * PLOT_H })), width), width);
  const crowded = placed.some((point) => point.figure === null);

  return (
    <figure className="flex min-w-0 flex-col gap-3" aria-labelledby={titleId} data-time-dots="">
      <figcaption id={titleId} className="text-sm font-medium text-foreground">
        {title}
      </figcaption>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-hidden="true">
        <span className="inline-flex items-center gap-1.5">
          <span className="block size-2.5 flex-none rounded-full bg-[var(--chart-ink)]" />
          {dotsLegend}
        </span>
        {reference !== null && (
          <span className="inline-flex items-center gap-1.5" data-time-reference-words="">
            <span className="block w-4 flex-none border-t-2 border-dashed border-[color:var(--chart-ink)]" />
            {reference.words}
          </span>
        )}
      </div>
      <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-2 pt-4" aria-hidden="true">
        <div className="relative h-40 min-w-8 font-mono text-[10.5px] text-muted-foreground">
          {scale.ticks.map((tick) => (
            <span key={tick} className="absolute right-0 translate-y-1/2 leading-none whitespace-nowrap tabular-nums" style={{ bottom: `${yAt(tick)}%` }}>
              {tickWords(tick)}
            </span>
          ))}
        </div>
        <div ref={plotRef} className="relative h-40 border-b border-[color:var(--track)]">
          {scale.ticks.map((tick) =>
            tick === 0 ? null : <span key={tick} className="absolute inset-x-0 block h-px bg-[var(--track)]" style={{ bottom: `${yAt(tick)}%` }} />,
          )}
          {reference !== null && (
            <span className="absolute inset-x-0 block border-t-2 border-dashed border-[color:var(--chart-ink)] opacity-70" style={{ bottom: `${yAt(reference.value)}%` }} />
          )}
          {placed.map(({ dot, x, y, figure }) => (
            <span key={dot.key} className="contents">
              <span
                className="absolute block size-2.5 rounded-full bg-[var(--chart-ink)] ring-2 ring-[color:var(--canvas)]"
                style={{ left: x, bottom: y, transform: 'translate(-50%, 50%)' }}
              />
              {figure !== null && (
                <span
                  className="absolute font-mono text-[10.5px] leading-3 whitespace-nowrap text-foreground tabular-nums"
                  style={{ left: figure.left, bottom: figure.bottom }}
                  data-dot-figure=""
                >
                  {dot.figure}
                </span>
              )}
            </span>
          ))}
        </div>
        <span />
        <div className="flex justify-between pt-1 font-mono text-[10.5px] text-muted-foreground">
          <span>{dateWords(first)}</span>
          {last > first && <span>{dateWords(last)}</span>}
        </div>
      </div>
      {crowded && (
        <p className="text-xs text-muted-foreground" data-time-crowded="">
          {crowdedWords}
        </p>
      )}
      <ul className="sr-only" aria-label={label}>
        {sorted.map((dot) => (
          <li key={dot.key}>{`${dot.label}, ${dateWords(dot.at)}: ${dot.figure}`}</li>
        ))}
        {reference !== null && <li>{reference.words}</li>}
      </ul>
    </figure>
  );
}
