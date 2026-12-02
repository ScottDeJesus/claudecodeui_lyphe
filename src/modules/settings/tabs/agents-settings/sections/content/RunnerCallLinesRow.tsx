import { ListChecks, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import SettingsToggle from '@/modules/settings/SettingsToggle';
import { useCustomCompactionSwitch } from '@/shared/hooks/useCustomCompactionSwitch';
import { Button, SettingRow } from '@/shared/ui';

/**
 * Tool calls in brief: the second compaction flag (`~/.claude/state/compaction_call_lines.flag`), read at
 * each compaction. Drawn by `RunnerModelContent` directly under `RunnerCompactionRow` and in its grammar:
 * an unknown position said in words with the retry in the control's slot, the switch never disabled while
 * a write is in flight. The reading is the same hook's, so both rows show one answer.
 *
 * It only acts while Custom compaction is on; while that is off the row says so in the plain tone, and the
 * switch still moves, because the operator may set it before turning compaction on.
 */
export default function RunnerCallLinesRow() {
  const { t } = useTranslation('settings');

  // ── The wires: the read and its two acts. Everything below them is composition. ──
  const { enabled, callLines, linesEffort, unreadable, setCallLines, refresh } = useCustomCompactionSwitch();
  const onToggle = (next: boolean): void => void setCallLines(next);
  const onRetry = (): void => void refresh();

  const label = t('agents.runnerCallLines.label', { defaultValue: 'Tool calls in brief' });
  // No position is not OFF: drawn off while on, it promises compactions that cut every result.
  const unknown = callLines === null;

  // The effort is the status call's word; when that call failed the sentence is said without it.
  const lines = linesEffort !== null
    ? t('agents.runnerCallLines.lines', {
        effort: linesEffort,
        defaultValue: 'The lines are written before the summary by the summarizer’s model at {{effort}} effort, in about half a minute. A call whose line does not come keeps its cut result.',
      })
    : t('agents.runnerCallLines.linesBare', {
        defaultValue: 'The lines are written before the summary by the summarizer’s model, in about half a minute. A call whose line does not come keeps its cut result.',
      });

  return (
    <SettingRow
      data-runner-call-lines={unknown ? 'unknown' : callLines ? 'on' : 'off'}
      icon={<ListChecks className="h-4 w-4" />}
      label={label}
      description={unknown
        ? unreadable
          ? t('agents.runnerCallLines.unreadable', {
              defaultValue: 'The switch could not be read from the server, so its position is unknown — this is not the same as off. It is retried whenever this page regains focus.',
            })
          // The answer came (Custom compaction has a position) but said nothing of this flag: a server on an
          // older build. That is not loading, and not off.
          : enabled !== null
            ? t('agents.runnerCallLines.notGiven', {
                defaultValue: 'The server’s answer did not say where this switch is, so its position is unknown — this is not the same as off. A server on an older build gives no answer for it.',
              })
            : t('status.loading', { ns: 'common', defaultValue: 'Loading...' })
        : (
          <>
            <p>
              {t('agents.runnerCallLines.description', {
                defaultValue: 'On: at compaction each tool call is kept as three things — a line saying why it was made, the call itself, and a line saying what it brought back — in place of its result cut to a character cap. The summarizer reads them, and so does the new session, which is handed the newest calls, up to a tenth of the chat’s context window, with commands whole so they can be run again.',
              })}
            </p>
            <p className="mt-1">{lines}</p>
            {enabled === false && (
              // Plain, not warn: nothing is wrong, the setting simply waits on the row above it.
              <p data-call-lines-waits="" className="mt-1.5">
                {t('agents.runnerCallLines.waitsForCompaction', {
                  defaultValue: 'It takes effect once Custom compaction is on.',
                })}
              </p>
            )}
          </>
        )}
    >
      {unknown ? (
        // A switch with nothing to point at cannot be moved: the slot holds the one act that can be
        // honoured, ask again.
        <Button
          variant="outline"
          size="sm"
          onClick={onRetry}
          aria-label={t('buttons.retry', { ns: 'common', defaultValue: 'Try again' })}
          title={t('buttons.retry', { ns: 'common', defaultValue: 'Try again' })}
          className="finger:h-11 finger:w-11 finger:px-0"
        >
          <RefreshCw aria-hidden="true" />
          <span className="finger:hidden">{t('buttons.retry', { ns: 'common', defaultValue: 'Try again' })}</span>
        </Button>
      ) : (
        <SettingsToggle
          checked={callLines === true}
          onChange={onToggle}
          ariaLabel={label}
          // Never disabled while a write is in flight (Chromium blurs a control the instant `disabled`
          // lands); the hook refuses the second write.
          disabled={callLines === null}
        />
      )}
    </SettingRow>
  );
}
