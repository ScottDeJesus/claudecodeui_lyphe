import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api, readApiJson } from '@/shared/api';
import type { CerberusFixSweep } from '@/shared/cerberus-types';
import { useToast } from '@/shared/context/ToastContext';

type FixSweepInput = {
  /** The page's own read, asked again once the sweep answered. */
  refresh: () => Promise<void>;
};

export type FixSweep = {
  sweeping: boolean;
  onSweep: () => void;
};

type Translate = ReturnType<typeof useTranslation>['t'];

/**
 * THE FIXES PAGE'S SWEEP: one press of `POST /api/cerberus/fix/sweep`, which takes up every check that is not passing
 * (failing and warn) with no fix yet, through the pipeline's own acts. The toast says in counts what it did, a refusal says why it did not run, and the page
 * re-reads either way.
 *
 * Used by FixesView.
 */
export function useFixSweep({ refresh }: FixSweepInput): FixSweep {
  const { t } = useTranslation();
  const toast = useToast();
  const [sweeping, setSweeping] = useState(false);

  const onSweep = () => {
    if (sweeping) return;
    setSweeping(true);
    void (async () => {
      try {
        const body: unknown = await readApiJson(await api.cerberus.sweepFix());
        if (!isSweep(body)) throw new Error('The sweep answered a body that is not its answer.');
        toast({
          tone: body.failed.length > 0 ? 'warn' : 'positive',
          title: t('cerberus.fixes.sweep.done', { count: body.takenUp.length }),
          message: sweepWords(body, t),
        });
      } catch (error) {
        toast({
          tone: 'warn',
          title: t('cerberus.fixes.sweep.notDone'),
          message: error instanceof Error ? error.message : String(error),
        });
      }
      await refresh();
      setSweeping(false);
    })();
  };

  return { sweeping, onSweep };
}

/** The toast's sentences: what waits behind a running diagnosis, what was refused, and what was left alone. */
function sweepWords(answer: CerberusFixSweep, t: Translate): string {
  const { skipped } = answer;
  const lines: string[] = [];
  if (answer.waiting.length > 0)
    lines.push(t('cerberus.fixes.sweep.waiting', { count: answer.waiting.length }));
  if (answer.failed.length > 0) {
    const keys = answer.failed.map((failure) => `${failure.key} (${failure.why})`).join('; ');
    lines.push(t('cerberus.fixes.sweep.failed', { count: answer.failed.length, keys }));
  }
  lines.push(
    t('cerberus.fixes.sweep.skipped', {
      muted: skipped.muted.length,
      diagnosing: skipped.diagnosing.length + skipped.waiting.length,
      ticket: skipped.ticket.length,
      offered: skipped.offered.length,
      nothing: skipped.nothing.length,
    }),
  );
  return lines.join(' ');
}

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/** The body is the sweep's answer only whole: an error envelope parses as JSON too. */
function isSweep(body: unknown): body is CerberusFixSweep {
  if (typeof body !== 'object' || body === null) return false;
  const answer = body as Record<string, unknown>;
  const skipped = answer.skipped;
  return (
    isTextList(answer.takenUp) &&
    isTextList(answer.waiting) &&
    Array.isArray(answer.failed) &&
    typeof skipped === 'object' &&
    skipped !== null &&
    ['muted', 'diagnosing', 'waiting', 'ticket', 'offered', 'nothing'].every((reason) =>
      isTextList((skipped as Record<string, unknown>)[reason]),
    )
  );
}
