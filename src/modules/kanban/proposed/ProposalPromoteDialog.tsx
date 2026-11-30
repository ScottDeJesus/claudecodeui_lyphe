import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '@/shared/api';
import type { BugProposal, ProposalPromoteChoice, ProposalPromoteChoicesReading, ProposalPromoteTarget } from '@/shared/types';
import { Banner, Button, DialogFrame, Field, Select, Spinner } from '@/shared/ui';

/**
 * PROMOTE TO THE ROADMAP: one question, where it lands. A too-big or design proposal becomes an idea under the epic
 * picked; an epic proposal becomes an epic under the milestone picked. Nothing is designed until the operator sends
 * it on, which the dialog says before it asks.
 *
 * ONE `Select`, in the roadmap's own order: every epic, each saying its roadmap and milestone beside its title, or for
 * an epic proposal every milestone, each saying its roadmap, because two roadmaps may each hold one of the same name.
 * Beside a title they are cut short on a phone, so the chosen place is said whole under the field.
 *
 * THE ROADMAP IS READ WHEN THE DIALOG OPENS, and each of its readings is drawn where the `Select` would stand: the
 * ring while it is read; a sentence and Try again when it did not answer; a sentence that says where to add a place
 * when there is none. In all three the Promote press waits, and Cancel never does.
 *
 * PROMOTE WAITS FOR A CHOICE. Nothing is chosen for the reader: an item filed under the wrong place is work to undo.
 * A refusal of the roadmap's is said above the presses in its own sentence, and the dialog stays open on the choice.
 *
 * Mounted only while it is open (`DialogFrame`), so every opening starts with nothing chosen.
 */

type ProposalPromoteDialogProps = {
  proposal: BugProposal;
  /** The promote is out: both presses and the ✕ wait. */
  busy: boolean;
  /** The roadmap's sentence for a promote it refused, or `null`. */
  refusal: string | null;
  /** Called with where it lands: `{ arc }` for an idea, `{ milestone }` for an epic proposal. */
  onPromote: (target: ProposalPromoteTarget) => void;
  onClose: () => void;
};

/** The kind of place the dialog lists: milestones for an epic proposal, epics for every other kind. */
type Landing = 'epic' | 'milestone';

/** The words of each landing, by their key under `kanban.proposed.promoteDialog`. */
const WORDS = {
  epic: { about: 'about', label: 'epic', placeholder: 'epicPlaceholder', hint: 'epicHint', helper: 'epicHelper', chosen: 'epicChosen', none: 'noEpics' },
  milestone: { about: 'aboutEpic', label: 'milestone', placeholder: 'milestonePlaceholder', hint: 'milestoneHint', helper: 'milestoneHelper', chosen: 'milestoneChosen', none: 'noMilestones' },
} as const satisfies Record<Landing, Record<string, string>>;

/** Rendered by ProposedFeatures and Cerberus's FixOpenings while a proposal is being promoted. */
export function ProposalPromoteDialog({ proposal, busy, refusal, onPromote, onClose }: ProposalPromoteDialogProps) {
  const { t } = useTranslation();
  const landing: Landing = proposal.kind === 'epic' ? 'milestone' : 'epic';
  const words = WORDS[landing];
  const say = (key: string, values?: Record<string, string>) => t(`kanban.proposed.promoteDialog.${key}`, values);
  // The place chosen so far, by name; empty until the reader picks one, which is what Promote waits for.
  const [place, setPlace] = useState('');

  // A failed read is not repeated on its own: only Try again bumps this, so the roadmap is read once more.
  const [attempt, setAttempt] = useState(0);
  const [reading, setReading] = useState<ProposalPromoteChoicesReading>({ status: 'loading' });

  useEffect(() => {
    // An answer that lands after the dialog closed has no picker left to draw it, so it is dropped.
    let cancelled = false;
    const readPlaces = async (): Promise<ProposalPromoteChoicesReading> => {
      try {
        const response = await api.roadmap.picture();
        const flattened = response.ok ? choicesOf(await response.json(), landing) : null;
        return flattened === null ? { status: 'unreachable' } : { status: 'ready', choices: flattened };
      } catch (error) {
        console.error('Error reading the roadmap for the promote dialog:', error);
        return { status: 'unreachable' };
      }
    };
    void readPlaces().then((next) => {
      if (!cancelled) setReading(next);
    });
    return () => {
      cancelled = true;
    };
  }, [attempt, landing]);

  const retry = () => {
    setReading({ status: 'loading' });
    setAttempt((held) => held + 1);
  };

  const choices = reading.status === 'ready' ? reading.choices : [];
  const chosen = choices.find((choice) => choice.name === place);
  const placeOf = (choice: ProposalPromoteChoice) => ({ roadmap: choice.roadmap, milestone: choice.milestone ?? '' });
  const promote = () => onPromote(landing === 'epic' ? { arc: place } : { milestone: place });

  const picker = () => {
    if (reading.status === 'loading') return <Spinner label={say('loading')} />;
    if (reading.status === 'unreachable') {
      return (
        <Banner
          tone="warn"
          action={<Button variant="outline" size="sm" className="shrink-0 finger:h-11" onClick={retry}>{say('retry')}</Button>}
        >
          {say('unreachable')}
        </Banner>
      );
    }
    if (choices.length === 0) return <Banner tone="info">{say(words.none)}</Banner>;
    return (
      <Field
        label={say(words.label)}
        // Once a place is chosen where it stands is said whole under the field: beside the title it is cut short on a phone.
        helper={chosen === undefined ? say(words.helper) : say(words.chosen, placeOf(chosen))}
      >
        <Select
          ariaLabel={say(words.label)}
          placeholder={say(words.placeholder)}
          options={choices.map((choice) => ({ value: choice.name, label: choice.title, hint: say(words.hint, placeOf(choice)) }))}
          value={place}
          disabled={busy}
          onChange={setPlace}
        />
      </Field>
    );
  };

  return (
    <DialogFrame
      size="md"
      title={say('title')}
      accent={{ words: say('accent') }}
      busy={busy}
      onDismiss={onClose}
      data-proposal-dialog="promote"
    >
      <div className="flex flex-col gap-5">
        <p className="break-words text-sm leading-relaxed text-muted-foreground">{say(words.about, { title: proposal.title })}</p>
        {picker()}
        {refusal !== null && <Banner tone="warn">{refusal}</Banner>}
        <div className="flex flex-wrap justify-end gap-2.5">
          <Button variant="ghost" className="finger:h-11" disabled={busy} onClick={onClose}>{say('cancel')}</Button>
          <Button className="finger:h-11" busy={busy} disabled={place === ''} onClick={promote}>{say('confirm')}</Button>
        </div>
      </div>
    </DialogFrame>
  );
}

/**
 * The places of the roadmap, flattened in its own order: every milestone for an epic proposal, else every epic. An
 * epic under no milestone is left out: an idea must stand on a milestone a roadmap reaches. Null when the body has no
 * roadmaps, which is the lane's answer until it has read the dispatcher.
 */
function choicesOf(body: unknown, landing: Landing): ProposalPromoteChoice[] | null {
  if (!isRecord(body) || !Array.isArray(body.roadmaps)) return null;
  const choices: ProposalPromoteChoice[] = [];
  for (const roadmap of body.roadmaps) {
    if (!isRecord(roadmap) || typeof roadmap.name !== 'string' || typeof roadmap.title !== 'string') continue;
    if (!Array.isArray(roadmap.milestones)) continue;
    for (const milestone of roadmap.milestones) {
      if (!isRecord(milestone) || typeof milestone.name !== 'string' || typeof milestone.title !== 'string') continue;
      if (landing === 'milestone') {
        choices.push({ name: milestone.name, title: milestone.title, roadmap: roadmap.title, milestone: null });
        continue;
      }
      if (!Array.isArray(milestone.epics)) continue;
      for (const epic of milestone.epics) {
        if (!isRecord(epic) || typeof epic.name !== 'string' || typeof epic.title !== 'string') continue;
        choices.push({ name: epic.name, title: epic.title, roadmap: roadmap.title, milestone: milestone.title });
      }
    }
  }
  return choices;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
