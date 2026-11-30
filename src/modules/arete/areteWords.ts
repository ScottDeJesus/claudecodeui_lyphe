import type { TFunction } from 'i18next';

import { firstLine } from '@/modules/arete/areteModel';
import { saySchedule } from '@/modules/rnd';
import type { AreteGround, AretePicture, AreteStanding, AreteTicket } from '@/shared/arete-types';
import type { RndSchedule } from '@/shared/rnd-types';
import type { Tone } from '@/shared/types';
import { formatRelativeTime } from '@/shared/utils';

/** The closes the station knows, said to him in his own words; any other is the dispatcher's sentence as it wrote it. */
const CLOSES: Record<string, string | undefined> = {
  'stopped by the operator': 'arete.head.why.stopped',
  'ticket limit reached': 'arete.head.why.tickets',
};

function closeSaid(why: string, t: TFunction): string {
  const known = CLOSES[why];
  return known === undefined ? t('arete.head.why.other', { why }) : t(known);
}

/**
 * THE HEAD'S LINE, the first of these that holds: a run is out (the project she is in, the minutes left, the tickets filed); no
 * project is switched on; she has never gone out; her last run, said by when it opened, and why it closed.
 */
export function headLine(picture: AretePicture, t: TFunction): string {
  const { out, last } = picture.run;
  if (out !== null) {
    const left = t('arete.head.minutesLeft', { count: out.minutes_left });
    const filed = t('arete.head.filed', { count: out.filed });
    return out.sitting === null ? t('arete.head.out', { left, filed }) : t('arete.head.outIn', { project: out.sitting.project, left, filed });
  }
  if (!picture.settings.projects.some((project) => project.scouts)) return t('arete.head.noProjects');
  if (last === null) return t('arete.head.never');
  const ago = formatRelativeTime(last.opened_at);
  const filed = t('arete.head.filed', { count: last.filed });
  return last.why === null ? t('arete.head.lastNoWhy', { ago, filed }) : t('arete.head.last', { ago, filed, why: closeSaid(last.why, t) });
}

/** Beside the line: when she next goes out by herself, in the schedule's own words. */
export function scheduleLine(schedule: RndSchedule, t: TFunction, language: string): string {
  return schedule.frequency === 'off' ? t('arete.schedule.off') : t('arete.schedule.next', { when: saySchedule(schedule, t, language) });
}

/**
 * A standing's colour. Only one asks for him: a ticket Athena could not judge. Won't do is a decision she made, so it is
 * neutral and never red; to do is the good news.
 */
export const STANDING_TONE: Record<AreteStanding, Tone> = {
  awaiting: 'neutral',
  judging: 'info',
  todo: 'positive',
  wont_do: 'neutral',
  unjudged: 'warn',
  by_hand: 'neutral',
};

/** The line under a ticket's title: the first line of Athena's reasoning, or what happened in its place; null while she has not answered. */
export function reasoningOf(ticket: AreteTicket, t: TFunction): string | null {
  const line = firstLine(ticket.why);
  switch (ticket.standing) {
    case 'todo':
    case 'wont_do':
      return line === null ? null : t('arete.tickets.why.athena', { line });
    case 'unjudged':
      return line === null ? t('arete.tickets.why.unjudgedBare') : t('arete.tickets.why.unjudged', { line });
    case 'by_hand':
      return t('arete.tickets.why.byHand');
    default:
      return null;
  }
}

/** How far through a project's pass she is, or null where she has not started one. */
export function groundLine(ground: AreteGround, t: TFunction, language: string): string | null {
  if (ground.total === 0 || (ground.covered === 0 && ground.skipped === 0)) return null;
  const said = (value: number) => value.toLocaleString(language);
  const parts = [t('arete.ground.covered', { covered: said(ground.covered), total: said(ground.total) })];
  if (ground.skipped > 0) parts.push(t('arete.ground.skipped', { n: said(ground.skipped) }));
  parts.push(ground.open > 0 ? t('arete.ground.open', { n: said(ground.open) }) : t('arete.ground.allReached'));
  return parts.join(' · ');
}
