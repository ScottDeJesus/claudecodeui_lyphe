import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { LeanChatRow, LeanContextAnalytics } from '@/shared/lean-analytics-types';
import type { DataTableColumn } from '@/shared/types';
import { humanizeTokens } from '@/shared/spend';
import { DataTable, Readout, Rule } from '@/shared/ui';
import { modelWords, usdWords } from '@/modules/analytics/sections/figureWords';

const PERCENT = 100;

/**
 * WHAT LEAN SET ASIDE, after the cost: tokens freed, items stored, how often stored material was fetched back and what share of it
 * came back, in total and per chat. The service's counts read as dashes when it did not answer. Drawn by LeanContextSection.
 */
export function LeanFreedPart({ answer }: { answer: LeanContextAnalytics }) {
  const { t } = useTranslation('common');
  const headingId = useId();
  const unknown = t('analytics.leanContext.unknown');
  const { totals, chats } = answer;
  const count = (value: number | null) => (value === null ? null : value.toLocaleString());
  const tokens = (value: number | null) => (value === null ? null : humanizeTokens(value));
  const share = (value: number | null) => (value === null ? null : `${Math.round(value * PERCENT)}%`);

  const columns: DataTableColumn<LeanChatRow>[] = [
    { key: 'title', label: t('analytics.leanContext.columns.chat'), render: (chat) => <span className="font-medium [overflow-wrap:anywhere]">{chat.title}</span> },
    { key: 'model', label: t('analytics.leanContext.columns.model'), render: (chat) => modelWords(chat.model) },
    { key: 'turns', label: t('analytics.leanContext.columns.turns'), align: 'end', render: (chat) => chat.turns.toLocaleString() },
    { key: 'cost', label: t('analytics.leanContext.columns.cost'), align: 'end', render: (chat) => (chat.cost_usd === null ? unknown : usdWords(chat.cost_usd)) },
    { key: 'freed', label: t('analytics.leanContext.columns.freed'), align: 'end', render: (chat) => tokens(chat.freed_tokens) ?? unknown },
    { key: 'stored', label: t('analytics.leanContext.columns.stored'), align: 'end', render: (chat) => count(chat.items_stored) ?? unknown },
    { key: 'fetches', label: t('analytics.leanContext.columns.fetches'), align: 'end', render: (chat) => count(chat.fetches) ?? unknown },
    { key: 'share', label: t('analytics.leanContext.columns.share'), align: 'end', render: (chat) => share(chat.returned_share) ?? unknown },
  ];

  return (
    <section className="flex min-w-0 flex-col gap-4" aria-labelledby={headingId} data-lean-part="freed">
      <Rule id={headingId}>{t('analytics.leanContext.freedTitle')}</Rule>
      <p className="text-xs text-muted-foreground">{t('analytics.leanContext.freedAbout', { days: answer.days })}</p>
      {chats.length === 0 ? (
        <p className="text-sm text-foreground">{t('analytics.leanContext.noLeanChats')}</p>
      ) : (
        <>
          <div className="[container-type:inline-size] min-w-0">
            <div className="grid grid-cols-2 gap-x-6 gap-y-4 [@container(min-width:640px)]:grid-cols-4">
              <Readout label={t('analytics.leanContext.totals.freed')} value={tokens(totals?.freed_tokens ?? null)} unknownLabel={unknown} />
              <Readout label={t('analytics.leanContext.totals.stored')} value={count(totals?.items_stored ?? null)} unknownLabel={unknown} />
              <Readout label={t('analytics.leanContext.totals.fetches')} value={count(totals?.fetches ?? null)} unknownLabel={unknown} />
              <Readout label={t('analytics.leanContext.totals.share')} value={share(totals?.returned_share ?? null)} note={t('analytics.leanContext.shareNote')} unknownLabel={unknown} />
            </div>
          </div>
          <div className="[container-type:inline-size] min-w-0 tabular-nums">
            <DataTable rows={chats} columns={columns} rowKey={(chat) => `${chat.chat}/${chat.model}`} label={t('analytics.leanContext.chatsLabel', { days: answer.days })} />
          </div>
        </>
      )}
    </section>
  );
}
