import { Hourglass, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import SettingsToggle from '@/modules/settings/SettingsToggle';
import { useNotSavedWords } from '@/modules/settings/hooks/useNotSavedWords';
import {
  CEILING_DEFAULT_HOURS,
  CEILING_HOURS_MAX,
  CEILING_HOURS_MIN,
  useSingleSessionCeiling,
} from '@/modules/settings/hooks/useSingleSessionCeiling';
import NotSavedLine from '@/modules/settings/tabs/agents-settings/sections/content/NotSavedLine';
import { Button, Field, Input, SettingRow } from '@/shared/ui';

/** The field's id: its label's `htmlFor`, and the handle a verify script reads the hours by. */
const FIELD_ID = 'single-session-ceiling-hours';

/** The row's own sentence, which the field points `aria-describedby` at: "Hours" alone names no limit. */
const ABOUT_ID = 'single-session-ceiling-about';

/** What was typed, as hours the server takes: a whole number from one to thirty days, else `null`. */
function hoursOf(typed: string): number | null {
  const trimmed = typed.trim();
  const value = Number(trimmed);
  const isHours = trimmed !== '' && Number.isInteger(value) && value >= CEILING_HOURS_MIN && value <= CEILING_HOURS_MAX;
  return isHours ? value : null;
}

/**
 * THE BACKSTOP ON A SINGLE-SESSION GATE, the last row of the Usage-saving card (`SingleSessionContent`). A gate has no time limit: it
 * runs while it works, and one that has written nothing and done no work for the stall stretch is ended and resumed once
 * (`~/.claude/hooks/plan_runner/single/clock.py`). This row is the operator's wall clock over that: off by default; on, a number of
 * whole hours after which a gate is ended whatever it is doing, and not resumed. Each gate reads the file when it starts, so one
 * already running keeps the limit it started with.
 *
 * Drawn with the group's own controls: the switch its rows wear, and while it is on an hours field that saves when it is left, as the
 * Gemini budget's does (`RunnerGeminiBudgetRow`). A typed value outside 1 to 720 whole hours snaps back. No reading is never drawn
 * as off: until the server answers, the slot holds the retry. A write the server refused is said in the kit's amber line.
 *
 * `data-single-session-ceiling` names the row for the browser harness: `unknown`, `off` or `on`.
 */
export default function SingleSessionCeilingRow() {
  const { t } = useTranslation('settings');
  const { reading, unreadable, saving, notSaved, save, refresh } = useSingleSessionCeiling();
  const notSavedWords = useNotSavedWords();
  // What is typed and not yet left: a draft, never the limit. `null` draws the saved hours, so a read landing mid-type cannot
  // overwrite the typing, and dropping the draft is how the field snaps back.
  const [draft, setDraft] = useState<string | null>(null);

  const label = t('agents.singleSession.ceiling.label');
  const retry = t('buttons.retry', { ns: 'common', defaultValue: 'Try again' });
  const unknown = reading === null;
  const hours = reading?.hours ?? null;
  const isOn = hours !== null;

  const onBlur = (): void => {
    if (draft === null) return;
    const sent = draft;
    const typed = hoursOf(sent);
    if (typed === null) {
      setDraft(null);
      return;
    }
    void save(typed).then(() => setDraft((now) => (now === sent ? null : now)));
  };

  const sentence = unknown
    ? (unreadable ? t('agents.singleSession.ceiling.unreadable') : t('status.loading', { ns: 'common', defaultValue: 'Loading...' }))
    : t('agents.singleSession.ceiling.description');

  return (
    <SettingRow
      label={label}
      icon={<Hourglass className="h-4 w-4" aria-hidden="true" />}
      data-single-session-ceiling={unknown ? 'unknown' : isOn ? 'on' : 'off'}
      description={(
        <>
          <p id={ABOUT_ID}>{sentence}</p>
          {/* With the field drawn, a refusal is said under it; without it, here. */}
          {isOn ? null : <NotSavedLine problem={notSaved} />}
        </>
      )}
    >
      {unknown ? (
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
        // `aria-busy` while a write is out. Nothing is `disabled`: a press made during a write is written next.
        <div aria-busy={saving} className="flex items-end gap-3">
          {isOn ? (
            <div className="w-24">
              <Field
                label={t('agents.singleSession.ceiling.field')}
                htmlFor={FIELD_ID}
                error={notSaved === null ? undefined : notSavedWords(notSaved)}
              >
                <Input
                  id={FIELD_ID}
                  type="number"
                  inputMode="numeric"
                  min={CEILING_HOURS_MIN}
                  max={CEILING_HOURS_MAX}
                  step={1}
                  // 44 px under a finger: the kit's field is 36 px at every width.
                  className="finger:h-11"
                  value={draft ?? String(hours)}
                  aria-describedby={ABOUT_ID}
                  onChange={(event) => setDraft(event.currentTarget.value)}
                  // Enter leaves the field, so a keyboard commits through the one door a click elsewhere uses.
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur();
                  }}
                  onBlur={onBlur}
                />
              </Field>
            </div>
          ) : null}
          <SettingsToggle
            checked={isOn}
            onChange={(next) => void save(next ? CEILING_DEFAULT_HOURS : null)}
            ariaLabel={label}
          />
        </div>
      )}
    </SettingRow>
  );
}
