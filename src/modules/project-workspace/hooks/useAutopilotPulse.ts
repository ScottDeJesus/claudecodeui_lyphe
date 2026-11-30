import { useEffect, useMemo, useState } from 'react';

import { useHeal } from '@/modules/heal';
import { DISPATCHER_ALL_TOPIC, RND_ALL_TOPIC, useLiveTopic } from '@/modules/live-bus';
import type { RndPicture } from '@/shared/rnd-types';
import type { AutopilotLanded, AutopilotPulse, DispatcherLanePicture } from '@/shared/types';
import { playNotificationSound } from '@/shared/utils';

/** How long the dial says a thing has landed, in ms: long enough to be seen on a glance back at the screen. */
const LANDED_MS = 12000;

/** What has ended at each of the three, as one word each: a change in a word is a thing that landed since the last reading. */
type Ended = { bug: string | null; heal: string | null; scout: string | null };

const KINDS: readonly AutopilotLanded[] = ['bug', 'heal', 'scout'];

/**
 * WHAT AUTOPILOT IS DOING, for the dial: whether any of the work that runs itself is running now, and the last thing that landed
 * while this page was open.
 * - Working: the dispatcher is walking a card, a heal holds a kind, or a scout is out.
 * - Landed: a card's walk came to `done`, a heal ended `done`, or a scout came back. Said for `LANDED_MS`, with its sound
 *   (`bugFixed`, `healLanded`; a scout's return is the turn of the dial alone), then let go.
 * The first reading of each is what was already so, never news: nothing lands on a reload.
 *
 * Read from what the app already holds (the dispatcher's and R&D's frames on the live bus, Heal's one reading): no request of its own.
 * Called once, by `PlacesProvider`.
 */
export function useAutopilotPulse(): AutopilotPulse {
  const lane = useLiveTopic<DispatcherLanePicture>(DISPATCHER_ALL_TOPIC)?.payload ?? null;
  const scouting = useLiveTopic<RndPicture>(RND_ALL_TOPIC)?.payload ?? null;
  const { summary } = useHeal();

  const cards = Array.isArray(lane?.cards) ? lane.cards : null;
  const heals = summary?.heals ?? null;
  const working = (cards?.some((card) => card.state === 'walking') ?? false)
    || (summary !== null && Object.keys(summary.held ?? {}).length > 0)
    || (scouting?.scout?.out ?? null) !== null;

  // Each of the three as the ids of what has ended there; null while that one has not been read yet.
  const bug = cards === null ? null : cards.filter((card) => card.state === 'done').map((card) => `${card.board}/${card.card}`).sort().join(' ');
  const heal = heals === null ? null : heals.filter((each) => each.status === 'done').map((each) => each.id).sort().join(' ');
  const last = scouting?.scout?.last ?? null;
  const scout = scouting === null ? null : last !== null && last.ended_at !== null ? String(last.id) : '';
  const ended = useMemo<Ended>(() => ({ bug, heal, scout }), [bug, heal, scout]);

  // What landed, recorded in the render that first reads it; `turn` counts them, so the same kind landing twice is said twice.
  const [recorded, setRecorded] = useState<Ended>(ended);
  const [landed, setLanded] = useState<{ kind: AutopilotLanded; turn: number } | null>(null);
  if (recorded.bug !== ended.bug || recorded.heal !== ended.heal || recorded.scout !== ended.scout) {
    setRecorded(ended);
    // A new id among the ended is the news; a first reading, or an id that left (a walk a day old), is not.
    const news = KINDS.find((kind) => {
      const before = recorded[kind];
      const now = ended[kind];
      if (before === null || now === null || now === '') return false;
      const had = new Set(before.split(' '));
      return now.split(' ').some((id) => !had.has(id));
    });
    if (news !== undefined) setLanded((held) => ({ kind: news, turn: (held?.turn ?? 0) + 1 }));
  }

  const turn = landed?.turn ?? 0;
  const kind = landed?.kind ?? null;
  useEffect(() => {
    if (kind === null) return undefined;
    if (kind === 'bug') void playNotificationSound({ sound: 'bugFixed' });
    if (kind === 'heal') void playNotificationSound({ sound: 'healLanded' });
    const timer = window.setTimeout(() => setLanded((held) => (held !== null && held.turn === turn ? null : held)), LANDED_MS);
    return () => window.clearTimeout(timer);
  }, [kind, turn]);

  return useMemo(() => ({ working, landed: kind }), [working, kind]);
}
