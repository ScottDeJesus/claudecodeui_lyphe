import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { LeanContextAnalytics } from '@/shared/lean-analytics-types';
import { humanizeTokens } from '@/shared/spend';
import { Rule } from '@/shared/ui';
import { RowMarks } from '@/modules/analytics/charts/RowMarks';
import { StackBars } from '@/modules/analytics/charts/StackBars';
import { modelWords, usdWords } from '@/modules/analytics/sections/figureWords';

const PERCENT = 100;
/** What came back wears the chart ink, what stayed set aside the hollow fill (StackBars's fills 0 and 3). */
const CAME_BACK_FILL = 0;
const STAYED_FILL = 3;

/**
 * WHAT LEAN SET ASIDE, after the cost: one bar a chat as long as the tokens it set aside, cut at the share fetched back; the Lean
 * chats together first when there is more than one. Items stored, fetches, the model, turns and cost per turn ride each row as
 * marks. A chat the service did not count says so in its bar's place. Drawn by LeanContextSection.
 */
export function LeanFreedPart({ answer }: { answer: LeanContextAnalytics }) {
  const { t } = useTranslation('common');
  const headingId = useId();
  const { totals, chats } = answer;

  /** One whole as a bar: the tokens set aside, cut at the share that came back; unknown parts leave it whole. */
  const rowOf = (key: string, label: string, freed: number | null, share: number | null, marks: { key: string; words: string }[], strong: boolean) => {
    const percent = share === null ? null : Math.round(share * PERCENT);
    return {
      key,
      label,
      strong,
      marks: <RowMarks marks={marks} />,
      parts: freed === null || share === null ? [null, null] : [freed * share, freed * (1 - share)],
      partFigures: percent === null ? [null, null] : [t('analytics.leanContext.percent', { value: percent }), t('analytics.leanContext.percent', { value: PERCENT - percent })],
      total: freed,
      totalFigure: freed === null ? null : t('analytics.leanContext.freed', { tokens: humanizeTokens(freed) }),
      missing: freed === null ? t('analytics.leanContext.notCounted') : t('analytics.leanContext.nothingFreed'),
    };
  };
  /** The store's counts as marks, each only when the service counted it. */
  const countMarks = (stored: number | null, fetches: number | null) => [
    ...(stored === null ? [] : [{ key: 'stored', words: t('analytics.leanContext.marks.stored', { count: stored }) }]),
    ...(fetches === null ? [] : [{ key: 'fetches', words: t('analytics.leanContext.marks.fetches', { count: fetches }) }]),
  ];

  const rows = chats.map((chat) =>
    rowOf(
      `${chat.chat}/${chat.model}`,
      chat.title,
      chat.freed_tokens,
      chat.returned_share,
      [
        { key: 'model', words: modelWords(chat.model) },
        { key: 'turns', words: t('analytics.leanContext.marks.turns', { count: chat.turns }) },
        ...(chat.cost_usd === null ? [] : [{ key: 'cost', words: t('analytics.leanContext.marks.cost', { cost: usdWords(chat.cost_usd) }) }]),
        ...countMarks(chat.items_stored, chat.fetches),
      ],
      false,
    ),
  );
  const together =
    chats.length > 1 && totals !== null
      ? [rowOf('all', t('analytics.leanContext.allChats'), totals.freed_tokens, totals.returned_share, [{ key: 'chats', words: t('analytics.leanContext.marks.chats', { count: totals.chats }) }, ...countMarks(totals.items_stored, totals.fetches)], true)]
      : [];

  return (
    <section className="flex min-w-0 flex-col gap-4" aria-labelledby={headingId} data-lean-part="freed">
      <Rule id={headingId}>{t('analytics.leanContext.freedTitle')}</Rule>
      {chats.length === 0 ? (
        <p className="text-sm text-foreground">{t('analytics.leanContext.noLeanChats')}</p>
      ) : (
        <StackBars
          series={[
            { key: 'back', label: t('analytics.leanContext.cameBack'), fill: CAME_BACK_FILL },
            { key: 'away', label: t('analytics.leanContext.stayedAway'), fill: STAYED_FILL },
          ]}
          rows={[...together, ...rows]}
          label={t('analytics.leanContext.freedChart')}
        />
      )}
      <p className="text-xs text-muted-foreground">{t('analytics.leanContext.freedAbout', { days: answer.days })}</p>
    </section>
  );
}
