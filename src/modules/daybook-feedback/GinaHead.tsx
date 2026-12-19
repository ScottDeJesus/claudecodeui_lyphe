import { RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { GinaRead } from '@/modules/daybook-feedback/utils/ginaModel';
import { agoWords } from '@/modules/daybook-feedback/utils/ginaWords';
import type { GinaNotesState } from '@/shared/daybook-feedback-types';
import type { Tone } from '@/shared/types';
import { Button, IconWord, SegmentedControl } from '@/shared/ui';

type GinaHeadProps = {
  /** The face's heading id: the section is named by it. */
  headingId: string;
  read: GinaRead;
  /** When the longest-waiting note was sent, ISO 8601; null when none waits. */
  oldest: string | null;
  /** How many decided notes the list holds (under All). */
  decided: number;
  state: GinaNotesState;
  /** The clock the oldest note's age is counted from, epoch ms. */
  now: number;
  onState: (state: GinaNotesState) => void;
  onRefresh: () => void;
};

const STATES: GinaNotesState[] = ['waiting', 'all'];

/**
 * THE FACE'S HEAD, ranked under the tab's own header: a section's heading, in the serif the tab's inner pieces use.
 *
 * On the left the answer, its italic accent in the state's tone: "Gina has *3 notes waiting*" (warn: his to decide),
 * "Gina has *nothing waiting*" (positive), "Gina has *sent nothing yet*" (neutral), "Gina's notes *can't be read*"
 * (warn). Under it what the answer is compared to: how long the top note has waited, or where the decided ones are.
 * On the right, wrapping under it on a phone: Waiting · All, and Refresh.
 *
 * Used by this module's root, `GinaView`, at its top.
 */
export function GinaHead({ headingId, read, oldest, decided, state, now, onState, onRefresh }: GinaHeadProps) {
  const { t, i18n } = useTranslation();
  const h = 'cerberus.gina.head';

  const headline: { lead: string; accent: string | null; tone: Tone } = read.phase === 'loading'
    ? { lead: t(`${h}.reading`), accent: null, tone: 'neutral' }
    : read.phase === 'trouble'
      ? { lead: t(`${h}.troubleLead`), accent: t(`${h}.troubleAccent`), tone: 'warn' }
      : read.waiting > 0
        ? { lead: t(`${h}.lead`), accent: t(`${h}.waiting`, { count: read.waiting }), tone: 'warn' }
        : state === 'all' && read.notes.length === 0
          ? { lead: t(`${h}.lead`), accent: t(`${h}.nothingYet`), tone: 'neutral' }
          : { lead: t(`${h}.lead`), accent: t(`${h}.noneWaiting`), tone: 'positive' };

  const summary = read.phase !== 'ready'
    ? null
    : read.waiting > 0 && oldest !== null
      ? t(`${h}.oldest`, { ago: agoWords(oldest, now, i18n.language) })
      : state === 'waiting'
        ? t(`${h}.decidedUnderAll`)
        : decided > 0
          ? t(`${h}.decided`, { n: decided })
          : t(`${h}.arrive`);

  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 max-md:flex-col max-md:items-start" data-gina-head>
      <div className="flex min-w-0 flex-col gap-1.5">
        <h2 id={headingId} className="font-serif text-[length:clamp(21px,5.6cqi,24px)] font-normal leading-1.15 text-foreground">
          {/* Keyed by its words, so a headline that changes rises in afresh, as the tab's own header does. */}
          <span key={`${headline.lead}|${headline.accent ?? ''}`} className="inline-block motion-safe:animate-shape-rise">
            {headline.lead}
            {headline.accent !== null && (
              <>
                {' '}
                <em data-tone={headline.tone} className="text-tone-ink italic">{headline.accent}</em>
              </>
            )}
          </span>
        </h2>
        {summary !== null && <p className="text-[13.5px] text-muted-foreground" data-gina-summary>{summary}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <SegmentedControl
          label={t(`${h}.which`)}
          options={STATES.map((value) => ({ value, label: t(`${h}.states.${value}`) }))}
          value={state}
          onChange={(value) => onState(value as GinaNotesState)}
        />
        <Button variant="outline" size="sm" className="h-8 flex-none max-md:h-11 finger:size-11 finger:px-0" aria-label={t(`${h}.refresh`)} title={t(`${h}.refresh`)} onClick={onRefresh} data-gina-refresh>
          <IconWord icon={RefreshCw} word={t(`${h}.refresh`)} />
        </Button>
      </div>
    </header>
  );
}
