import { RefreshCw, UsersRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { isCrewBy, useCrewSwitch } from '@/modules/settings/hooks/useCrewSwitch';
import NotSavedLine from '@/modules/settings/tabs/agents-settings/sections/content/NotSavedLine';
import { Button, Select, SettingRow } from '@/shared/ui';

/**
 * WHO PICKS THE CREW OF A PHASE: who builds it and who reviews it. Two choices, the dispatcher's own: Odysseus, the planner, names the crew as
 * he cuts a plan, or the pipeline file names it from the phase's kind of work. The dispatcher holds the word and CloudCLI asks it; this row
 * keeps no copy.
 *
 * Its own file and its own hook (`useCrewSwitch`), as `RunnerCpuLimitRow` is, and in that row's grammar: the unknown state in words, with the
 * retry in the control's slot. A DROPDOWN, NOT A SWITCH: the two choices are two named pickers, and neither one is "off".
 *
 * THE LINE UNDER THE DROPDOWN is the evidence for the choice: on how many recorded phases the pipeline file named the crew Odysseus named.
 * It stands under the control it informs, in the helper ink, in either choice. With no phase on record it says so; when the count could not
 * be read it is not drawn, and the dropdown still is.
 *
 * A WRITE THE DISPATCHER REFUSED IS SAID UNDER THE DROPDOWN, in its own sentence (`NotSavedLine`): the word snaps back to what the
 * dispatcher holds, and a snap-back with no words reads as a save that worked.
 *
 * It wears `UsersRound`, which no other row of Settings uses.
 *
 * Used by `RunnerModelContent`, which draws it directly under `RunnerCpuLimitRow`.
 */
export default function RunnerCrewRow() {
  const { t } = useTranslation('settings');
  const { by, picks, unreadable, saving, notSaved, setBy, refresh } = useCrewSwitch();

  const label = t('agents.pipelineCrew.label', { defaultValue: 'Who picks the crew' });
  const retry = t('buttons.retry', { ns: 'common', defaultValue: 'Try again' });

  // No word is neither choice, and the row says so in words where the reader is already looking; the way back stands in the control's slot.
  if (by === null) {
    return (
      <SettingRow
        data-runner-crew="unknown"
        icon={<UsersRound className="h-4 w-4" />}
        label={label}
        description={(
          <>
            <p>
              {unreadable
                ? t('agents.pipelineCrew.unreadable', {
                    defaultValue: 'The setting could not be read from the dispatcher, so its value is unknown. It is retried whenever this page regains focus.',
                  })
                : t('status.loading', { ns: 'common', defaultValue: 'Loading...' })}
            </p>
            <NotSavedLine problem={notSaved} />
          </>
        )}
      >
        <Button
          variant="outline"
          size="sm"
          onClick={() => { void refresh(); }}
          aria-label={retry}
          title={retry}
          className="finger:h-11 finger:w-11 finger:px-0"
        >
          <RefreshCw aria-hidden="true" />
          <span className="finger:hidden">{retry}</span>
        </Button>
      </SettingRow>
    );
  }

  const options = [
    { value: 'odysseus', label: t('agents.pipelineCrew.choices.odysseus', { defaultValue: 'Odysseus picks' }) },
    { value: 'script', label: t('agents.pipelineCrew.choices.script', { defaultValue: 'The pipeline file picks' }) },
  ];

  // The line under the dropdown. `null` draws nothing: a count that could not be read is not a count of none.
  let picksLine: string | null = null;
  if (picks !== null) {
    picksLine = picks.recorded === 0
      ? t('agents.pipelineCrew.noneRecorded', { defaultValue: 'No phase has been recorded yet.' })
      : t('agents.pipelineCrew.agreed', {
          count: picks.recorded,
          same: picks.same,
          defaultValue_one: 'The pipeline file agreed with Odysseus on {{same, number}}\u00a0of\u00a0{{count, number}} phase.',
          defaultValue_other: 'The pipeline file agreed with Odysseus on {{same, number}}\u00a0of\u00a0{{count, number}} phases.',
        });
  }

  return (
    <SettingRow
      data-runner-crew={by}
      icon={<UsersRound className="h-4 w-4" />}
      label={label}
      description={t('agents.pipelineCrew.description', { defaultValue: 'Who builds and who reviews each phase of a plan.' })}
    >
      {/* `aria-busy` while a write is in flight, as the CPU limit's dropdown: the control stays live and assistive tech is told. A BLOCK `w-64`
          wrapper: wide enough for the longer choice on one line, and the column the line under it wraps in; `max-w-full` lets a row narrower
          than that keep it inside its edges. */}
      <div aria-busy={saving} className="w-64 max-w-full">
        <Select
          options={options}
          value={by}
          onChange={(next) => {
            if (isCrewBy(next)) void setBy(next);
          }}
          ariaLabel={label}
        />
        <NotSavedLine problem={notSaved} />
        {picksLine !== null && (
          <p data-runner-crew-picks className="mt-2 text-xs leading-relaxed text-muted-foreground">{picksLine}</p>
        )}
      </div>
    </SettingRow>
  );
}
