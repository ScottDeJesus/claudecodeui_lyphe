import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { CaseWordBadge } from '@/modules/test-suite/CaseWordBadge';
import { useSuiteCase } from '@/modules/test-suite/hooks/useSuiteCase';
import { RUN_WORD_KEYS, RUN_WORD_TONES, TRIGGER_KEYS } from '@/modules/test-suite/suiteWords';
import type { CaseKey } from '@/modules/test-suite/suiteWords';
import { useHostWindow } from '@/shared/context/HostWindowContext';
import type { CaseTriage, CaseWhole } from '@/shared/test-suite-types';
import type { TimelineEvent, Tone } from '@/shared/types';
import { Badge, Banner, buttonVariants, Collapsible, CollapsibleTrigger, FoldChevron, KeyValueList, Rule, Sheet, Shimmer, Timeline } from '@/shared/ui';
import { cn, formatRelativeTime, formatShortDate, resizeObserverIn } from '@/shared/utils';

/**
 * ONE CASE, WHOLE, in a sheet over the view that listed it: its sentence under its word, its facts, what it protects,
 * every run of its check newest first, and what triage ruled.
 *
 * A FEATURE, AN EPIC AND A CARD ARE THEIR TITLES, never an id. A title is a sentence, so it wraps inside its row of the
 * facts instead of being cut at one line.
 *
 * A RUN OPENS to how long it took and its exit code; its word, what started it, when, and what it saw stand on the row.
 *
 * A RULING'S NOTE past four lines is folded, its whole one press away; the fold is measured, never guessed from a count.
 */

type CaseSheetProps = {
  /** The case whose sheet is open, or null when none is. */
  openKey: CaseKey | null;
  /** Moves each time a new reading lands; the read follows it while the sheet is open. */
  turn: number;
  onClose: () => void;
};

const CAUSE_KEYS: Record<CaseTriage['cause'], string> = {
  regression: 'testSuite.sheet.cause.regression',
  outdated: 'testSuite.sheet.cause.outdated',
  flaky: 'testSuite.sheet.cause.flaky',
};

/** A regression is the ruling that asks for work, so it alone wears amber. */
const CAUSE_TONES: Record<CaseTriage['cause'], Tone> = { regression: 'warn', outdated: 'neutral', flaky: 'neutral' };

/**
 * A ruling's note, held to four lines with its whole one press away. Whether four lines hold it depends on the sheet's
 * width, so it is measured (again whenever the note's box changes), as the case's sentence is: the press is drawn only
 * where something is cut.
 */
function TriageNote({ note }: { note: string }) {
  const { t } = useTranslation();
  const hostWindow = useHostWindow();
  const textId = useId();
  const textRef = useRef<HTMLParagraphElement | null>(null);
  const [whole, setWhole] = useState(false);
  const [cut, setCut] = useState(false);

  useLayoutEffect(() => {
    const text = textRef.current;
    if (text === null || whole) return undefined;
    const measure = () => setCut(text.scrollHeight > text.clientHeight + 1);
    measure();
    const observer = resizeObserverIn(hostWindow, measure);
    observer?.observe(text);
    return () => observer?.disconnect();
  }, [hostWindow, note, whole]);

  return (
    <Collapsible open={whole} onOpenChange={setWhole} className="flex min-w-0 flex-col items-start">
      <p id={textId} ref={textRef} className={cn('text-sm break-words whitespace-pre-wrap text-foreground', !whole && 'line-clamp-4')} data-cut={whole ? undefined : 'intended'}>
        {note}
      </p>
      {(cut || whole) && (
        <CollapsibleTrigger aria-controls={textId} className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), '-ml-3 finger:h-11')}>
          <FoldChevron collapsed={!whole} />
          {whole ? t('testSuite.sheet.noteLess') : t('testSuite.sheet.noteWhole')}
        </CollapsibleTrigger>
      )}
    </Collapsible>
  );
}

function CaseWholeBody({ whole }: { whole: CaseWhole }) {
  const { t } = useTranslation();
  const protectsId = useId();
  const checksId = useId();
  const triageId = useId();
  const wrap = (text: string | null): ReactNode => (text === null || text === '' ? '' : <span className="break-words whitespace-normal">{text}</span>);
  const took = (ms: number) => {
    if (ms < 1000) return t('testSuite.sheet.ms', { n: ms.toLocaleString() });
    if (ms < 60_000) return t('testSuite.sheet.s', { n: (ms / 1000).toFixed(1) });
    return t('testSuite.sheet.min', { m: Math.floor(ms / 60_000), s: Math.round((ms % 60_000) / 1000) });
  };
  const facts: Array<readonly [string, ReactNode]> = [
    [t('testSuite.sheet.facts.name'), wrap(whole.name)],
    [t('testSuite.sheet.facts.suite'), whole.suite],
    [t('testSuite.sheet.facts.area'), whole.area ?? ''],
    [t('testSuite.sheet.facts.file'), wrap(whole.file)],
    [t('testSuite.sheet.facts.writes'), whole.writes === 'live' ? t('testSuite.sheet.writesLive') : whole.writes === 'none' ? t('testSuite.sheet.writesNone') : ''],
    [t('testSuite.sheet.facts.feature'), wrap(whole.feature)],
    [t('testSuite.sheet.facts.epic'), wrap(whole.epic)],
    [t('testSuite.sheet.facts.card'), wrap(whole.card?.title ?? null)],
    [t('testSuite.sheet.facts.written'), formatShortDate(whole.created_at) ?? ''],
  ];
  const events: TimelineEvent[] = [...whole.runs]
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((run) => ({
      tone: RUN_WORD_TONES[run.word],
      source: t(TRIGGER_KEYS[run.trigger]),
      title: t(RUN_WORD_KEYS[run.word]),
      summary: run.saw ?? undefined,
      when: formatRelativeTime(run.at),
      meta: [run.duration_ms === null ? null : t('testSuite.sheet.took', { time: took(run.duration_ms) }), run.exit_code === null ? null : t('testSuite.sheet.exit', { code: run.exit_code })].filter((part) => part !== null).join(' · ') || undefined,
    }));

  return (
    <>
      <div className="flex min-w-0 flex-col items-start gap-2.5">
        <CaseWordBadge word={whole.word} />
        <p className="text-sm leading-relaxed break-words text-foreground">{whole.sentence}</p>
      </div>
      <KeyValueList items={facts} />
      <section className="flex min-w-0 flex-col gap-2" aria-labelledby={protectsId}>
        <Rule id={protectsId} level={3} end={whole.protects.length.toLocaleString()}>{t('testSuite.sheet.protects')}</Rule>
        {whole.protects.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t('testSuite.sheet.protectsNone')}</p>
        ) : (
          <ul className="flex min-w-0 flex-col gap-1">
            {whole.protects.map((path) => <li key={path} className="font-mono text-xs break-all text-foreground">{path}</li>)}
          </ul>
        )}
      </section>
      <section className="flex min-w-0 flex-col gap-2" aria-labelledby={checksId}>
        <Rule id={checksId} level={3} end={whole.runs.length.toLocaleString()}>{t('testSuite.sheet.checks')}</Rule>
        {events.length === 0 ? <p className="text-xs text-muted-foreground">{t('testSuite.sheet.checksNone')}</p> : <Timeline events={events} />}
      </section>
      <section className="flex min-w-0 flex-col gap-2" aria-labelledby={triageId}>
        <Rule id={triageId} level={3} end={whole.triage.length.toLocaleString()}>{t('testSuite.sheet.triage')}</Rule>
        {whole.triage.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t('testSuite.sheet.triageNone')}</p>
        ) : (
          <ul className="flex min-w-0 flex-col divide-y divide-border">
            {whole.triage.map((ruling) => (
              <li key={ruling.at} className="flex min-w-0 flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <Badge tone={CAUSE_TONES[ruling.cause]} variant={CAUSE_TONES[ruling.cause] === 'warn' ? undefined : 'outline'}>{t(CAUSE_KEYS[ruling.cause])}</Badge>
                  <span className="text-xs text-muted-foreground">{t('testSuite.sheet.ruledBy', { date: formatShortDate(ruling.at) ?? '—', by: ruling.by })}</span>
                </div>
                <TriageNote note={ruling.note} />
                {ruling.cure && <p className="text-xs text-muted-foreground">{t('testSuite.sheet.cureLaunched')}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

/** Rendered by TestSuiteTab, once, over whichever view is open. */
export function CaseSheet({ openKey, turn, onClose }: CaseSheetProps) {
  const { t } = useTranslation();
  const { whole, loading, error } = useSuiteCase(openKey, turn);
  return (
    <Sheet
      open={openKey !== null}
      onClose={onClose}
      title={t('testSuite.sheet.title')}
      width="min(680px, 100%)"
    >
      <div className="flex min-w-0 flex-col gap-6 pb-safe-area-inset-bottom" data-suite-sheet={whole !== null ? 'read' : error !== null ? 'unread' : 'reading'} aria-busy={loading || undefined}>
        {error !== null && <Banner tone="warn">{t('testSuite.sheet.failed', { error })}</Banner>}
        {whole === null && error === null && <Shimmer as="p" className="text-sm">{t('testSuite.sheet.reading')}</Shimmer>}
        {whole !== null && <CaseWholeBody whole={whole} />}
      </div>
    </Sheet>
  );
}
