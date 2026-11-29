import { useTranslation } from 'react-i18next';

import { AgentLaunchRowItem } from '@/modules/agent-launch/AgentLaunchRowItem';
import type { AgentLaunchCensus, AgentLaunchRow, AgentLaunchRowChange } from '@/shared/agent-launch-types';
import { useCodeMode } from '@/shared/hooks/useCodeMode';
import { Switch } from '@/shared/ui';

/** The Code Mode switch of one kind, as the Settings card's own door reads it: out, failed, or answered with the kind's own sentence. */
type CodeModeReading = { state: 'reading' } | { state: 'failed'; why: string } | { state: 'ready'; on: boolean; says: string };

/** The Code Mode kind Cerberus's diagnoser launches under, as `code-mode --status` names it. */
const DIAGNOSER_KIND = 'diagnoser';

type AgentLaunchCerberusProps = {
  census: AgentLaunchCensus;
  /** The census's row of kind diagnoser: the panel draws this section only when the census holds it. */
  row: AgentLaunchRow;
  /** True while this row's save is in flight. */
  held: boolean;
  /** True after the table refused this row's last change. */
  refused: boolean;
  /** The panel's own row save: both words always stand, so a cleared pin is never sent. */
  onSave: (name: string, change: AgentLaunchRowChange) => Promise<void>;
};

/**
 * THE CERBERUS SECTION OF AGENT CHAINS, as the two rows of its card: the diagnoser's row (the same row item every soul is drawn
 * with; its words always stand, as the sorter's do, so it offers no Default and wears no pin, and its model list is its own), and
 * under it ONE SWITCH, Code Mode, with the kind's own sentence as what it does.
 *
 * THE SWITCH'S STATES: while its read is out it is held and says so; when the read failed it is held and says why, in the warn
 * ink; read, it stands where the kind stands and its helper is the kind's sentence, word for word.
 *
 * Rendered by AgentLaunchPanel inside the section titled Cerberus, after Bug hunters.
 */
export function AgentLaunchCerberus({ census, row, held, refused, onSave }: AgentLaunchCerberusProps) {
  const { t } = useTranslation();

  // The model words the diagnoser row accepts, from the census.
  const models = census.choices.diagnoser_models ?? [];
  // The diagnoser kind, read and written through the Settings card's own Code Mode door.
  const { kinds, unreadable, setEnabled } = useCodeMode();
  const kind = kinds?.find((each) => each.kind === DIAGNOSER_KIND) ?? null;
  const codeMode: CodeModeReading = kind !== null && kind.enabled !== null
    ? { state: 'ready', on: kind.enabled, says: kind.says }
    : unreadable
      ? { state: 'failed', why: t('agentLaunch.cerberus.codeModeUnread', { defaultValue: 'Code Mode could not be read' }) }
      : kinds !== null
        ? { state: 'failed', why: t('agentLaunch.cerberus.codeModeNoKind', { defaultValue: 'code-mode --status names no diagnoser kind' }) }
        : { state: 'reading' };
  const onCodeMode = (on: boolean) => {
    void setEnabled(DIAGNOSER_KIND, on);
  };

  return (
    <>
      <AgentLaunchRowItem row={row} census={census} models={models} required held={held} refused={refused} onSave={onSave} />
      <li className="flex min-w-0 items-start gap-3 px-4 py-4" data-agent-code-mode="diagnoser" aria-busy={codeMode.state === 'reading' || undefined}>
        <Switch
          checked={codeMode.state === 'ready' && codeMode.on}
          disabled={codeMode.state !== 'ready'}
          onChange={onCodeMode}
          label={t('agentLaunch.cerberus.codeModeFor')}
        />
        <div className="flex min-w-0 flex-col gap-1">
          <h4 className="text-sm font-medium">{t('agentLaunch.cerberus.codeMode')}</h4>
          {codeMode.state === 'ready' && <p className="max-w-[72ch] text-xs text-pretty text-muted-foreground">{codeMode.says}</p>}
          {codeMode.state === 'reading' && <p className="text-xs text-muted-foreground">{t('agentLaunch.cerberus.codeModeReading')}</p>}
          {codeMode.state === 'failed' && (
            <p role="alert" data-tone="warn" className="text-xs text-tone-ink">{t('agentLaunch.cerberus.codeModeFailed', { error: codeMode.why })}</p>
          )}
        </div>
      </li>
    </>
  );
}
