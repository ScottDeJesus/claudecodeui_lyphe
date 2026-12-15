import { Hourglass, RefreshCw, Tags } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { NotSaved } from '@/modules/settings/hooks/notSaved';
import {
  BUG_BOARD_AGE_DAYS_MAX,
  BUG_BOARD_AGE_DAYS_MIN,
  BUG_BOARD_THRESHOLD_MAX,
  BUG_BOARD_THRESHOLD_MIN,
  useBugBoardSettings,
} from '@/modules/settings/hooks/useBugBoardSettings';
import { useNotSavedWords } from '@/modules/settings/hooks/useNotSavedWords';
import NotSavedLine from '@/modules/settings/tabs/agents-settings/sections/content/NotSavedLine';
import { Button, Field, Input, Select, SettingRow } from '@/shared/ui';

/** The confidence field's id: its label's `htmlFor`, and the handle a verify script reads the number by. */
const THRESHOLD_FIELD_ID = 'runner-bug-board-threshold';

/** The confidence row's own words, which its field points `aria-describedby` at: "0.50 to 0.99" alone names no setting. */
const THRESHOLD_ABOUT_ID = 'runner-bug-board-threshold-about';

/** The retry the control's slot holds while a row has no number to draw: the one act that can be honoured. A square 44 px press under a finger. */
function Retry({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation('settings');
  const label = t('buttons.retry', { ns: 'common', defaultValue: 'Try again' });
  return (
    <Button variant="outline" size="sm" onClick={onRetry} aria-label={label} title={label} className="finger:h-11 finger:w-11 finger:px-0">
      <RefreshCw aria-hidden="true" />
      <span className="finger:hidden">{label}</span>
    </Button>
  );
}

/** What a row with no number to draw says: why, in words, and under them the line of a write that did not land. */
function unknownWords(sentence: string, problem: NotSaved | null) {
  if (problem === null) return sentence;
  return (
    <>
      <p>{sentence}</p>
      <NotSavedLine problem={problem} />
    </>
  );
}

/**
 * THE DISPATCHER'S TWO NUMBERS EVERY BOARD SHARES, `~/.claude/charters/cards.toml`: how sure the sort must be before a card is taken as a
 * bug, a UI change or a tweak, and how many days a card waits in To Do for each priority it moves up. How many cards walk at once is not
 * here: it is each board's own number, set on that board by the slider beside its switch (`BugBoardOpening`).
 *
 * TWO ROWS, ONE FILE AND ONE HOOK. They are two questions, so each is a row of its own with its own sentence and its own control. They
 * share a file because they share a read (`useBugBoardSettings` asks for both at once), and they are drawn directly under the CPU limit.
 *
 * DAYS BEFORE A WAITING CARD MOVES UP A PRIORITY IS A DROPDOWN OF EVERY VALUE THE FILE ACCEPTS, 0 to 30, each said with its noun, and 0
 * says Off: a number that turns the thing off is a word in the list, never a zero a reader has to know the meaning of. Every value is in
 * the list, so a number set from a terminal is always drawn as itself, and no pick can be out of bounds. A DISPATCHER THAT DOES NOT REPORT
 * THE NUMBER (one older than this row) is said in the row's own words, with the retry, while the row above it draws what was read.
 *
 * SORT CONFIDENCE IS A TYPED NUMBER, as the Gemini budget is, because it is tuned against the numbers a card's own Sort step prints (0.93,
 * 0.61) and six stops would not land between them. It is written in that same notation, never as a percent. Its bounds are the field's
 * caption, taken from the hook's two constants. A number outside them snaps back to the saved one AND SAYS SO, in the kit's own amber
 * line under the field, until the field is typed in again: a field that silently puts back the old number reads as a save that worked.
 *
 * BOTH CONTROLS ARE THE CPU LIMIT'S WIDTH (`w-44`), so they end on one edge with it, and on a phone drop under their sentence together.
 *
 * A WRITE THE DISPATCHER REFUSED SAYS SO TOO, in the dispatcher's own sentence under the control it was made on: the confidence's in the
 * field's amber line, the days' in `NotSavedLine` under the dropdown. Each number keeps its own line until its next write.
 *
 * NO NUMBER IS NOT THE DEFAULT. Until a read answers, each row says so in words and its slot holds the retry. Neither control is ever
 * `disabled` while a write is in flight (Chromium blurs a control the instant one lands): `aria-busy` tells assistive tech instead.
 *
 * The first row wears `Tags`, because the sort's answer is the tag a card carries; the second wears `Hourglass`, because what it counts
 * is waiting.
 *
 * Used by `RunnerModelContent`, which draws it directly under `RunnerCrewRow`.
 */
export default function RunnerBugBoardRow() {
  const { t } = useTranslation('settings');

  // ── The wires: one read of both numbers, and its acts. Everything below them is composition. ──
  const {
    threshold, ageDays, unreadable, saving, thresholdText, thresholdOutOfBounds, thresholdNotSaved, ageDaysNotSaved,
    setAgeDays, typeThreshold, leaveThreshold, refresh,
  } = useBugBoardSettings();
  const notSavedWords = useNotSavedWords();
  const onRetry = (): void => void refresh();

  const thresholdLabel = t('agents.bugBoard.threshold.label', { defaultValue: 'Sort confidence' });
  // The bounds as every sentence of the confidence row prints them, from the hook's two constants and nowhere else.
  const bounds = { min: BUG_BOARD_THRESHOLD_MIN.toFixed(2), max: BUG_BOARD_THRESHOLD_MAX.toFixed(2) };
  const unknownSentence = unreadable
    ? t('agents.bugBoard.unreadable', {
        defaultValue: 'The setting could not be read from the dispatcher, so its value is unknown. It is retried whenever this page regains focus.',
      })
    : t('status.loading', { ns: 'common', defaultValue: 'Loading...' });
  const ageDaysLabel = t('agents.bugBoard.ageDays.label', { defaultValue: 'Days before a waiting card moves up a priority' });
  // The confidence was read and this number was not in the answer: the dispatcher is older than the row, which is its own sentence.
  const ageDaysUnknown = threshold !== null
    ? t('agents.bugBoard.ageDays.unreported', { defaultValue: 'This dispatcher does not report the number yet, so its value is unknown.' })
    : unknownSentence;
  const ageDaysChoices = Array.from({ length: BUG_BOARD_AGE_DAYS_MAX - BUG_BOARD_AGE_DAYS_MIN + 1 }, (_, index) => BUG_BOARD_AGE_DAYS_MIN + index);
  const ageDaysWord = (days: number): string => days === 0
    ? t('agents.bugBoard.ageDays.off', { defaultValue: 'Off' })
    : t('agents.bugBoard.ageDays.option', { count: days, defaultValue_one: '{{count}} day', defaultValue_other: '{{count}} days' });

  return (
    <>

      <SettingRow
        data-runner-bug-board-threshold={threshold === null ? 'unknown' : threshold}
        icon={<Tags className="h-4 w-4" />}
        label={thresholdLabel}
        description={threshold === null
          ? unknownWords(unknownSentence, thresholdNotSaved)
          : (
            <p id={THRESHOLD_ABOUT_ID}>
              {t('agents.bugBoard.threshold.description', {
                threshold: threshold.toFixed(2),
                defaultValue: 'A new card is sorted as a bug, a UI change or a tweak when Jev, or failing that Haiku, is at least {{threshold}} sure. Below that it is worked as a bug: confirmed and traced to its cause before anything is changed. Each card’s Sort step says how sure they were. Takes effect at the next card.',
              })}
            </p>
          )}
      >
        {threshold === null ? (
          <Retry onRetry={onRetry} />
        ) : (
          // The CPU limit's width is held by the wrapper, so the "not saved" line wraps inside it and never widens the slot.
          <div aria-busy={saving} className="w-44">
            <Field
              label={t('agents.bugBoard.threshold.field', { ...bounds, defaultValue: '{{min}} to {{max}}' })}
              htmlFor={THRESHOLD_FIELD_ID}
              error={thresholdOutOfBounds
                ? t('agents.bugBoard.threshold.outOfBounds', { ...bounds, defaultValue: 'Not saved: use {{min}} to {{max}}.' })
                : thresholdNotSaved === null ? undefined : notSavedWords(thresholdNotSaved)}
            >
              <Input
                id={THRESHOLD_FIELD_ID}
                type="number"
                inputMode="decimal"
                min={BUG_BOARD_THRESHOLD_MIN}
                max={BUG_BOARD_THRESHOLD_MAX}
                step={0.01}
                // 44 px under a finger: the kit's field is 36 px at every width, and this one is a press the phone makes.
                className="finger:h-11"
                invalid={thresholdOutOfBounds}
                value={thresholdText}
                aria-label={t('agents.bugBoard.threshold.fieldLabel', { ...bounds, defaultValue: 'Sort confidence, from {{min}} to {{max}}' })}
                aria-describedby={THRESHOLD_ABOUT_ID}
                onChange={(event) => typeThreshold(event.currentTarget.value)}
                // Enter leaves the field, so a keyboard commits through the one door a click elsewhere uses.
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur();
                }}
                onBlur={() => leaveThreshold()}
              />
            </Field>
          </div>
        )}
      </SettingRow>

      <SettingRow
        data-runner-bug-board-age-days={ageDays === null ? 'unknown' : ageDays}
        icon={<Hourglass className="h-4 w-4" />}
        label={ageDaysLabel}
        description={ageDays === null
          ? unknownWords(ageDaysUnknown, ageDaysNotSaved)
          : ageDays === 0
            ? t('agents.bugBoard.ageDays.descriptionOff', {
                defaultValue: 'Off: a card waiting in To Do is taken at the priority it shows, however long it has waited, so a low card can wait behind every new high one. Takes effect at the next card.',
              })
            : t('agents.bugBoard.ageDays.description', {
                count: ageDays,
                defaultValue_one: 'A card waiting in To Do is taken one priority higher for every day it has waited, up to high. A low card that has waited long enough goes ahead of a high card typed today. The priority shown on the card is never changed. Takes effect at the next card.',
                defaultValue_other: 'A card waiting in To Do is taken one priority higher for every {{count}} days it has waited, up to high. A low card that has waited long enough goes ahead of a high card typed today. The priority shown on the card is never changed. Takes effect at the next card.',
              })}
      >
        {ageDays === null ? (
          <Retry onRetry={onRetry} />
        ) : (
          <div aria-busy={saving} className="w-44">
            <Select
              options={ageDaysChoices.map((days) => ({ value: String(days), label: ageDaysWord(days) }))}
              value={String(ageDays)}
              onChange={(next) => void setAgeDays(Number(next))}
              ariaLabel={t('agents.bugBoard.ageDays.selectLabel', { defaultValue: 'Days before a waiting board card moves up a priority' })}
            />
            <NotSavedLine problem={ageDaysNotSaved} />
          </div>
        )}
      </SettingRow>
    </>
  );
}
