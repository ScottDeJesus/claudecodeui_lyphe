import { useMemo, useState } from 'react';

import { CodexReviewScreen } from '@/modules/proving-views/codex-review/CodexReviewScreen';
import { CODEX_CARDS_PER_STEP, type CodexFilterValues } from '@/modules/proving-views/codex-review/codexReviewShapes';
import { useCodexCurate } from '@/modules/proving-views/hooks/useCodexCurate';
import { useCodexQueue } from '@/modules/proving-views/hooks/useCodexQueue';
import {
  filterRules, lossFamiliesOf, NO_PRESS_OUTCOMES, recordPress, rulesAfterPresses, type CodexPressOutcomes,
} from '@/modules/proving-views/utils/codexReviewModel';
import type { CodexAction, CodexQueue } from '@/shared/codex-review-types';

const NO_FILTERS: CodexFilterValues = { words: '', ruleType: '', lossFamily: '' };

/** What the presses did, kept with the answer they were made over: a Refresh's new answer stands without them. */
type PressedOver = { queue: CodexQueue | null; outcomes: CodexPressOutcomes };

/**
 * CODEX REVIEW, a view of Cerberus's Proving face and its data hub: the one read of the review queue, the three filters,
 * how many cards are drawn, and the three presses. It takes no props and enters the screen by its row of
 * `PROVING_VIEWS`; everything it draws is `CodexReviewScreen`'s.
 *
 * It reads on its first show and on Refresh, never on a timer or while hidden, and nothing is read again after a press.
 * A press on a real rule is the operator's alone: every committed flip re-prices bills.
 */
export function CodexReviewView() {
  const { queue, trouble, refreshing, refresh } = useCodexQueue();
  const { held, curate } = useCodexCurate();

  // The three filters, each '' for "all"; the person's choice, kept across a Refresh.
  const [filters, setFilters] = useState<CodexFilterValues>(NO_FILTERS);
  // How many cards are drawn: one step at first, one more a press of "Show 50 more", back to one on a filter change or Refresh.
  const [drawn, setDrawn] = useState(CODEX_CARDS_PER_STEP);
  // The cards the presses took out and the flags a reset brought, beside the answer they were made over. Tied to that answer,
  // so a Refresh's answer (read after them) puts every card back as the engine now holds it.
  const [pressed, setPressed] = useState<PressedOver>({ queue: null, outcomes: NO_PRESS_OUTCOMES });

  const outcomes = pressed.queue === queue ? pressed.outcomes : NO_PRESS_OUTCOMES;
  const standing = useMemo(() => (queue === null ? null : rulesAfterPresses(queue.rules, outcomes)), [queue, outcomes]);
  const shown = useMemo(() => (standing === null ? null : filterRules(standing, filters)), [standing, filters]);
  const lossFamilies = useMemo(() => (queue === null ? [] : lossFamiliesOf(queue.rules)), [queue]);
  const inReview = queue === null ? null : queue.count - outcomes.taken.size;

  function filterBy(change: Partial<CodexFilterValues>) {
    setFilters((now) => ({ ...now, ...change }));
    setDrawn(CODEX_CARDS_PER_STEP);
  }

  function press(id: string, action: CodexAction) {
    if (queue === null) return;
    // The answer the press was made over: a Refresh that lands meanwhile stands without it.
    const over = queue;
    curate(id, action, (answer) => setPressed((before) => ({
      queue: over,
      outcomes: recordPress(before.queue === over ? before.outcomes : NO_PRESS_OUTCOMES, id, action, answer),
    })));
  }

  return (
    <CodexReviewScreen
      shown={shown}
      inReview={inReview}
      drawn={drawn}
      trouble={trouble}
      refreshing={refreshing}
      filters={filters}
      lossFamilies={lossFamilies}
      held={held}
      onWords={(words) => filterBy({ words })}
      onRuleType={(ruleType) => filterBy({ ruleType })}
      onLossFamily={(lossFamily) => filterBy({ lossFamily })}
      onClearFilters={() => filterBy(NO_FILTERS)}
      onShowMore={() => setDrawn((now) => now + CODEX_CARDS_PER_STEP)}
      onRefresh={() => {
        refresh();
        setDrawn(CODEX_CARDS_PER_STEP);
      }}
      onCurate={press}
    />
  );
}
