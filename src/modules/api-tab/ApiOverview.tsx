import { ArrowRight, RefreshCw } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useApiOverview } from '@/modules/api-tab/hooks/useApiOverview';
import type { ApiOverviewRange, ApiProviderId, ApiProviderSpend } from '@/modules/api-tab/hooks/useApiOverview';
import { SCREEN_FRAME } from '@/shared/constants';
import { Button, DayChart, IconWord, Readout, Rule, ScrollArea, SegmentedControl, ShareBar, Spinner } from '@/shared/ui';
import { cn } from '@/shared/utils';

const RANGES: ApiOverviewRange[] = ['today', '7d', '30d'];

/** Dollars as the overview says them: three places under a dollar, two from there. */
function usd(amount: number | null): string {
  if (amount === null || !Number.isFinite(amount)) return '—';
  return amount < 1 ? `$${amount.toFixed(3)}` : `$${amount.toFixed(2)}`;
}

type ApiOverviewProps = {
  /** Opens one service's own view (its sub-tab). */
  onOpen: (id: ApiProviderId) => void;
};

/**
 * THE API TAB'S OVERVIEW: the three services side by side, so where the money goes is read at a glance.
 * - WHAT THE WINDOW COST: the total, and each service as a bar against the dearest with its dollars and its share. A service that
 *   could not be read says so and is left out of the comparison. Each row has the press to that service's own view.
 * - A DAY AT A TIME: one small chart for each service over its own days, each on its own scale (they differ by an order of size),
 *   with the day under the pointer read out.
 * The window (today, 7 days, 30 days) is asked of all three at once.
 *
 * Rendered by `ApiPanel` as its first sub-tab.
 */
export function ApiOverview({ onOpen }: ApiOverviewProps) {
  const { t } = useTranslation();
  const spendId = useId();
  const daysId = useId();
  // The window all three are asked for.
  const [range, setRange] = useState<ApiOverviewRange>('7d');
  const { spends, refresh } = useApiOverview(range);

  const names: Record<ApiProviderId, string> = { jev: t('api.subtabs.jev'), deepseek: t('api.subtabs.deepseek'), gemini: t('api.subtabs.gemini') };
  const rangeWords: Record<ApiOverviewRange, string> = {
    today: t('api.overview.range.today', { defaultValue: 'Today' }),
    '7d': t('api.overview.range.7d', { defaultValue: '7 days' }),
    '30d': t('api.overview.range.30d', { defaultValue: '30 days' }),
  };

  if (spends === null) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  const read = spends.filter((spend) => !spend.failed && spend.usd !== null);
  const total = read.reduce((sum, spend) => sum + (spend.usd ?? 0), 0);
  const most = read.reduce((max, spend) => Math.max(max, spend.usd ?? 0), 0);
  const refreshWord = t('api.overview.refresh', { defaultValue: 'Refresh' });
  const row = (spend: ApiProviderSpend) => {
    const open = t('api.overview.open', { defaultValue: 'Open {{name}}', name: names[spend.id] });
    return (
      <li key={spend.id} className="col-span-4 grid grid-cols-subgrid items-center" data-api-overview-row={spend.id}>
        <span className="text-sm font-medium text-foreground">{names[spend.id]}</span>
        {spend.failed || spend.usd === null ? (
          <span className="col-span-2 text-sm text-muted-foreground">
            {spend.failed ? t('api.overview.failed', { defaultValue: 'Could not be read' }) : t('api.overview.unpriced', { defaultValue: 'No price on file' })}
          </span>
        ) : (
          <>
            <ShareBar share={most === 0 ? 0 : spend.usd / most} />
            <span className="whitespace-nowrap text-right text-sm tabular-nums text-foreground">
              {usd(spend.usd)}
              <span className="ml-2 inline-block w-10 text-right text-xs text-muted-foreground">{total === 0 ? '—' : `${Math.round((spend.usd / total) * 100)}%`}</span>
            </span>
          </>
        )}
        <Button variant="outline" size="icon" className="size-9 finger:size-11" aria-label={open} title={open} onClick={() => onOpen(spend.id)}>
          <ArrowRight aria-hidden="true" />
        </Button>
      </li>
    );
  };

  return (
    <ScrollArea className="h-full">
      <div className={cn(SCREEN_FRAME, 'flex flex-col gap-8 py-6')} data-api-overview="">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl
            label={t('api.overview.rangeLabel', { defaultValue: 'Window' })}
            options={RANGES.map((value) => ({ value, label: rangeWords[value] }))}
            value={range}
            onChange={setRange}
          />
          <Button variant="outline" className="h-9 finger:size-11 finger:px-0" aria-label={refreshWord} title={refreshWord} onClick={refresh}>
            <IconWord icon={RefreshCw} word={refreshWord} />
          </Button>
        </div>

        <section className="grid grid-cols-1 gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]" aria-labelledby={spendId}>
          <Readout
            size="lg"
            label={t('api.overview.total', { defaultValue: 'All three · {{range}}', range: rangeWords[range] })}
            value={read.length === 0 ? null : usd(total)}
            unknownLabel={t('api.overview.unknown', { defaultValue: 'not known' })}
          />
          <div className="flex min-w-0 flex-col gap-3">
            <Rule id={spendId} end={rangeWords[range]}>{t('api.overview.spendTitle', { defaultValue: 'Where it went' })}</Rule>
            <ul className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_auto_auto] items-center gap-x-4 gap-y-3">{spends.map(row)}</ul>
          </div>
        </section>

        <section className="flex flex-col gap-4" aria-labelledby={daysId}>
          <Rule id={daysId}>{t('api.overview.daysTitle', { defaultValue: 'A day at a time' })}</Rule>
          <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-3">
            {spends.map((spend) => (
              <div key={spend.id} className="flex min-w-0 flex-col gap-2" data-api-overview-days={spend.id}>
                {spend.days.length === 0 ? (
                  <>
                    <p className="text-sm font-medium text-foreground">{names[spend.id]}</p>
                    <p className="text-sm text-muted-foreground">
                      {spend.failed ? t('api.overview.failed', { defaultValue: 'Could not be read' }) : t('api.overview.noDays', { defaultValue: 'No days yet' })}
                    </p>
                  </>
                ) : (
                  <DayChart
                    form="columns"
                    series={[{ label: names[spend.id], total: usd(spend.days.reduce((sum, day) => sum + day.usd, 0)), mark: 'ink' }]}
                    days={spend.days.map((day) => ({ day: day.day, values: [day.usd], figures: [usd(day.usd)] }))}
                    label={t('api.overview.daysPlot', { defaultValue: '{{name}} spend by day, {{count}} days', name: names[spend.id], count: spend.days.length })}
                    tickWords={(value) => usd(value)}
                    todayLabel={t('api.overview.todayLabel', { defaultValue: 'today' })}
                  />
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </ScrollArea>
  );
}
