import { Archive, Bug, ChevronRight, Lightbulb } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { firstLine, outcomeWords, whenWords } from '@/modules/daybook-feedback/utils/ginaWords';
import type { GinaAct, GinaNote } from '@/shared/daybook-feedback-types';
import type { Tone } from '@/shared/types';

type NoteRowProps = {
  note: GinaNote;
  /** The minute the age is counted from, epoch ms. */
  now: number;
  onOpen: (id: number) => void;
};

/** Each decision's mark and tone: what it became now lives elsewhere (info); set aside is done with (neutral). */
const BECAME: Record<GinaAct, { icon: typeof Bug; tone: Tone }> = {
  bug: { icon: Bug, tone: 'info' },
  feature: { icon: Lightbulb, tone: 'info' },
  aside: { icon: Archive, tone: 'neutral' },
};

/**
 * ONE NOTE: a row of the list and the press that opens it. Her first line (two lines at most, the whole line in its
 * title), when she sent it and how long ago, and for a decided note what it became, by the title he gave it, never a
 * ticket number or a plan name (INV-76). A waiting row carries no mark: its part, or the Waiting filter, says so.
 *
 * Used by this module's `NoteList`.
 */
export function NoteRow({ note, now, onOpen }: NoteRowProps) {
  const { t, i18n } = useTranslation();
  const line = firstLine(note.words);
  const outcome = note.outcome;
  const Became = outcome === null ? null : BECAME[outcome.act].icon;

  return (
    <li className="m-0">
      <button
        type="button"
        onClick={() => onOpen(note.id)}
        className="flex min-h-11 w-full items-start gap-3 px-1 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        data-gina-row={note.id}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="line-clamp-2 text-[15px] leading-snug font-medium break-words text-foreground" title={line} data-cut="intended">{line}</span>
          <span className="text-xs text-muted-foreground">{whenWords(note.sent_at, now, i18n.language)}</span>
          {outcome !== null && Became !== null && (
            <span data-tone={BECAME[outcome.act].tone} className="flex min-w-0 items-center gap-1.5 text-xs text-tone-ink">
              <Became className="size-3.5 flex-none" aria-hidden="true" />
              <span className="min-w-0 break-words">{outcomeWords(t, outcome)}</span>
            </span>
          )}
        </span>
        <ChevronRight className="mt-0.5 size-4 flex-none text-muted-foreground" aria-hidden="true" />
      </button>
    </li>
  );
}
