import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { CaseSentence } from '@/modules/test-suite/CaseSentence';
import { CaseWordBadge } from '@/modules/test-suite/CaseWordBadge';
import { RUN_WORD_KEYS, RUN_WORD_TONES, TRIGGER_KEYS } from '@/modules/test-suite/suiteWords';
import type { CaseKey } from '@/modules/test-suite/suiteWords';
import type { CaseListed } from '@/shared/test-suite-types';
import { Badge, Button } from '@/shared/ui';
import { formatRelativeTime } from '@/shared/utils';

/**
 * ONE CASE, AS A ROW. A case is its sentence: no name, no id. The row leads with the case's word (the default) or,
 * on the Checks view, with its newest check: the run's word, when it ran and what started it.
 *
 * THE WHOLE ROW IS ONE PRESS, at least 44 px tall, that opens the case's sheet, where the sentence stands whole. So
 * the sentence's own fold is not drawn in a row: two presses to one sentence are one too many, and the fold would lie
 * over the row's press. The sentence is still held to three lines, and that cut is meant.
 *
 * The press is the kit's Button, stretched under the row's words, which let the pointer through to it: a press
 * cannot hold the sentence's own markup. It reaches 12 px past the words on each side, inside the pane's gutter, so its
 * hover wash and its focus ring stand off the text. The kit has no row that is one press; that stands as a ruling for the designer.
 *
 * WHAT A RUN SAW is quoted under the sentence and held to two lines; the sheet has it whole.
 */

type CaseRowProps = {
  /** The case, as the door listed it. */
  item: CaseListed;
  /** What the row leads with: the case's word, or its newest check. */
  lead?: 'word' | 'check';
  /** Opens the case's sheet. */
  onOpen: (key: CaseKey) => void;
  /** One more line under the row's own: where a regression's cure stands. */
  children?: ReactNode;
};

/** How much of the sentence names the row's press aloud. */
const SPOKEN_CHARS = 90;

/** Rendered by the three views, once per case they list. */
export function CaseRow({ item, lead = 'word', onOpen, children }: CaseRowProps) {
  const { t } = useTranslation();
  const run = item.newest_run;
  const spoken = item.sentence.length > SPOKEN_CHARS ? item.sentence.slice(0, SPOKEN_CHARS).trimEnd() + '…' : item.sentence;
  const where = item.suite + ' · ' + (item.area ?? t('testSuite.noArea'));
  const writesLive = item.writes === 'live' && <Badge tone="neutral" variant="outline">{t('testSuite.row.writesLive')}</Badge>;
  const saw = run !== null && run.saw !== null && run.saw !== '' && (
    <p className="line-clamp-2 border-l-2 border-border pl-2.5 text-xs leading-relaxed break-words text-muted-foreground" data-cut="intended">
      {t('testSuite.row.saw', { saw: run.saw })}
    </p>
  );

  return (
    <li className="relative flex min-h-11 min-w-0 flex-col justify-center py-3" data-suite-case={item.word}>
      <Button
        variant="ghost"
        className="absolute -inset-x-3 inset-y-0 h-full w-auto p-0"
        aria-label={t('testSuite.row.open', { sentence: spoken })}
        onClick={() => onOpen({ suite: item.suite, name: item.name })}
      />
      <div className="pointer-events-none relative flex min-w-0 flex-col gap-1.5">
        {lead === 'word' ? (
          <>
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <CaseWordBadge word={item.word} />
              {writesLive}
            </div>
            <div className="min-w-0 [&_button[aria-expanded]]:hidden" data-cut="intended">
              <CaseSentence sentence={item.sentence} />
            </div>
            <p className="text-xs break-words text-muted-foreground">
              {where} · {run === null ? t('testSuite.row.noRun') : t('testSuite.row.checked', { when: formatRelativeTime(run.at) })}
            </p>
            {saw}
          </>
        ) : (
          <>
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              {run === null ? (
                <Badge tone="neutral" variant="outline" className="border-dashed">{t('testSuite.row.noRun')}</Badge>
              ) : (
                <>
                  <Badge tone={RUN_WORD_TONES[run.word]} variant={RUN_WORD_TONES[run.word] === 'warn' ? undefined : 'outline'}>{t(RUN_WORD_KEYS[run.word])}</Badge>
                  <span className="text-xs text-muted-foreground tabular-nums">{t('testSuite.row.checkLed', { when: formatRelativeTime(run.at), trigger: t(TRIGGER_KEYS[run.trigger]) })}</span>
                </>
              )}
            </div>
            {saw}
            <div className="min-w-0 [&_button[aria-expanded]]:hidden" data-cut="intended">
              <CaseSentence sentence={item.sentence} />
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <p className="text-xs break-words text-muted-foreground">{where}</p>
              {writesLive}
            </div>
          </>
        )}
        {children}
      </div>
    </li>
  );
}
