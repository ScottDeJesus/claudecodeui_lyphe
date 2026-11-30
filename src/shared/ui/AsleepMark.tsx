import { cn } from '@/shared/utils';

type AsleepMarkProps = {
  /** Taken so the mark can stand wherever a glyph does (`EmptyState`'s `icon`); the mark keeps its own size, so a size here is not read. */
  className?: string;
};

/**
 * THE MARK OF A PLACE THAT IS NOT ANSWERING: a closed eye in a ring, with a breath rising from it. The ring breathes slowly and the
 * two small strokes over it come and go in turn, so a page whose service is down reads as asleep and waiting, not as broken. With
 * reduced motion it holds still.
 *
 * It says nothing by itself (`aria-hidden`): the title and the service's own sentence beside it are what is said, and the press
 * under them asks again. Handed to `EmptyState` as its `icon` by every page's "could not be read" screen (R&D, Arete, Heal, the
 * Bugs board and its dashboard, Memory, Notes, Follow-ups, Analytics and the three spend views), so they all wear one face.
 *
 * Paint: `verve/feedback.css` (`.vv-asleep`).
 */
export function AsleepMark({ className }: AsleepMarkProps) {
  return (
    <svg className={cn('vv-asleep', className)} width={28} height={28} viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <circle className="vv-asleep__ring" cx="13" cy="16" r="9" />
      <path className="vv-asleep__eye" d="M8.5 16q4.5 3.6 9 0" />
      <path className="vv-asleep__breath" d="M17.5 3h4l-4 4h4" />
      <path className="vv-asleep__breath" d="M23 9h2.6l-2.6 2.6h2.6" />
    </svg>
  );
}
