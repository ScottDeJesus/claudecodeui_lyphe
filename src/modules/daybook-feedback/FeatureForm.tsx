import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { ActFoot } from '@/modules/daybook-feedback/ActFoot';
import { useGinaEpics } from '@/modules/daybook-feedback/hooks/useGinaEpics';
import { groupEpics, type GinaActState } from '@/modules/daybook-feedback/utils/ginaModel';
import { featureGoal, firstSentence } from '@/modules/daybook-feedback/utils/ginaWords';
import type { GinaFeatureBody, GinaNote } from '@/shared/daybook-feedback-types';
import { Banner, Field, Input, Select, TextArea } from '@/shared/ui';

type FeatureFormProps = {
  note: GinaNote;
  act: GinaActState;
  onMake: (id: number, body: GinaFeatureBody) => void;
  onCancel: () => void;
};

/** The roadmap lane's add fences (`roadmap-write.service.ts`, as `ItemDialog`'s FENCES meets them): a plan's title and its goal. */
const TITLE_MAX = 120;
const GOAL_MAX = 8000;

/**
 * FEATURE: an idea on the roadmap, under the epic he picks. The epics are every one the roadmap's picture holds that is
 * not complete, grouped by roadmap and then milestone, each named "Roadmap › Milestone › Epic" so the group reads in
 * the list and on the closed picker alike; the one last chosen for a Gina feature on this device is chosen first. The
 * title starts as her first sentence, the goal as her words and the line that says she sent them.
 *
 * Used by this module's `NoteSheet`, in place of the three acts.
 */
export function FeatureForm({ note, act, onMake, onCancel }: FeatureFormProps) {
  const { t } = useTranslation();
  const f = 'cerberus.gina.feature';
  const id = useId();
  const { epics, lastEpic, keepEpic } = useGinaEpics();
  const [picked, setPicked] = useState<string | null>(null);
  const [title, setTitle] = useState(() => firstSentence(note.words, TITLE_MAX));
  const [goal, setGoal] = useState(() => featureGoal(note));
  const ordered = epics === null ? [] : groupEpics(epics);
  const arc = picked ?? (ordered.some((epic) => epic.name === lastEpic) ? lastEpic : ordered[0]?.name) ?? '';
  const running = act.phase === 'running';
  const ready = ordered.some((epic) => epic.name === arc) && title.trim() !== '' && goal.trim() !== '';

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    keepEpic(arc);
    onMake(note.id, { arc, title: title.trim(), goal: goal.trim() });
  };

  return (
    <form className="flex min-w-0 flex-col gap-4" onSubmit={submit} aria-busy={running} data-gina-form="feature">
      <Field label={t(`${f}.epic`)}>
        {epics === null ? (
          <p className="m-0 text-sm text-muted-foreground" role="status">{t(`${f}.epicsReading`)}</p>
        ) : ordered.length === 0 ? (
          <Banner tone="info">
            <p className="text-sm font-medium">{t(`${f}.noEpicsTitle`)}</p>
            <p className="mt-0.5 text-xs">{t(`${f}.noEpicsHelp`)}</p>
          </Banner>
        ) : (
          <Select
            ariaLabel={t(`${f}.epic`)}
            options={ordered.map((epic) => ({ value: epic.name, label: `${epic.roadmap} › ${epic.milestone} › ${epic.title}` }))}
            value={arc}
            onChange={setPicked}
            disabled={running}
          />
        )}
      </Field>
      <Field label={t(`${f}.title`)} htmlFor={`${id}-title`} helper={t('cerberus.gina.form.count', { n: title.length, max: TITLE_MAX })}>
        <Input
          id={`${id}-title`}
          aria-describedby={`${id}-title-helper`}
          value={title}
          maxLength={TITLE_MAX}
          disabled={running}
          className="max-md:h-11"
          onChange={(event) => setTitle(event.target.value)}
        />
      </Field>
      <Field label={t(`${f}.goal`)} htmlFor={`${id}-goal`} helper={t(`${f}.goalHelper`)}>
        <TextArea id={`${id}-goal`} aria-describedby={`${id}-goal-helper`} value={goal} rows={7} maxLength={GOAL_MAX} disabled={running} onChange={(event) => setGoal(event.target.value)} />
      </Field>
      <ActFoot kind="feature" act={act} ready={ready} onCancel={onCancel} />
    </form>
  );
}
