import { Layers, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useNotSavedWords } from '@/modules/settings/hooks/useNotSavedWords';
import {
  EPIC_WIDTH_MAX,
  EPIC_WIDTH_MIN,
  useSingleSessionEpicWidth,
} from '@/modules/settings/hooks/useSingleSessionEpicWidth';
import NotSavedLine from '@/modules/settings/tabs/agents-settings/sections/content/NotSavedLine';
import { Button, Field, Input, SettingRow } from '@/shared/ui';

/** The field's id: its label's `htmlFor`, and the handle a verify script reads the width by. */
const FIELD_ID = 'single-session-epic-width';

/** The row's own sentence, which the field points `aria-describedby` at. */
const ABOUT_ID = 'single-session-epic-width-about';

/** What was typed, as a width the server takes: a whole number from one to eight, else `null`. */
function widthOf(typed: string): number | null {
  const trimmed = typed.trim();
  const value = Number(trimmed);
  const isWidth = trimmed !== '' && Number.isInteger(value) && value >= EPIC_WIDTH_MIN && value <= EPIC_WIDTH_MAX;
  return isWidth ? value : null;
}

/**
 * HOW MANY OF ONE EPIC'S ONE-SESSION FEATURES MAY BUILD AT ONCE, a row of the Usage-saving card (`SingleSessionContent`), under the ceiling. It
 * is a number and not a switch: the dispatcher always reads it, and 1 (the shipped value) runs an epic's one-session features strictly one after
 * another in the epic's order. Above 1, features that do not wait on each other may run side by side. Crewed features and features of no epic
 * are not bound by it. The master switch does not hold it: the epic's press is the way in, and the width applies whenever one is cut.
 *
 * Drawn with the group's own controls, as the ceiling's hours are: a field that saves when it is left. A typed value outside 1 to 8 whole
 * snaps back. No reading is never drawn as 1: until the server answers, the slot holds the retry. A write the server refused is said in the
 * kit's amber line under the field.
 *
 * `data-single-session-epic-width` names the row for the browser harness: `unknown`, or the width saved.
 */
export default function SingleSessionEpicWidthRow() {
  const { t } = useTranslation('settings');
  const { reading, unreadable, saving, notSaved, save, refresh } = useSingleSessionEpicWidth();
  const notSavedWords = useNotSavedWords();
  // What was typed and not yet left: a draft, never the width. `null` draws the saved width, and dropping the draft is how the field snaps back.
  const [draft, setDraft] = useState<string | null>(null);

  const label = t('agents.singleSession.epicWidth.label');
  const retry = t('buttons.retry', { ns: 'common', defaultValue: 'Try again' });
  const unknown = reading === null;

  const onBlur = (): void => {
    if (draft === null) return;
    const sent = draft;
    const typed = widthOf(sent);
    if (typed === null) {
      setDraft(null);
      return;
    }
    void save(typed).then(() => setDraft((now) => (now === sent ? null : now)));
  };

  const sentence = unknown
    ? (unreadable ? t('agents.singleSession.epicWidth.unreadable') : t('status.loading', { ns: 'common', defaultValue: 'Loading...' }))
    : t('agents.singleSession.epicWidth.description');

  return (
    <SettingRow
      label={label}
      icon={<Layers className="h-4 w-4" aria-hidden="true" />}
      data-single-session-epic-width={unknown ? 'unknown' : String(reading.width)}
      description={(
        <>
          <p id={ABOUT_ID}>{sentence}</p>
          {/* A refusal is said under the field when it is drawn; without it, here. */}
          {unknown ? <NotSavedLine problem={notSaved} /> : null}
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
        <div aria-busy={saving} className="w-24">
          <Field
            label={t('agents.singleSession.epicWidth.field')}
            htmlFor={FIELD_ID}
            error={notSaved === null ? undefined : notSavedWords(notSaved)}
          >
            <Input
              id={FIELD_ID}
              type="number"
              inputMode="numeric"
              min={EPIC_WIDTH_MIN}
              max={EPIC_WIDTH_MAX}
              step={1}
              // 44 px under a finger: the kit's field is 36 px at every width.
              className="finger:h-11"
              value={draft ?? String(reading.width)}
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
      )}
    </SettingRow>
  );
}
