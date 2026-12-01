import { X } from 'lucide-react';
import { useState } from 'react';

import { useAreteWords } from '@/modules/arete/areteLine';
import { Button, Field, Input } from '@/shared/ui';

export type GlobListProps = {
  /** Which list of the sweep's map this is. */
  where: 'include' | 'exclude';
  id: string;
  label: string;
  helper: string;
  /** What an empty list means, said in its place. */
  empty: string;
  /** A pattern of the kind this list takes, shown while nothing is typed. */
  example: string;
  globs: string[];
  /** A change of the sheet is out: every control waits. */
  busy: boolean;
  /** The dispatcher's sentence for the last change of this list it refused, or null. */
  refusal: string | null;
  /** The whole list, after one pattern was added or taken out. */
  onCommit: (globs: string[]) => void;
};

/**
 * ONE LIST OF FILE PATTERNS of the sweep's map: a pattern is typed and added with Enter or Add, and each one stands on its own
 * row with its way out. Every add and every removal hands the whole list, saved as it is made; a pattern already in the list
 * is not added twice. The field keeps a typed pattern until the list carries it, so a refused one stays over its sentence; a
 * pattern taken out goes back into the field, so Add is its way back. An empty list says what that means.
 *
 * Rendered by AreteSettingsSheet, twice: the files a sweep takes, and the files it leaves.
 */
export function GlobList({ where, id, label, helper, empty, example, globs, busy, refusal, onCommit }: GlobListProps) {
  const { t } = useAreteWords();
  const [draft, setDraft] = useState('');
  // The pattern an Add sent. The field keeps it until the list carries it, so a refused one still stands over its sentence.
  const [sent, setSent] = useState<string | null>(null);
  if (sent !== null && globs.includes(sent)) {
    setSent(null);
    if (draft.trim() === sent) setDraft('');
  }
  const typed = draft.trim();
  const isNew = typed !== '' && !globs.includes(typed);
  const add = () => {
    if (!isNew) return;
    onCommit([...globs, typed]);
    setSent(typed);
  };
  // A pattern taken out goes back into the field, so Add is its way back.
  const take = (glob: string) => {
    onCommit(globs.filter((each) => each !== glob));
    setSent(null);
    setDraft(glob);
  };
  return (
    <div className="flex flex-col gap-1" data-arete-globs={where}>
      <Field label={label} htmlFor={id} helper={helper} error={refusal ?? undefined}>
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <Input
              id={id}
              value={draft}
              placeholder={example}
              disabled={busy}
              invalid={refusal !== null}
              aria-describedby={id + '-helper'}
              className="font-mono finger:h-11"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                // An Enter that ends an IME composition is the composition's, not an add.
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) add();
              }}
            />
          </div>
          <Button variant="outline" size="sm" className="flex-none finger:h-11" disabled={busy || !isNew} onClick={add} data-arete-act={where}>
            {t('arete.settings.globAdd')}
          </Button>
        </div>
      </Field>
      {globs.length === 0 ? (
        <p className="pt-1 text-xs text-muted-foreground">{empty}</p>
      ) : (
        <ul className="flex flex-col" aria-label={label}>
          {globs.map((glob) => (
            <li key={glob} className="flex items-center gap-1 border-b border-border py-1 last:border-b-0">
              <span className="min-w-0 flex-1 font-mono text-xs break-all text-foreground">{glob}</span>
              <Button variant="ghost" size="icon" className="size-9 flex-none finger:size-11" disabled={busy} aria-label={t('arete.settings.globRemove', { glob })} title={t('arete.settings.globRemove', { glob })} onClick={() => take(glob)}>
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
