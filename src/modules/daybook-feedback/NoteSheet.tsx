import { Archive, Bug, Lightbulb } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { AsideForm } from '@/modules/daybook-feedback/AsideForm';
import { BugForm } from '@/modules/daybook-feedback/BugForm';
import { FeatureForm } from '@/modules/daybook-feedback/FeatureForm';
import type { GinaActState } from '@/modules/daybook-feedback/utils/ginaModel';
import { doorWords, outcomeWords, sentDay, whenWords, whereRows } from '@/modules/daybook-feedback/utils/ginaWords';
import type { GinaAct, GinaAsideBody, GinaBugBody, GinaFeatureBody, GinaNote } from '@/shared/daybook-feedback-types';
import { Button, KeyValueList, Rule, Sheet } from '@/shared/ui';

type NoteSheetProps = {
  note: GinaNote;
  now: number;
  /** The face's act state: the open form's foot speaks it. */
  act: GinaActState;
  onClose: () => void;
  onBug: (id: number, body: GinaBugBody) => void;
  onFeature: (id: number, body: GinaFeatureBody) => void;
  onAside: (id: number, body: GinaAsideBody) => void;
  /** Lets go of the last act's answer (a refusal, a 502) when another form is chosen or this one is left. */
  onClearAct: () => void;
};

/** The three acts, in the order he weighs them. */
const ACTS = [
  { act: 'bug', icon: Bug },
  { act: 'feature', icon: Lightbulb },
  { act: 'aside', icon: Archive },
] as const;

/**
 * ONE NOTE, in the shared Sheet over the tab: one at a time, closed by Escape, its ✕ or a press on the scrim.
 *
 * Her words come first and whole, quoted in the serif: they are what he is deciding on. Under them the facts (when,
 * who, through which door), then where she was, in words. Last, the decision: while the note waits, the three acts
 * (Bug, Feature, Set aside), each opening its form in place of the three; once decided, what it became, by its title,
 * with his line on an aside and who decided it when.
 *
 * Used by this module's root, `GinaView`, which mounts it only while a note is open.
 */
export function NoteSheet({ note, now, act, onClose, onBug, onFeature, onAside, onClearAct }: NoteSheetProps) {
  const { t, i18n } = useTranslation();
  const s = 'cerberus.gina.sheet';
  const [form, setForm] = useState<GinaAct | null>(null);
  const choose = (next: GinaAct | null) => {
    onClearAct();
    setForm(next);
  };
  const where = whereRows(t, note.context, i18n.language);
  const outcome = note.outcome;

  return (
    <Sheet open onClose={onClose} title={t(`${s}.title`)} width="min(640px, 100%)">
      <div className="flex min-w-0 flex-col gap-[22px] pb-safe-area-inset-bottom" data-gina-sheet={note.id}>
        <blockquote className="m-0 border-l-2 border-border pl-4 font-serif text-[17px] leading-normal break-words whitespace-pre-wrap text-foreground" data-gina-words>
          {note.words}
        </blockquote>
        <KeyValueList
          labelWidth="fit"
          items={[
            [t(`${s}.sent`), whenWords(note.sent_at, now, i18n.language)],
            [t(`${s}.from`), note.email],
            [t(`${s}.through`), doorWords(t, note.door)],
          ]}
        />
        <SheetSection title={t(`${s}.where`)}>
          {where.length > 0
            ? <KeyValueList labelWidth="fit" items={where} />
            : <p className="m-0 text-sm text-muted-foreground">{t(`${s}.whereNone`)}</p>}
        </SheetSection>
        {outcome !== null ? (
          <SheetSection title={t(`${s}.became`)}>
            <p data-tone={outcome.act === 'aside' ? 'neutral' : 'info'} className="m-0 text-[15px] font-medium text-tone-ink" data-gina-became={outcome.act}>
              {outcomeWords(t, outcome)}
            </p>
            {outcome.note !== null && <p className="m-0 text-sm text-foreground">{t(`${s}.asideNote`, { note: outcome.note })}</p>}
            <p className="m-0 text-xs text-muted-foreground">{t(`${s}.decidedBy`, { by: outcome.by, when: sentDay(outcome.at, i18n.language) })}</p>
          </SheetSection>
        ) : (
          <SheetSection title={t(`${s}.decide`)}>
            {form === null && (
              <>
                <p className="m-0 text-sm text-muted-foreground">{t(`${s}.decideHint`)}</p>
                <div className="flex flex-wrap gap-2.5" data-gina-acts>
                  {ACTS.map(({ act: kind, icon: Icon }) => (
                    <Button key={kind} variant="outline" className="h-10 max-md:h-11" onClick={() => choose(kind)} data-gina-act={kind}>
                      <span className="inline-flex items-center gap-2">
                        <Icon className="size-4 flex-none" aria-hidden="true" />
                        {t(`${s}.acts.${kind}`)}
                      </span>
                    </Button>
                  ))}
                </div>
              </>
            )}
            {form === 'bug' && <BugForm note={note} act={act} onFile={onBug} onCancel={() => choose(null)} />}
            {form === 'feature' && <FeatureForm note={note} act={act} onMake={onFeature} onCancel={() => choose(null)} />}
            {form === 'aside' && <AsideForm note={note} act={act} onAside={onAside} onCancel={() => choose(null)} />}
          </SheetSection>
        )}
      </div>
    </Sheet>
  );
}

/** One of the sheet's sections: its Rule, then what it holds. */
function SheetSection({ title, children }: { title: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-2.5">
      <Rule id={headingId}>{title}</Rule>
      {children}
    </section>
  );
}
