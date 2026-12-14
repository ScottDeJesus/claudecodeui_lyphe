import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { callerOf, countWords, monthWords, readWords, usdWords } from '@/modules/gemini-spend/geminiFigures';
import { GeminiRow, GeminiRows } from '@/modules/gemini-spend/GeminiRow';
import type { RoutesUsage } from '@/modules/gemini-spend/types';
import { Badge, EmptyState, Rule } from '@/shared/ui';

type GeminiRoutesSectionProps = {
  /** The Routes door's answer for the window. A door that did not answer is GeminiDoorDown, in this same place. */
  routes: RoutesUsage;
};

/**
 * Google Routes: what drive times cost, in the section after CloudCLI's. The window's dollars stand at the rule's end.
 * Under the head, one line for the calendar month, because Google bills by it: the billable requests against the free
 * ones, and what the month has cost. Then who asked, one row a caller, named in words and never by the door's own string: its kept drive times and when it last asked
 * after its name, a mark when any of its requests failed, then its calls and dollars in the cells every list of the
 * view shares. Under them, the processes the requests left from. A caller that bought nothing and was answered from
 * kept drives reads "No calls" with its kept count beside it.
 *
 * A window nothing asked in is "No calls", with the month's line still above it. A SKU no price row covers is said, by the name its row carries, in
 * one line. The last lines say what a call and a kept drive time are, and the door's own cost basis as served.
 */
export function GeminiRoutesSection({ routes }: GeminiRoutesSectionProps) {
  const { t } = useTranslation();
  const headingId = useId();
  const { month } = routes;
  const requests = t(month.billable_calls === 1 ? 'api.gemini.routes.request' : 'api.gemini.routes.requests', { requests: countWords(month.billable_calls) });
  const keptWords = (kept: number) => t('api.gemini.routes.kept', { kept: countWords(kept) });
  const askedWords = (kept: number, lastAt: string) => {
    const when = readWords(lastAt);
    return when === null ? keptWords(kept) : t('api.gemini.routes.keptLast', { kept: countWords(kept), when });
  };
  const empty = routes.callers.length === 0 && routes.processes.length === 0;
  // Who asked, in words: the door's own string ("no request", "machine eis-backend") is drawn only for a caller this view does not know.
  const callerWords = (caller: string) => {
    const who = callerOf(caller);
    if (who.kind === 'person') return t('api.gemini.routes.caller.person', { name: who.name });
    if (who.kind === 'machine') return t('api.gemini.routes.caller.machine', { name: who.name });
    if (who.kind === 'proof') return t('api.gemini.routes.caller.proof');
    if (who.kind === 'none') return t('api.gemini.routes.caller.none');
    return who.name;
  };
  // An unpriced SKU by the name its row carries ("Routes: Compute Routes Pro"); its id only when the door listed no row for it.
  const unpriced = routes.unpriced_skus.map((sku) => routes.skus.find((row) => row.sku === sku)?.label ?? sku);

  return (
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby={headingId} data-gemini-section="routes">
      <Rule id={headingId} end={usdWords(routes.cost_usd)}>
        {t('api.gemini.routes.title')}
      </Rule>
      <p className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm text-muted-foreground" data-gemini-routes-month>
        <span className="min-w-0">{t('api.gemini.routes.month', { month: monthWords(month.month), requests, free: countWords(month.free_calls) })}</span>
        <span className="flex-none font-mono text-xs text-foreground tabular-nums">{t('api.gemini.routes.monthCost', { usd: usdWords(month.cost_usd) })}</span>
      </p>
      {empty ? (
        <EmptyState size="sm" title={t('api.gemini.routes.empty')} message={t('api.gemini.routes.emptyNote')} />
      ) : (
        <>
          {routes.callers.length > 0 && (
            <div className="flex min-w-0 flex-col gap-3" data-gemini-routes-callers>
              <Rule level={4} end={routes.callers.length}>
                {t('api.gemini.routes.callers')}
              </Rule>
              <GeminiRows>
                {routes.callers.map((caller) => (
                  <GeminiRow
                    key={caller.caller}
                    name={callerWords(caller.caller)}
                    detail={askedWords(caller.kept, caller.last_at)}
                    marks={
                      caller.failures > 0 && (
                        <Badge as="span" tone="warn" className="text-xs" data-gemini-mark="failures">
                          <span aria-hidden="true">▲</span>&nbsp;{t('api.gemini.routes.failures', { failures: countWords(caller.failures) })}
                        </Badge>
                      )
                    }
                    calls={caller.calls}
                    costUsd={caller.cost_usd}
                  />
                ))}
              </GeminiRows>
            </div>
          )}
          {routes.processes.length > 0 && (
            <div className="flex min-w-0 flex-col gap-3" data-gemini-routes-processes>
              <Rule level={4} end={routes.processes.length}>
                {t('api.gemini.routes.processes')}
              </Rule>
              <GeminiRows>
                {routes.processes.map((row) => (
                  <GeminiRow key={row.process} name={row.process} mono detail={keptWords(row.kept)} calls={row.calls} costUsd={row.cost_usd} />
                ))}
              </GeminiRows>
            </div>
          )}
        </>
      )}
      {routes.unpriced_skus.length > 0 && (
        <p className="text-xs text-muted-foreground" data-gemini-routes-unpriced>
          {t('api.gemini.routes.unpriced', { skus: unpriced.join(', ') })}
        </p>
      )}
      <p className="text-xs text-muted-foreground" data-gemini-routes-what>
        {t('api.gemini.routes.what')}
        <span className="block" data-gemini-routes-basis>
          {routes.cost_basis}
        </span>
      </p>
    </section>
  );
}
