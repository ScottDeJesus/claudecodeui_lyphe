import type { CSSProperties } from 'react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { CompanionCore } from '@/modules/companion';
import { AT_WORK_PLACE_WORDS, AT_WORK_PLACES, CORE_BODY_SHARE, SCREEN_FRAME, SUBAGENT_DOT_FILL } from '@/shared/constants';
import { useCoreDrawing } from '@/shared/context/CoreDrawingContext';
import { useElapsed } from '@/shared/hooks/useElapsed';
import { useModelName } from '@/shared/hooks/useModelName';
import { useCoreMaterials } from '@/shared/hooks/useCoreMaterials';
import type { AtWorkAgent, AtWorkPlace, CompanionMaterial } from '@/shared/types';
import { Badge, Button, SignalLoop } from '@/shared/ui';
import { cn } from '@/shared/utils';

/** Under this width the floor is a phone's: two places abreast, one core each, the others riding on it as marks. */
const PHONE_UNDER_PX = 640;

/**
 * How many cores the floor draws at once, Kaylee's among them. Each is a WebGL context and a browser keeps sixteen alive at most (it
 * drops the oldest past that), so the floor leaves room for the few the rest of the app may hold (the home's core, a floated chat's).
 * A phone stands one agent a place, six in all.
 */
const CORE_BUDGET = { desk: 12, phone: 6 } as const;

/** How many agents stand in one place before the rest are counted on a press that turns the page to its list. */
const SEATS_PER_PLACE = 4;

/** On a phone, how many of a place's other agents ride on its one core as marks; past them a press counts the rest and shows the list. */
const RIDERS_PER_CORE = 3;

/** The bearings a core aimed at nothing it can name reaches toward, in degrees counter-clockwise from three o'clock: up, and either side. */
const AIM_LOW = 40;
const AIM_SPAN = 100;

/** A steady bearing for an agent, from its id: the same agent reaches the same way on every reading. */
function bearingOf(id: string): number {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash * 31 + id.charCodeAt(index)) | 0;
  return AIM_LOW + (Math.abs(hash) % AIM_SPAN);
}

/**
 * The order agents stand in, in a place and for the page's cores: the longest at work first. It holds still
 * as the floor changes (an agent landing keeps its seat and its core, and a newcomer stands at the end of its row), so no core is handed
 * from one agent to another because a third arrived.
 */
function standingOrder(a: AtWorkAgent, b: AtWorkAgent): number {
  return (a.since ?? 0) - (b.since ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** The point at `radius` from (x, y) toward (tx, ty): where a line toward that point leaves a body of that radius. */
function edgeToward(x: number, y: number, tx: number, ty: number, radius: number): { x: number; y: number } {
  const length = Math.hypot(tx - x, ty - y) || 1;
  return { x: x + ((tx - x) * radius) / length, y: y + ((ty - y) * radius) / length };
}

type AtWorkFloorProps = {
  agents: readonly AtWorkAgent[];
  /** What each place has landed today, where a record says; a place with none drawn has no tally. */
  landedToday: Partial<Record<AtWorkPlace, number>>;
  /** The places whose landed-today count could not be read: said in words by the place's name, never drawn as none. */
  landedUnread: readonly AtWorkPlace[];
  /** The agent whose opening is up, by id. */
  openId: string | null;
  onOpen: (id: string) => void;
  /** The press on a place's "+N": the page turns to its list, where every agent stands. */
  onShowAll: () => void;
};

/**
 * THE FLOOR: a hairline grid in perspective and on it a pad for each place, each agent at work standing on its pad as its own core, in
 * its model's material and in the form of what it is doing. A core that writes reaches its tendril out, one that reads opens toward
 * what it reads, one that thinks holds its facets, one that waits on you turns its dish up; the helpers a chat has out go round its
 * foot, each in its own model's colour; a core that lands speaks, a green ripple runs across its pad, its word rises, and it sinks into
 * the floor. Each place's name is written in front of its pad, with a green bar for each thing it landed today; a place whose count
 * could not be read says so in words by its name.
 *
 * Kaylee stands in a place of Kaylee's own as the companion's core (`CompanionCore`), and a line arcs over the floor from Kaylee to the
 * chat being read or drafted for while that chat is on the floor too: dashes while Kaylee works on it, the accent while the draft waits.
 *
 * At a desk the places stand three abreast and an agent past a place's fourth is counted on a press that shows the list; on a phone,
 * two abreast, one core a place, the others riding on it as marks. Past the page's budget of live cores an agent stands as its loop.
 *
 * Used by this module's `AtWorkPanel`, the floor face of At work.
 */
export function AtWorkFloor({ agents, landedToday, landedUnread, openId, onOpen, onShowAll }: AtWorkFloorProps) {
  const { t } = useTranslation();
  const gridRef = useRef<HTMLDivElement>(null);
  // The stage the grid, the places and Kaylee's line stand on: as tall as the floor, or taller where the places need more room (it scrolls).
  const stageRef = useRef<HTMLDivElement>(null);
  // The grid's box, measured: the floor sizes its cores to the room each place has. Essential: it is the layout's, not the data's.
  const [box, setBox] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => setBox({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(grid);
    return () => observer.disconnect();
  }, []);
  const phone = box.width > 0 && box.width < PHONE_UNDER_PX;
  const columns = phone ? 2 : 3;
  const rows = phone ? 3 : 2;
  const gap = phone ? 10 : 16;
  const placeWidth = box.width > 0 ? (box.width - gap * (columns - 1)) / columns : 0;
  const placeHeight = box.height > 0 ? (box.height - gap * (rows - 1)) / rows : 0;

  // Each place's agents in their standing order; then the page's cores handed out in the same order across the floor, Kaylee's first.
  const byPlace = new Map<AtWorkPlace, AtWorkAgent[]>(AT_WORK_PLACES.map((place) => [place, []]));
  for (const agent of agents) byPlace.get(agent.place)?.push(agent);
  for (const list of byPlace.values()) list.sort(standingOrder);
  const shown = new Map<AtWorkPlace, AtWorkAgent[]>();
  for (const [place, list] of byPlace) shown.set(place, list.slice(0, phone ? 1 : SEATS_PER_PLACE));
  const cored = new Set<string>(['kaylee']);
  const contenders = [...shown.values()].flat().filter((agent) => agent.id !== 'kaylee').sort(standingOrder);
  for (const agent of contenders) if (cored.size < CORE_BUDGET[phone ? 'phone' : 'desk']) cored.add(agent.id);

  // KAYLEE'S LINE, measured from the two cores it joins, in the floor's own box, again as either moves or the floor resizes.
  const kaylee = agents.find((agent) => agent.id === 'kaylee') ?? null;
  const linked = kaylee?.link ?? null;
  // The arc's path, measured off the two cores. Essential: it is where the cores were laid out, which only the page knows.
  const [line, setLine] = useState<string | null>(null);
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || linked === null) {
      setLine(null);
      return undefined;
    }
    const measure = () => {
      const fromMark = stage.querySelector<HTMLElement>('[data-at-work-anchor="kaylee"]');
      const toMark = stage.querySelector<HTMLElement>(`[data-at-work-anchor="${CSS.escape(linked)}"]`);
      if (!fromMark || !toMark) {
        setLine(null);
        return;
      }
      // In the stage's own box, which scrolls with the cores: no scroll to add.
      const room = stage.getBoundingClientRect();
      const a = fromMark.getBoundingClientRect();
      const b = toMark.getBoundingClientRect();
      const ax = a.left + a.width / 2 - room.left;
      const ay = a.top + a.height / 2 - room.top;
      const bx = b.left + b.width / 2 - room.left;
      const by = b.top + b.height / 2 - room.top;
      const ra = a.width * CORE_BODY_SHARE * 0.9;
      const rb = b.width * CORE_BODY_SHARE * 0.9;
      const length = Math.hypot(bx - ax, by - ay);
      if (length < ra + rb + 8) {
        setLine(null);
        return;
      }
      // An arc lifted over the floor, so it passes over any core standing between the two; each end leaves its body toward the lift.
      const cx = (ax + bx) / 2;
      const cy = Math.min(ay, by) - Math.max(40, length * 0.28);
      const from = edgeToward(ax, ay, cx, cy, ra);
      const to = edgeToward(bx, by, cx, cy, rb);
      setLine(`M${from.x.toFixed(1)} ${from.y.toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`);
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(stage);
    // A core rises as it arrives: measured again once it stands.
    const settle = window.setTimeout(measure, 900);
    return () => {
      observer?.disconnect();
      window.clearTimeout(settle);
    };
  }, [linked, agents, box.width, box.height]);
  const lineTone = kaylee === null ? 'reading' : kaylee.state === 'writing' ? 'writing' : kaylee.state === 'reading' ? 'reading' : 'held';

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden" data-at-work-floor={phone ? 'phone' : 'desk'}>
      <div ref={stageRef} className="relative flex flex-none grow flex-col">
        {/* The floor itself: a hairline grid going back to a horizon, the places standing on it. Decoration only. */}
        <svg className="at-work-grid" viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 560H1000" opacity="0.9" />
          <path d="M0 470H1000" opacity="0.75" />
          <path d="M0 392H1000" opacity="0.6" />
          <path d="M0 325H1000" opacity="0.45" />
          <path d="M0 268H1000" opacity="0.3" />
          <path d="M0 220H1000" opacity="0.18" />
          <path d="M-500 600L-77.8 220M-300 600L37.8 220M-100 600L153.3 220M100 600L268.9 220M300 600L384.4 220M500 600L500 220M700 600L615.6 220M900 600L731.1 220M1100 600L846.7 220M1300 600L962.2 220M1500 600L1077.8 220" opacity="0.5" />
        </svg>
        <div
          ref={gridRef}
          className={cn(SCREEN_FRAME, 'relative grid flex-1 py-2', phone ? 'min-h-180 grid-cols-2 grid-rows-3 gap-[10px]' : 'min-h-130 grid-cols-3 grid-rows-2 gap-4')}
        >
          {AT_WORK_PLACES.map((place) => {
            const list = byPlace.get(place) ?? [];
            const seats = shown.get(place) ?? [];
            // Who stands past the place's seats (and, on a phone, past the marks riding on its core): counted on a press that shows the list.
            const more = phone ? list.length - 1 - RIDERS_PER_CORE : list.length - seats.length;
            const name = place === 'kaylee'
              ? kaylee?.title ?? t('companion.defaultName', { defaultValue: 'Kaylee' })
              : t(`atWork.places.${place}`, { defaultValue: AT_WORK_PLACE_WORDS[place] });
            const count = landedToday[place];
            const unread = landedUnread.includes(place);
            const kayleePlace = place === 'kaylee';
            const seatCount = Math.max(1, seats.length);
            const seatWidth = placeWidth <= 0 ? 160 : Math.min(kayleePlace ? 240 : 210, (placeWidth - 12 * (seatCount - 1) - (more > 0 ? 44 : 0)) / seatCount);
            const cap = kayleePlace ? (phone ? 100 : 164) : phone ? 92 : 148;
            // Under a core its place keeps its own name (22 px) and the seat's words at their longest (72 px); over it, 32 px of air, since a core's
            // drawing may stand a quarter of its side over its square (the tendril of one that writes).
            const core = Math.round(Math.max(56, Math.min(cap, seatWidth * (phone ? 0.62 : 0.8), placeHeight > 0 ? placeHeight - 126 : cap)));
            // The pad's top, from the top the row's cores share: it lies under their feet however many lines the words below them take.
            const padTop = Math.round(core * 0.83) - (phone ? 13 : 23);
            return (
              <div
                key={place}
                className="at-work-place"
                role="group"
                aria-label={unread
                  ? t('atWork.placeUnread', { defaultValue: '{{place}} · landed today could not be read', place: name })
                  : count === undefined || count === 0 ? name : t('atWork.placeLanded', { defaultValue: '{{place}} · {{count}} landed today', place: name, count })}
                data-at-work-place={place}
                data-at-work-agents={list.length}
              >
                <div className="at-work-seats" style={{ '--at-work-core': `${core}px` } as CSSProperties}>
                  <span className="at-work-pad" style={{ top: padTop, height: phone ? 30 : 50 }} aria-hidden="true" />
                  {seats.map((agent) => (
                    <Seat
                      key={agent.id}
                      agent={agent}
                      size={core}
                      width={seatWidth}
                      asCore={cored.has(agent.id)}
                      phone={phone}
                      open={openId === agent.id}
                      onOpen={onOpen}
                      riders={phone ? list.slice(1, 1 + RIDERS_PER_CORE) : []}
                      openId={openId}
                    />
                  ))}
                  {more > 0 && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="at-work-more h-8 px-2.5 font-mono text-[11px] tabular-nums [--at-work-more-half:1rem] finger:h-11 finger:min-w-11 finger:[--at-work-more-half:1.375rem]"
                      data-at-work-more={more}
                      aria-label={t('atWork.more', { defaultValue: '{{count}} more in {{place}}: show the list', count: more, place: name })}
                      title={t('atWork.more', { defaultValue: '{{count}} more in {{place}}: show the list', count: more, place: name })}
                      onClick={onShowAll}
                    >
                      +{more}
                    </Button>
                  )}
                </div>
                <div className="at-work-label">
                  <span className="font-mono text-[10px] uppercase leading-[14px] tracking-[0.24em] text-muted-foreground">{name}</span>
                  {count !== undefined && count > 0 && (
                    <span className="at-work-tally" aria-hidden="true">
                      {Array.from({ length: Math.min(count, 12) }, (_, index) => <span key={index} className="at-work-bar" />)}
                      {count > 12 && <span className="font-mono text-[10.5px] text-[var(--pos-ink)]">+{count - 12}</span>}
                    </span>
                  )}
                  {unread && (
                    <span className="font-mono text-[10px] leading-[14px] text-muted-foreground uppercase" data-at-work-unread={place}>
                      {t('atWork.landedUnread', { defaultValue: 'landed not read' })}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {line !== null && (
          <svg className="at-work-line" data-at-work-line={lineTone} aria-hidden="true">
            <path d={line} />
          </svg>
        )}
      </div>
    </div>
  );
}

type SeatProps = {
  agent: AtWorkAgent;
  /** The core's square, in px. */
  size: number;
  /** The seat's width, in px: its words wrap inside it. */
  width: number;
  /** Whether it is drawn as a live core, or as its loop (past the page's budget of cores). */
  asCore: boolean;
  phone: boolean;
  open: boolean;
  openId: string | null;
  onOpen: (id: string) => void;
  /** On a phone, the place's other agents, riding on this core as marks. */
  riders: readonly AtWorkAgent[];
};

/**
 * One agent standing on its pad: its core (or loop), its helpers round its foot, its landing, and under it its words: its name and its
 * line of caps, each wrapped to two lines at most. The words are the core's label, so a press on them opens the agent as the core does;
 * what two lines cannot hold is cut on purpose (`data-cut="intended"`, the whole of it in its own title) and is whole in that card.
 */
function Seat({ agent, size, width, asCore, phone, open, openId, onOpen, riders }: SeatProps) {
  const draw = useCoreDrawing();
  const coreId = useId();
  const modelName = useModelName(agent.model);
  const elapsed = useElapsed(agent.since === null ? null : agent.since / 1000);
  const kaylee = agent.id === 'kaylee';
  // Every agent wears its model's core, the reader's own choice for each model (Kaylee's seat too, by Kaylee's model).
  const { materialOf } = useCoreMaterials();
  const material: CompanionMaterial = materialOf(agent.model ?? '');
  const model = modelName ?? (agent.provider === 'deepseek' ? 'DeepSeek' : agent.model);
  // Under the name: Kaylee's own words for what Kaylee is doing; for the rest, the role (a chat's is its place's name, so none), the model
  // where there is room, and the time at work.
  const role = agent.door?.kind === 'chat' ? null : agent.role;
  // The line wraps after a dot, never before one, and never inside the model's name or the time.
  const bound = (words: string | null | undefined) => (words ? words.replace(/ /g, ' ') : null);
  const caps = kaylee ? agent.doing : [role, phone ? null : bound(model), agent.since === null ? null : bound(elapsed)].filter(Boolean).join(' · ');
  const label = [agent.title, agent.role, model, agent.doing].filter(Boolean).join(' · ');
  const coreStyle = { width: size, height: size, '--at-work-mark': SUBAGENT_DOT_FILL[material] } as CSSProperties;

  return (
    <div className="at-work-seat" data-phase={agent.phase} data-at-work-seat={agent.id} style={{ width }}>
      <div className="at-work-core" style={coreStyle}>
        <span className="at-work-glow" aria-hidden="true" />
        {agent.phase === 'landed' && <span className="at-work-ripple" aria-hidden="true" />}
        {agent.helpers.slice(0, 6).map((helper, index) => (
          <span
            key={index}
            className="at-work-orbit"
            aria-hidden="true"
            style={{ '--ry': `${phone ? 9 : 14}px`, animationDelay: `${(-7.2 * index) / Math.min(6, agent.helpers.length)}s` } as CSSProperties}
          >
            <span className="at-work-orbit-x" style={{ '--rx': `${Math.round(size / 2 + (phone ? 6 : 10))}px`, animationDelay: `${(-7.2 * index) / Math.min(6, agent.helpers.length)}s` } as CSSProperties}>
              <span className="at-work-helper" style={{ '--at-work-helper': helper ? SUBAGENT_DOT_FILL[materialOf(helper)] : 'var(--ink-muted)' } as CSSProperties}>
                <SignalLoop state="working" signal="secondary" size={phone ? 12 : 14} />
              </span>
            </span>
          </span>
        ))}
        {kaylee ? (
          <span className="at-work-body" data-at-work-agent="kaylee" data-at-work-anchor="kaylee" data-ast-keeps-opening="">
            <CompanionCore size={size} label={label} onPress={() => onOpen(agent.id)} layered={false} pressId={coreId} pressMarks={{ 'data-at-work-kaylee': '' }} />
          </span>
        ) : (
          <button
            type="button"
            id={coreId}
            className="at-work-body"
            data-at-work-agent={agent.id}
            data-at-work-anchor={agent.id}
            data-ast-keeps-opening=""
            data-material={material}
            data-form={asCore ? agent.state : 'loop'}
            aria-label={label}
            aria-expanded={open}
            title={label}
            onClick={() => onOpen(agent.id)}
          >
            {asCore && draw !== null ? (
              draw({ material, state: agent.state, drive: agent.phase === 'landed' ? 0.8 : 0.3, size, azimuth: bearingOf(agent.id) })
            ) : (
              <span className="at-work-stand" style={{ '--at-work-helper': SUBAGENT_DOT_FILL[material] } as CSSProperties}>
                <SignalLoop state={agent.state === 'thinking' ? 'thinking' : agent.state === 'listening' || agent.state === 'idle' ? 'idle' : 'working'} size={Math.round(size * 0.3)} />
              </span>
            )}
          </button>
        )}
        {agent.pip !== null && (
          <span className="at-work-pip" aria-hidden="true">
            <Badge as="span" tone="positive">{agent.pip}</Badge>
          </span>
        )}
        {riders.map((rider, index) => {
          const riderMaterial = materialOf(rider.model ?? '');
          const riderLabel = [rider.title, rider.role, rider.doing].filter(Boolean).join(' · ');
          return (
            <button
              key={rider.id}
              type="button"
              className="at-work-mark"
              data-at-work-agent={rider.id}
              data-at-work-anchor={rider.id}
              data-ast-keeps-opening=""
              aria-label={riderLabel}
              aria-expanded={openId === rider.id}
              title={riderLabel}
              style={{ top: -6 + index * 32, '--at-work-helper': SUBAGENT_DOT_FILL[riderMaterial] } as CSSProperties}
              onClick={() => onOpen(rider.id)}
            >
              <SignalLoop state={rider.state === 'listening' || rider.state === 'idle' ? 'idle' : rider.state === 'thinking' ? 'thinking' : 'working'} size={18} />
            </button>
          );
        })}
      </div>
      <label className="at-work-words" htmlFor={coreId} data-ast-keeps-opening="">
        <span className="at-work-name line-clamp-2 text-[12.5px] leading-[18px] text-foreground" data-cut="intended" title={agent.title}>{agent.title}</span>
        <span className="at-work-caps line-clamp-2 font-mono text-[10.5px] uppercase leading-4 tracking-wider text-muted-foreground" data-cut="intended" title={caps || undefined}>{caps}</span>
      </label>
    </div>
  );
}
