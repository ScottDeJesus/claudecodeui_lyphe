import { useTranslation } from 'react-i18next';

import { AgentLaunchRowItem } from '@/modules/agent-launch/AgentLaunchRowItem';
import type { AgentLaunchCensus, AgentLaunchRow, AgentLaunchRowChange } from '@/shared/agent-launch-types';

type AgentLaunchSingleProps = {
  census: AgentLaunchCensus;
  /** The census's row of kind single: the panel draws this section only when it holds one. */
  row: AgentLaunchRow;
  /** The model words the row accepts (`census.choices.single_models`). */
  models: string[];
  /** True while this row's save is in flight. */
  held: boolean;
  /** True after the table refused this row's last change. */
  refused: boolean;
  /** The panel's own row save: both words always stand, so a cleared pin is never sent. */
  onSave: (name: string, change: AgentLaunchRowChange) => Promise<void>;
};

/**
 * THE USAGE-SAVING MODE SECTION OF AGENT CHAINS, as the two lines of its card: the single session's row (the same row item every
 * soul is drawn with, named Single session where the table's key is `single`; its words always stand, as the sorter's do, so it
 * offers no Default and wears no pin), and under it ONE SENTENCE, the automatic pick's rule, built from the row's `auto`.
 *
 * THE SENTENCE IS READ HERE AND CHANGED IN THE TABLE. The threshold and the two models are the launch table's `[single.auto]`;
 * this panel says them so the reader Settings sent here ("The rule is on the Single session row") finds the rule in words, with
 * its numbers. It opens with its own condition, so a reader with automatic picking off knows the two pickers above are what
 * counts. A row without `auto` (a table older than the section) draws the row alone.
 *
 * `data-agent-single-auto` is the browser harness's handle on the sentence.
 *
 * Rendered by AgentLaunchPanel inside the section titled Usage-saving mode, after Board cards.
 */
export function AgentLaunchSingle({ census, row, models, held, refused, onSave }: AgentLaunchSingleProps) {
  const { t } = useTranslation();
  // The rule is the single row's alone: no other kind of row carries one.
  const auto = row.kind === 'single' ? row.auto : undefined;

  return (
    <>
      <AgentLaunchRowItem row={row} title={t('agentLaunch.single.name')} census={census} models={models} required held={held} refused={refused} onSave={onSave} />
      {auto !== undefined && (
        <li className="px-4 py-3" data-agent-single-auto>
          <p className="max-w-[72ch] text-xs text-pretty text-muted-foreground">
            {t('agentLaunch.single.auto', { at: auto.at, large: auto.large, small: auto.small })}
          </p>
        </li>
      )}
    </>
  );
}
