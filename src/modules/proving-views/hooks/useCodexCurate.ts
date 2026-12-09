import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { curateRule } from '@/modules/proving-views/utils/codexReviewModel';
import type { CodexAction, CurateAnswer } from '@/shared/codex-review-types';
import { useToast } from '@/shared/context/ToastContext';

/** The curate presses: those that are out, and the press itself. */
type CodexCurate = {
  /** The presses that are out: each pressed rule's id, with which of the three it was. Empty while none is. */
  held: ReadonlyMap<string, CodexAction>;
  /**
   * Sends one press, unless that card already has one out (its three presses are held meanwhile; another card's press is
   * sent on its own). On 200 it
   * hands the engine's answer to `onAnswered` and says Activated, Rejected or Reset; on a refusal it says the engine's
   * sentence in a danger toast and hands nothing on, so the card stays as it stood.
   */
  curate: (id: string, action: CodexAction, onAnswered: (answer: CurateAnswer) => void) => void;
};

/**
 * The Codex review's three presses (Approve & activate, Reject, Reset), one at a time per card, each a money path: a committed flip
 * is announced by the engine and bills re-price on it. Nothing is read again after a press; the view folds the answer in.
 *
 * Used by the proving-views module's `CodexReviewView`.
 */
export function useCodexCurate(): CodexCurate {
  const { t } = useTranslation();
  const toast = useToast();
  // The presses that are out, by rule id: a card's three presses are held while its own is out, and every other card stays live.
  const [held, setHeld] = useState<ReadonlyMap<string, CodexAction>>(() => new Map());

  function curate(id: string, action: CodexAction, onAnswered: (answer: CurateAnswer) => void) {
    if (held.has(id)) return;
    setHeld((now) => new Map(now).set(id, action));
    void curateRule(id, action).then((outcome) => {
      setHeld((now) => {
        const next = new Map(now);
        next.delete(id);
        return next;
      });
      if (outcome.kind === 'refused') {
        toast({ tone: 'danger', title: t('cerberus.provingViews.codexReview.toast.refused'), message: outcome.said ?? undefined });
        return;
      }
      onAnswered(outcome.answer);
      toast({ tone: 'positive', title: t(`cerberus.provingViews.codexReview.toast.${action}`) });
    });
  }

  return { held, curate };
}
