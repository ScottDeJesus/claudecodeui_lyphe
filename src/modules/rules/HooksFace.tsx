import { useTranslation } from 'react-i18next';

import { useHookRows } from '@/modules/rules/hooks/useHookRows';
import { Badge, Banner, EmptyState, Rule, Spinner } from '@/shared/ui';

/**
 * The Hooks face: what runs on each event, read from the manifest and never written. One group per event in the manifest's
 * order, under the kit's Rule with its count at the line's end; a row is the hook's file, the tools it is held to ("only for"
 * and its matcher in a Badge, when it has one), and the first line of what the hook says it does.
 *
 * NOTHING HERE CHANGES ANYTHING, and the first line says why: hooks are part of the system and are not removed here. The face
 * is a reading, so it has no fold, no Remove, no question and no press of any kind.
 *
 * EVERY STATE: the first read is the Spinner, a manifest with no event is an EmptyState, and a failed read says its sentence
 * above the last good rows and, the face having no press, says how to read again: the face reads each time its tab is opened.
 */
export function HooksFace() {
  const { t } = useTranslation();
  const { events, loading, error } = useHookRows();

  return (
    <div className="flex flex-col gap-8 pt-5 pb-12">
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{t('rules.hooks.standing')}</p>
        {error !== null && (
          <Banner tone="warn">
            {t('rules.readFailed', { sentence: error })}
            {events !== null && ' ' + t('rules.lastGood')}
            {' ' + t('rules.hooks.openAgain')}
          </Banner>
        )}
      </div>

      {loading && events === null && error === null && (
        <div className="flex justify-center py-16">
          <Spinner size={28} label={t('rules.hooks.reading')} />
        </div>
      )}

      {events !== null && events.length === 0 && <EmptyState title={t('rules.hooks.none')} message={t('rules.hooks.noneMessage')} />}

      {events?.map((event, at) => {
        const headingId = 'rules-hooks-' + at;
        return (
          <section key={at + ':' + event.name} aria-labelledby={headingId}>
            <Rule id={headingId} level={2} end={t('rules.hooks.count', { count: event.rows.length })}>
              {/* An event is named as the manifest spells it: the Rule sets capitals, and an identifier keeps its own. */}
              <span className="tracking-normal normal-case">{event.name}</span>
            </Rule>
            <ul className="mt-1">
              {event.rows.map((row, index) => (
                <li key={index + ':' + row.command} className="border-b border-border px-2 py-2.5 last:border-b-0">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className="min-w-0 font-mono text-[13px] [overflow-wrap:anywhere] text-foreground">{row.hook}</span>
                    {row.matcher !== null && (
                      <span className="inline-flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
                        {t('rules.hooks.matcherFor')}
                        <Badge as="span" tone="neutral" className="max-w-full text-left font-mono [overflow-wrap:anywhere] whitespace-normal">
                          {row.matcher}
                        </Badge>
                      </span>
                    )}
                  </div>
                  {row.summary !== null && <p className="mt-1 text-sm text-muted-foreground">{row.summary}</p>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
