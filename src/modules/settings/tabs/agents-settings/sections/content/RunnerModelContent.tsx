import { HeartPulseIcon, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useDeepSeekFlashSwitch } from '@/shared/hooks/useDeepSeekFlashSwitch';
import { useHealMasterSwitch } from '@/shared/hooks/useHealMasterSwitch';
import { Button, LLMProviderLogo, SettingRow } from '@/shared/ui';
import SettingsToggle from '@/modules/settings/SettingsToggle';
import RunnerCallLinesRow from '@/modules/settings/tabs/agents-settings/sections/content/RunnerCallLinesRow';
import RunnerCompactionRow from '@/modules/settings/tabs/agents-settings/sections/content/RunnerCompactionRow';
import RunnerGeminiBudgetRow from '@/modules/settings/tabs/agents-settings/sections/content/RunnerGeminiBudgetRow';
import RunnerHealModelRow from '@/modules/settings/tabs/agents-settings/sections/content/RunnerHealModelRow';
import RunnerBugBoardRow from '@/modules/settings/tabs/agents-settings/sections/content/RunnerBugBoardRow';
import RunnerBugHuntersRow from '@/modules/settings/tabs/agents-settings/sections/content/RunnerBugHuntersRow';
import RunnerCodeModeRow from '@/modules/settings/tabs/agents-settings/sections/content/RunnerCodeModeRow';
import RunnerMainSessionDactylsRow from '@/modules/settings/tabs/agents-settings/sections/content/RunnerMainSessionDactylsRow';
import RunnerParkAtPeakRow from '@/modules/settings/tabs/agents-settings/sections/content/RunnerParkAtPeakRow';
import RunnerCpuLimitRow from '@/modules/settings/tabs/agents-settings/sections/content/RunnerCpuLimitRow';
import RunnerCrewRow from '@/modules/settings/tabs/agents-settings/sections/content/RunnerCrewRow';
import RunnerWeeklyStopRow from '@/modules/settings/tabs/agents-settings/sections/content/RunnerWeeklyStopRow';

/**
 * Rendered by AgentCategoryContentSection under Claude's "account" panel: which model the plan
 * runner's hands — the builder, his fix-pass and Athena — actually dispatch on, and whether the heal
 * reflex may launch a heal at all.
 *
 * It sits beside the Claude connection rather than in a tab of its own because that is the
 * question it answers: this account's souls, or DeepSeek's. Every switch it writes is a file the
 * runner or the reflex's worker re-reads as it goes, so a flip here reaches the next phase — or the
 * next ending — with nothing restarted.
 *
 * The read, the write and the re-read live in `useDeepSeekFlashSwitch` and `useHealMasterSwitch` —
 * one hook per switch rather than one generalised switch, because switches sharing a module move
 * together the first time one of them is edited, and these must never. The weekly stop, the
 * CPU limit, who picks the crew, the board-card numbers, the bug hunters' settings, the park-at-peak switch, the Gemini budget cap, the Custom compaction switch, Dactyls for the main session and Code Mode each have a row of
 * their own file (`RunnerWeeklyStopRow`, `RunnerCpuLimitRow`, `RunnerCrewRow`, `RunnerBugBoardRow`, `RunnerBugHuntersRow`, `RunnerParkAtPeakRow`, `RunnerGeminiBudgetRow`, `RunnerCompactionRow` — drawn
 * directly under the DeepSeek row, because it asks that row's question of a chat's compaction: which small model does
 * a big model's chore — `RunnerMainSessionDactylsRow`, drawn directly under that one, because it asks the same of
 * a main session's edits — and `RunnerCodeModeRow`, drawn directly under that one, because it asks whose hands do
 * the work of a launch) with a hook of its own, and the fourth heal switch, `useHealModelSwitch`, is drawn by `RunnerHealModelRow` — its own file, because
 * the row that asks WHICH MODEL a heal runs on needs this card's heal poller and grew past what this file should hold.
 *
 * The heal row wears the heal panel's own `HeartPulseIcon`, so one shape means one thing wherever it
 * appears.
 */
export default function RunnerModelContent() {
  const { t } = useTranslation('settings');
  const { enabled, unreadable, setEnabled, refresh } = useDeepSeekFlashSwitch();
  const {
    enabled: healEnabled,
    unreadable: healUnreadable,
    setEnabled: setHealEnabled,
    refresh: refreshHeal,
  } = useHealMasterSwitch();

  const label = t('agents.runnerModel.label', { defaultValue: 'Use DeepSeek Flash for build souls' });
  // A switch drawn off for a switch that is on is the one thing this row must never do, and it
  // cannot draw a third state the way the composer's chip can. So when there is no position the row
  // says so in words, in the place the reader is already looking — the only surface they come to
  // when they want to be sure.
  //
  // `enabled === null` is the chip's own rule and covers BOTH windows: the read still on the wire,
  // and the read that failed. The first is not brief — the app's request timeout is 30 s and the
  // hook asks again after it — so drawing it as OFF is the same lie for up to a minute. Only the
  // sentence differs, and the chip already carries the same pair.
  const unknown = enabled === null;

  const healLabel = t('agents.runnerHeal.label', { defaultValue: 'Heal reflex' });
  // The same rule again, and the same pair of sentences. It bites hardest here: a reflex drawn
  // off while it is launching is a reader told to stop looking for the switch that would stop it.
  const healUnknown = healEnabled === null;

  return (
    <div className="divide-y divide-border border-y border-border">
      <SettingRow
        icon={<LLMProviderLogo provider="deepseek" className="h-4 w-4" />}
        label={label}
        description={unknown
          ? unreadable
            ? t('agents.runnerModel.unreadable', {
                defaultValue: 'The switch could not be read from the server, so its position is unknown — this is not the same as off. It is retried whenever this page regains focus.',
              })
            : t('status.loading', { ns: 'common', defaultValue: 'Loading...' })
          : t('agents.runnerModel.description', {
              defaultValue: 'Dispatch the runner’s builder, its fix-pass and Athena on DeepSeek’s deepseek-flash instead of Claude Sonnet. Prometheus, the scouts and the replanner stay on Claude. Takes effect on the next task.',
            })}
      >
        {unknown ? (
          // The same press the composer's chip offers in this state, in the row's own grammar: a
          // switch with no position cannot be moved, so what the slot holds is the one act that can
          // be honoured — ask again. Without it a persistent read failure left the row dead until
          // the reader closed Settings and reopened it, which is a way out only if they guess it.
          <Button
            variant="outline"
            size="sm"
            onClick={() => void refresh()}
            aria-label={t('buttons.retry', { ns: 'common', defaultValue: 'Try again' })}
            title={t('buttons.retry', { ns: 'common', defaultValue: 'Try again' })}
            className="finger:h-11 finger:w-11 finger:px-0"
          >
            <RefreshCw aria-hidden="true" />
            <span className="finger:hidden">{t('buttons.retry', { ns: 'common', defaultValue: 'Try again' })}</span>
          </Button>
        ) : (
          <SettingsToggle
            checked={enabled === true}
            onChange={(next) => void setEnabled(next)}
            ariaLabel={label}
            // Disabled ONLY while there is no position to set: a switch with nothing to point at
            // cannot be moved, and the button beside it is the way back. NOT disabled while the
            // write is in flight — `Switch` renders a real `disabled` attribute, and Chromium blurs
            // the element the instant one lands, so the second Space a keyboard user presses would
            // go to the document and the row would read as broken. The hook refuses that second
            // write itself, and `checked` is already the optimistic position, so the toggle never
            // shows a side it cannot back.
            disabled={enabled === null}
          />
        )}
      </SettingRow>
      <RunnerCompactionRow />
      <RunnerCallLinesRow />
      <RunnerMainSessionDactylsRow />
      <RunnerCodeModeRow />

      {/* WHERE THE WEEKLY WINDOW STOPS — the usage pacer's line for the weekly window, its own file and hook,
          like the rows around it: plans stop starting when the week is on course to pass it. How many
          features and tasks run at once is not set here: it is In flight's header (`MasterController`). */}
      <RunnerWeeklyStopRow />

      {/* HOW FULL THE BOX'S CPU MAY BE — the runner's line before every agent it starts: at or past this share of the cores, busy over the
          last minute, a new agent waits and checks again every half minute. Beside the weekly stop, which asks the same of the week. */}
      <RunnerCpuLimitRow />

      {/* WHO PICKS THE CREW OF A PHASE — Odysseus, or the pipeline file: one dropdown, and under it how often the file has agreed with him.
          Directly under the CPU limit: that row says when an agent may start, this one says who chose the agents. */}
      <RunnerCrewRow />

      {/* HOW MANY BOARD CARDS AT ONCE, AND HOW SURE THE SORT MUST BE — the dispatcher's two numbers for self-running boards, two rows from
          one file and one hook. Under the CPU limit and the crew row, because the first asks the CPU limit's question again: how much work to start. */}
      <RunnerBugBoardRow />

      {/* WHO FILLS THE BUG BOARD AT NIGHT — the bug hunters' settings, seven rows from one file and one hook: the nightly switch, when,
          how long, how many tickets, the hunters' order, the projects' order and how the turns are taken. Under the board's rows,
          because those say how its cards are worked and these say where the night's cards come from. */}
      <RunnerBugHuntersRow />

      <RunnerParkAtPeakRow />
      <RunnerGeminiBudgetRow />

      {/* THE MASTER OF THE HEAL REFLEX — the one switch on this card that STOPS work rather than
          starting it, and the answer to "theyre running crazy, theres suppose to be a toggle for it
          right?". Off: no ending launches a heal. Every ending still files the friction it saw, so
          nothing is lost while it is off, and a typed `/heal` — the operator's own hand — still runs
          one. It ships ABSENT, and absent means on, so this row's OFF is his deliberate word and
          never something the row invented. */}
      <SettingRow
        icon={<HeartPulseIcon className="h-4 w-4" />}
        label={healLabel}
        description={healUnknown
          ? healUnreadable
            ? t('agents.runnerHeal.unreadable', {
                defaultValue: 'The switch could not be read from the server, so its position is unknown — this is not the same as off. It is retried whenever this page regains focus.',
              })
            : t('status.loading', { ns: 'common', defaultValue: 'Loading...' })
          : healEnabled === true
            ? t('agents.runnerHeal.descriptionOn', {
                defaultValue: 'The heal reflex launches a heal from an ending that finds friction past its threshold, once the box has been idle an hour and with at most two heals in flight. This is what it does with no flag file at all, which is how it ships.',
              })
            : t('agents.runnerHeal.descriptionOff', {
                defaultValue: 'Off: no ending launches a heal. Every ending still files the friction it saw, so nothing is lost while it is off, and a typed /heal still runs one. Takes effect at the next ending.',
              })}
      >
        {healUnknown ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => void refreshHeal()}
            aria-label={t('buttons.retry', { ns: 'common', defaultValue: 'Try again' })}
            title={t('buttons.retry', { ns: 'common', defaultValue: 'Try again' })}
            className="finger:h-11 finger:w-11 finger:px-0"
          >
            <RefreshCw aria-hidden="true" />
            <span className="finger:hidden">{t('buttons.retry', { ns: 'common', defaultValue: 'Try again' })}</span>
          </Button>
        ) : (
          <SettingsToggle
            checked={healEnabled === true}
            onChange={(next) => void setHealEnabled(next)}
            ariaLabel={healLabel}
            // The same rule as the two rows above, for the same reason.
            disabled={healEnabled === null}
          />
        )}
      </SettingRow>

      {/* WHICH MODEL THE HEAL'S OWN SOULS RUN ON — its own file, beside this one: the fourth switch
          of the family, and the row that needs this card's one heal poller rather than a second
          reading of the worker's rule. */}
      <RunnerHealModelRow />
    </div>
  );
}
