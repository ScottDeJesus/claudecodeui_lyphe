import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { NoteRow } from '@/modules/daybook-feedback/NoteRow';
import type { GinaNote, GinaNotesState } from '@/shared/daybook-feedback-types';
import { Rule } from '@/shared/ui';

type NoteListProps = {
  /** The waiting notes, oldest first. */
  waiting: GinaNote[];
  /** The decided ones, newest first; empty under Waiting. */
  decided: GinaNote[];
  state: GinaNotesState;
  now: number;
  onOpen: (id: number) => void;
};

/**
 * THE LIST. Under Waiting, the waiting notes alone, oldest first: the filter already names them, so no heading
 * repeats it. Under All two parts, each under its Rule with its count: Waiting first, then Decided, newest first; a
 * part with nothing in it is not drawn.
 *
 * Used by this module's root, `GinaView`, once the read has answered with notes.
 */
export function NoteList({ waiting, decided, state, now, onOpen }: NoteListProps) {
  if (state === 'waiting') return <Rows notes={waiting} now={now} onOpen={onOpen} />;
  return (
    <div className="flex min-w-0 flex-col gap-6">
      {waiting.length > 0 && <Part kind="waiting" notes={waiting} now={now} onOpen={onOpen} />}
      {decided.length > 0 && <Part kind="decided" notes={decided} now={now} onOpen={onOpen} />}
    </div>
  );
}

type PartProps = { kind: 'waiting' | 'decided'; notes: GinaNote[]; now: number; onOpen: (id: number) => void };

/** One part of All: its Rule, then its rows. */
function Part({ kind, notes, now, onOpen }: PartProps) {
  const { t } = useTranslation();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-2" data-gina-part={kind}>
      <Rule id={headingId}>{t(`cerberus.gina.list.${kind}`, { n: notes.length })}</Rule>
      <Rows notes={notes} now={now} onOpen={onOpen} />
    </section>
  );
}

/** The rows, hairline between each. */
function Rows({ notes, now, onOpen }: { notes: GinaNote[]; now: number; onOpen: (id: number) => void }) {
  return (
    <ul className="m-0 flex list-none flex-col divide-y divide-border border-y border-border p-0" data-gina-list>
      {notes.map((note) => <NoteRow key={note.id} note={note} now={now} onOpen={onOpen} />)}
    </ul>
  );
}
