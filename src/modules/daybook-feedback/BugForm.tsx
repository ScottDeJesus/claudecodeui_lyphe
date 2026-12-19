import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { ActFoot } from '@/modules/daybook-feedback/ActFoot';
import type { GinaActState } from '@/modules/daybook-feedback/utils/ginaModel';
import { bugDraft } from '@/modules/daybook-feedback/utils/ginaWords';
import type { GinaBugBody, GinaNote, GinaPriority } from '@/shared/daybook-feedback-types';
import { Field, Input, SegmentedControl, TextArea } from '@/shared/ui';

type BugFormProps = {
  note: GinaNote;
  act: GinaActState;
  onFile: (id: number, body: GinaBugBody) => void;
  onCancel: () => void;
};

const PRIORITIES: GinaPriority[] = ['low', 'medium', 'high'];
const TITLE_MAX = 200;
const WORDS_MAX = 8000;

/**
 * BUG: the ticket as it will be filed on Gina's board, prefilled and his to edit. The title is her first sentence cut
 * to 200 characters, the priority medium, and the words hers verbatim with when she sent them, where she was and who
 * sent it through which door under them.
 *
 * Used by this module's `NoteSheet`, in place of the three acts.
 */
export function BugForm({ note, act, onFile, onCancel }: BugFormProps) {
  const { t } = useTranslation();
  const b = 'cerberus.gina.bug';
  const id = useId();
  const [draft, setDraft] = useState<GinaBugBody>(() => bugDraft(note));
  const running = act.phase === 'running';
  const ready = draft.title.trim() !== '' && draft.words.trim() !== '';

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onFile(note.id, { ...draft, title: draft.title.trim(), words: draft.words.trim() });
  };

  return (
    <form className="flex min-w-0 flex-col gap-4" onSubmit={submit} aria-busy={running} data-gina-form="bug">
      <Field label={t(`${b}.title`)} htmlFor={`${id}-title`} helper={t('cerberus.gina.form.count', { n: draft.title.length, max: TITLE_MAX })}>
        <Input
          id={`${id}-title`}
          aria-describedby={`${id}-title-helper`}
          value={draft.title}
          maxLength={TITLE_MAX}
          disabled={running}
          className="max-md:h-11"
          onChange={(event) => setDraft({ ...draft, title: event.target.value })}
        />
      </Field>
      <Field label={t(`${b}.priority`)}>
        <SegmentedControl
          label={t(`${b}.priority`)}
          options={PRIORITIES.map((value) => ({ value, label: t(`${b}.priorities.${value}`) }))}
          value={draft.priority}
          onChange={(value) => setDraft({ ...draft, priority: value as GinaPriority })}
        />
      </Field>
      <Field label={t(`${b}.words`)} htmlFor={`${id}-words`} helper={t(`${b}.wordsHelper`)}>
        <TextArea
          id={`${id}-words`}
          aria-describedby={`${id}-words-helper`}
          value={draft.words}
          rows={9}
          maxLength={WORDS_MAX}
          disabled={running}
          onChange={(event) => setDraft({ ...draft, words: event.target.value })}
        />
      </Field>
      <ActFoot kind="bug" act={act} ready={ready} onCancel={onCancel} />
    </form>
  );
}
