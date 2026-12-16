import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { AccountWeekRing, useAccountWeek } from '@/modules/accounts';
import { CompanionFace } from '@/modules/companion/CompanionFace';
import { useCompanion } from '@/modules/companion/context/CompanionContext';
import { CORE_BODY_SHARE } from '@/shared/constants';
import type { AstrolabeGauge } from '@/shared/types';
import { cn, coreContextTone, coreGaugeRadius } from '@/shared/utils';

/** A press laid over the core, centred on it: the body's, then each ring's band round it. */
const PRESS = 'absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full outline-hidden focus-visible:ring-1 focus-visible:ring-ring';

type CompanionCoreProps = {
  /** The side of the square the core is drawn in, in px. Its body is `CORE_BODY_SHARE` of it, and its rings stand on the body. */
  size: number;
  /** What a press on the body does, in words, or with no press what the body is: its name for a screen reader and its title for a pointer. */
  label: string;
  /** The body, pressed. Left off, the body takes no press: a drawing with its name and readings, still held by `pressMarks`' marks. */
  onPress?: () => void;
  /**
   * Whether each ring keeps a press of its own: at a desk, round a core large enough for bands a pointer can tell apart. Otherwise the
   * whole square is the body's press and the core carries no account band at all (a phone: a ring's band is no target for a finger; the
   * Places rail: its slot holds the core alone, beside the rail's own Account press).
   */
  layered: boolean;
  /**
   * The inner ring, pressed, with what it opens in words: her conversation, whose fullness the ring is. Absent, the ring is a reading
   * only and the body's press takes its band.
   */
  context?: { label: string; onPress: () => void };
  /** What stands round the core, handed the radius of its outer ring in px: the draft she holds for your Send (the station's). */
  around?: (outerRadius: number) => ReactNode;
  /** The id of the body's press, for a label elsewhere that takes its press (At work's seat: the words under its core). */
  pressId?: string;
  /** Marks on the body's press, for the page's scripts and styles. */
  pressMarks?: Record<`data-${string}`, string>;
};

/**
 * KAYLEE'S CORE AS A CHAT'S CORE IS DRAWN: the body alone, with two rings in orbit close on it and nothing else round it. The body takes
 * a form for what she is doing (a tide at rest, the dish while she listens, lobes while she speaks, the polyhedron while she thinks, a
 * mouth while she reads, a tendril while she drafts), so no loop of its own says it. The INNER RING is how full her conversation is
 * (`picture.context`: her CLI's count of the tokens it holds against where she writes her note and starts fresh); the OUTER is the
 * account's week (`useAccountWeek`). Each is grey, then yellow, then red as it runs high (the context by `coreContextTone`, the week by
 * the account's own bands), whatever her material. At rest the two lie flat and still; they tip into orbit while she works, speaks or
 * listens (the instrument's own rule).
 *
 * THE PRESSES, ONE INSIDE THE OTHER where the core is `layered`: the body (`onPress`), the inner ring's band (`context`, the
 * companion's conversation), and the outer ring's band (`AccountWeekRing`, the account switcher, mounted only here). Each band runs from halfway to its inner neighbour
 * to halfway to its outer one, so a press on a ring lands on that ring. Not layered, the whole square is the body's. A body with no
 * `onPress` is no press at all (the station's: the page's way out is its head's back arrow): it is drawn the same, says its name and
 * readings, and keeps `pressMarks`, so a hold on it still shows the navigation.
 *
 * Used, through the barrel, by the station module's `StationKaylee` (the core in the halo, with no press on its body) and the
 * project-workspace module's `WorkspaceHome` (the core docked at the home's foot, whose body opens the station). `data-companion-core-context` carries the context's reading in percent for a
 * script; it is empty while the conversation has not been counted.
 */
export function CompanionCore({ size, label, onPress, layered, context: contextPress, around, pressMarks, pressId }: CompanionCoreProps) {
  const { t } = useTranslation();
  const { picture } = useCompanion();
  const week = useAccountWeek();
  // A server from before the count sends none: not counted.
  const counted = picture?.context ?? null;
  const filled = counted === null ? 0 : Math.min(1, Math.max(0, counted.used / counted.closesAt));
  const gauges = useMemo<AstrolabeGauge[]>(() => [
    { value: counted === null ? null : filled, tone: coreContextTone(filled) },
    { value: week.percent === null ? null : Math.min(100, Math.max(0, week.percent)) / 100, tone: week.tone },
  ], [counted, filled, week.percent, week.tone]);

  // The rings stand on the body, not on the square's edge: measured from the body, as the instrument draws them.
  const bodyRadius = size * CORE_BODY_SHARE;
  const contextRadius = coreGaugeRadius(bodyRadius, 0);
  const accountRadius = Math.round(coreGaugeRadius(bodyRadius, 1));
  const contextBand = 2 * Math.round((contextRadius + accountRadius) / 2);
  const bodyPress = !layered ? size : contextPress !== undefined ? 2 * Math.round((bodyRadius + contextRadius) / 2) : contextBand;
  const percent = Math.round(filled * 100);
  const contextWords = counted === null
    ? t('companion.core.contextUncounted', { defaultValue: 'Context · not counted yet' })
    : t('companion.core.context', { defaultValue: 'Context · {{percent}}% used', percent });
  const bodyTitle = [
    label,
    ...(layered && contextPress !== undefined ? [] : [contextWords]),
    ...(layered ? [] : [week.words]),
  ].join(' · ');
  const bodyName = layered ? label : `${label}. ${week.words}`;
  // The drawing keeps its own square, pinned by its middle to the body's box, whatever the box's size: where the box is the body alone
  // it is smaller than the square, and the rings the drawing wears run past it.
  const face = (
    <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center" style={{ width: size, height: size }}>
      <CompanionFace size={size} bare gauges={gauges} />
    </span>
  );

  return (
    <span data-companion-core="" data-companion-core-context={counted === null ? '' : percent} className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      {/* The account's week: its name and its press, a clear band where the outer ring orbits. The ring itself is the core's drawing. */}
      {/* Unlayered, the core carries no account band: its square is the body's press, and the place that holds it (the Places rail's
          56 px slot, a phone) reserves room for the core alone and keeps its own Account press. */}
      {layered && <AccountWeekRing radius={accountRadius} drawn={false} />}
      {layered && contextPress !== undefined && (
        <button
          type="button"
          data-companion-core-context-press=""
          aria-label={`${contextWords}. ${contextPress.label}`}
          title={contextWords}
          onClick={contextPress.onPress}
          className={PRESS}
          style={{ width: contextBand, height: contextBand }}
        />
      )}
      {onPress !== undefined ? (
        <button
          type="button"
          id={pressId}
          {...pressMarks}
          // Unlayered, no account band names the week: the body's name carries it, so a screen reader still learns the outer ring.
          aria-label={bodyName}
          // Where a ring has no press of its own, the body's title names it too: a pointer resting on it learns the reading.
          title={bodyTitle}
          onClick={onPress}
          className={cn(PRESS, 'transition-transform duration-150 hover:scale-[1.04] focus-visible:ring-offset-4 focus-visible:ring-offset-background')}
          style={{ width: bodyPress, height: bodyPress }}
        >
          {face}
        </button>
      ) : (
        // No press: the same box, named and titled as the press would be, for a reader and a resting pointer, and held as it would be.
        <span {...pressMarks} role="img" aria-label={bodyName} title={bodyTitle} className={PRESS} style={{ width: bodyPress, height: bodyPress }}>
          {face}
        </span>
      )}
      {around?.(accountRadius)}
    </span>
  );
}
