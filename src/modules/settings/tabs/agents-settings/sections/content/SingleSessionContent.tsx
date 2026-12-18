import { Merge, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import SettingsToggle from '@/modules/settings/SettingsToggle';
import SingleSessionCeilingRow from '@/modules/settings/tabs/agents-settings/sections/content/SingleSessionCeilingRow';
import SingleSessionEpicWidthRow from '@/modules/settings/tabs/agents-settings/sections/content/SingleSessionEpicWidthRow';
import { SINGLE_SESSION_SCOPES, useSingleSessionSwitches } from '@/shared/hooks/useSingleSessionSwitches';
import type { SingleSessionScopeName } from '@/shared/hooks/useSingleSessionSwitches';
import { Button, SettingRow, SettingsCard, SettingsSection } from '@/shared/ui';

/** One narrower switch's own words: its name, and its own sentence (`null` where its name says all of it). */
type ScopeRow = { label: string; description: string | null };

/**
 * USAGE-SAVING MODE, in Settings → Agents under the runner's rows (AgentCategoryContentSection, Claude's account panel): whether
 * one Claude session builds a whole feature from its design, and the three narrower switches that count only while it does.
 *
 * ONE ANSWER FIRST. The master row leads and says in one sentence what turning it on changes. The three rows under it are not
 * settings of their own but narrowings of it, so they are drawn as the Jev group's scope rows are: indented, on the muted ground.
 *
 * GATED IN ONE DIRECTION ONLY. While the master is off a narrower switch cannot be turned ON, which is what the master gates, but
 * one stored on can always be turned OFF: parking a switch must never need the mode turned on first. A row the master holds says
 * so after its own sentence, never in its place, and says which of the two it is: stored on and waiting, or simply off.
 *
 * NO POSITION IS NEVER DRAWN AS OFF. While the read is out or has failed the rows carry no switch; they say which of the two it
 * is, and the master row offers the one press that can help: ask again.
 *
 * THE EPIC WIDTH (`SingleSessionEpicWidthRow`) says how many of one epic's one-session features may build at once, 1 to 8; the epic's own
 * "Build in one session" press moves them and the dispatcher starts them in the epic's order under it. Like the ceiling it is no narrowing
 * of the mode, so the master does not hold it.
 *
 * THE CEILING CLOSES THE CARD (`SingleSessionCeilingRow`): the operator's backstop on a single-session gate's time. It is a setting
 * of its own, not a narrowing of the mode, so it is drawn on the card's own ground and the master does not hold it.
 *
 * `data-single-session-switch` names each row for the browser harness (`master`, `cards`, `inline`, `auto`), and `data-gated`
 * says how the master holds a narrower one (`on`: stored on and held, `off`: off and held).
 */
export default function SingleSessionContent() {
  const { t } = useTranslation('settings');
  const { state, unreadable, saving, setMaster, setScope, refresh } = useSingleSessionSwitches();

  const masterLabel = t('agents.singleSession.master.label');
  const retry = t('buttons.retry', { ns: 'common', defaultValue: 'Try again' });
  // `state === null` is two windows and both are unknown: the first read still out, and the read that failed. Only the sentence
  // differs: still asking, or asked and unanswered.
  const unknown = state === null;
  const unknownDescription = unreadable
    ? t('agents.singleSession.unreadable')
    : t('status.loading', { ns: 'common', defaultValue: 'Loading...' });
  const masterOn = state?.master === true;
  const gated = state !== null && !masterOn;
  // The top row's own busy hold, which is no gate: while ANOTHER row's write is out, that write would swallow a press here.
  const busyElsewhere = saving !== null && saving !== 'master';

  const scopeRows: Record<SingleSessionScopeName, ScopeRow> = {
    cards: { label: t('agents.singleSession.cards.label'), description: null },
    inline: { label: t('agents.singleSession.inline.label'), description: null },
    auto: { label: t('agents.singleSession.auto.label'), description: t('agents.singleSession.auto.description') },
  };

  return (
    <SettingsSection title={t('agents.singleSession.group')}>
      <SettingsCard divided>
        <SettingRow
          label={masterLabel}
          icon={<Merge className="h-4 w-4" aria-hidden="true" />}
          description={unknown ? unknownDescription : t('agents.singleSession.master.description')}
          data-single-session-switch="master"
        >
          {unknown ? (
            // The press a control with no position can honour: ask again.
            <Button
              variant="outline"
              size="sm"
              onClick={() => void refresh()}
              aria-label={retry}
              title={retry}
              className="finger:h-11 finger:w-11 finger:px-0"
            >
              <RefreshCw aria-hidden="true" />
              <span className="finger:hidden">{retry}</span>
            </Button>
          ) : (
            <SettingsToggle
              checked={masterOn}
              onChange={(next) => void setMaster(next)}
              ariaLabel={masterLabel}
              // A busy hold and no gate (`busyElsewhere`).
              disabled={busyElsewhere}
            />
          )}
        </SettingRow>

        {SINGLE_SESSION_SCOPES.map((scope) => {
          const row = scopeRows[scope];
          const stored = state?.[scope] === true;
          // While the master is off the row keeps its own sentence and adds which switch holds it, and both held states are named: a
          // stored on that reads as a plain off is the opposite of what it means.
          const hold = !gated ? null : stored ? t('agents.singleSession.gatedOn') : t('agents.singleSession.gatedOff');
          const description = unknown
            ? unknownDescription
            : [row.description, hold].filter((part): part is string => part !== null).join(' ') || null;

          return (
            <SettingRow
              key={scope}
              label={row.label}
              description={description}
              className="bg-muted/30 pl-8"
              data-single-session-switch={scope}
              data-gated={gated ? (stored ? 'on' : 'off') : undefined}
            >
              {unknown ? null : (
                <SettingsToggle
                  checked={stored}
                  onChange={(next) => void setScope(scope, next)}
                  ariaLabel={row.label}
                  // One direction only: the master holds a switch from being turned ON, never from being turned off.
                  disabled={(saving !== null && saving !== scope) || (gated && !stored)}
                />
              )}
            </SettingRow>
          );
        })}

        <SingleSessionEpicWidthRow />
        <SingleSessionCeilingRow />
      </SettingsCard>
    </SettingsSection>
  );
}
