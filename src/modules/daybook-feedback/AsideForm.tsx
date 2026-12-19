import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { ActFoot } from '@/modules/daybook-feedback/ActFoot';
import type { GinaActState } from '@/modules/daybook-feedback/utils/ginaModel';
import type { GinaAsideBody, GinaNote } from '@/shared/daybook-feedback-types';
import { Field, Input } from '@/shared/ui';

type AsideFormProps = {
  note: GinaNote;
  act: GinaActState;
  onAside: (id: number, body: GinaAsideBody) => void;
  onCancel: () => void;
};

const LINE_MAX = 500;

/**
 * SET ASIDE: the note is read and nothing is made of it, with his line on why if he gives one. Nothing else is asked.
 *
 * Used by this module's `NoteSheet`, in place of the three acts.
 */
export function AsideForm({ note, act, onAside, onCancel }: AsideFormProps) {
  const { t } = useTranslation();
  const id = useId();
  const [line, setLine] = useState('');
  const running = act.phase === 'running';

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onAside(note.id, line.trim() === '' ? {} : { note: line.trim() });
  };

  return (
    <form className="flex min-w-0 flex-col gap-4" onSubmit={submit} aria-busy={running} data-gina-form="aside">
      <Field label={t('cerberus.gina.aside.line')} htmlFor={`${id}-line`} helper={t('cerberus.gina.form.count', { n: line.length, max: LINE_MAX })}>
        <Input
          id={`${id}-line`}
          aria-describedby={`${id}-line-helper`}
          value={line}
          maxLength={LINE_MAX}
          disabled={running}
          className="max-md:h-11"
          onChange={(event) => setLine(event.target.value)}
        />
      </Field>
      <ActFoot kind="aside" act={act} ready onCancel={onCancel} />
    </form>
  );
}
