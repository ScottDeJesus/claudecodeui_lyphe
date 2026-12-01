import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useHookRows } from '@/modules/rules/hooks/useHookRows';
import { useRuleLinks } from '@/modules/rules/hooks/useRuleLinks';
import { hookAnchor, landHere, ruleLinkTarget } from '@/modules/rules/ruleAnchors';
import type { RuleLanding, RulesFaceProps } from '@/modules/rules/ruleAnchors';
import type { HookEvent, HookLinks, HookListEntry, HookRow, HookRuleLink } from '@/shared/rules-types';
import { Badge, Banner, Button, Collapsible, CollapsibleContent, CollapsibleTrigger, EmptyState, FoldChevron, Rule, Spinner } from '@/shared/ui';
import { cn } from '@/shared/utils';

/** The rows that wear their hook's id, by event and row index: each hook's first registration, so a link lands on one line. */
function firstRegistrations(events: HookEvent[] | null): ReadonlySet<string> {
  const seen = new Set<string>();
  const first = new Set<string>();
  events?.forEach((event, at) => {
    event.rows.forEach((row, index) => {
      if (seen.has(row.hook)) return;
      seen.add(row.hook);
      first.add(at + ':' + index);
    });
  });
  return first;
}

/**
 * The Hooks face: what runs on each event, read from the manifest and never written. One group per event in the manifest's
 * order, under the kit's Rule with its count at the line's end; a row is the hook's file, the tools it is held to ("only for"
 * and its matcher in a Badge, when it has one), and the first line of what the hook says it does.
 *
 * NOTHING HERE CHANGES ANYTHING, and the first line says why: hooks are part of the system and are not removed here, so the face
 * has no Remove and no question. Its presses only go somewhere: under a hook, each rule it enforces (hooks/HOOK_RULES.toml) is a
 * press that lands on that rule in its face, a name gone stale is a warn Badge with no press, and a hook that holds an
 * operator-owned list folds it open under its line, read-only (a list that could not be read is a warn Badge there instead).
 *
 * EVERY STATE: the first read is the Spinner, a manifest with no event is an EmptyState, and a failed read says its sentence
 * above the last good rows and, the face having no Read again, says how to read again: the face reads each time its tab is opened.
 */
export function HooksFace({ landOn, onGo }: RulesFaceProps) {
  const { t } = useTranslation();
  const { events, loading, error } = useHookRows();
  const { byHook, error: linksError } = useRuleLinks();
  const anchored = useMemo(() => firstRegistrations(events), [events]);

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
        {linksError !== null && <Banner tone="warn">{t('rules.links.readFailed', { sentence: linksError })}</Banner>}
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
              {event.rows.map((row, index) => {
                const anchor = anchored.has(at + ':' + index) ? hookAnchor(row.hook) : null;
                return (
                  <HookLine
                    key={index + ':' + row.command}
                    row={row}
                    links={byHook.get(row.hook)}
                    anchor={anchor}
                    landed={anchor !== null && anchor === landOn}
                    onGo={onGo}
                  />
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

type HookLineProps = {
  row: HookRow;
  /** What HOOK_RULES.toml says of this hook; undefined when it names it nowhere. */
  links: HookLinks | undefined;
  /** The row's id, worn by the hook's first registration only; null on its others. */
  anchor: string | null;
  /** A rule's hook mark landed here: the row is brought into view, focused and marked. */
  landed: boolean;
  onGo: (landing: RuleLanding) => void;
};

/** One registration: the hook, what it is held to and says it does, the rules it enforces, and the list it holds. */
function HookLine({ row, links, anchor, landed, onGo }: HookLineProps) {
  const { t } = useTranslation();
  return (
    <li
      id={anchor ?? undefined}
      tabIndex={anchor === null ? undefined : -1}
      ref={landed ? landHere : undefined}
      aria-current={landed || undefined}
      className={cn('border-b border-border px-2 py-2.5 last:border-b-0', landed && 'bg-muted/60')}
    >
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
      {links !== undefined && links.rules.length > 0 && <EnforcedRules hook={row.hook} rules={links.rules} onGo={onGo} />}
      {/* The list is drawn once, on the hook's first registration; its other lines carry only the rules it enforces. */}
      {anchor !== null && links !== undefined && links.list !== null && <HeldList entries={links.list} />}
      {anchor !== null && links !== undefined && links.listError !== null && (
        <div className="mt-1.5">
          <Badge as="span" tone="warn" className="max-w-full text-left [overflow-wrap:anywhere] whitespace-normal" title={links.listError}>
            {t('rules.links.listBroken')}
          </Badge>
        </div>
      )}
    </li>
  );
}

type EnforcedRulesProps = { hook: string; rules: HookRuleLink[]; onGo: (landing: RuleLanding) => void };

/**
 * The rules a hook enforces, each by its title as a press to it, named with its hook too so two hooks' links to one rule are told
 * apart; a name gone stale says so in a warn Badge and presses nowhere.
 */
function EnforcedRules({ hook, rules, onGo }: EnforcedRulesProps) {
  const { t } = useTranslation();
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
      <span>{t('rules.links.enforces')}</span>
      {rules.map((link, at) => {
        const target = ruleLinkTarget(link);
        if (target === null) {
          return (
            <Badge
              key={at}
              as="span"
              tone="warn"
              className="max-w-full text-left [overflow-wrap:anywhere] whitespace-normal"
              title={link.kind === 'docstore' ? link.token : undefined}
            >
              {link.kind === 'written' ? t('rules.links.brokenWritten', { title: link.title }) : t('rules.links.brokenStore')}
            </Badge>
          );
        }
        return (
          <Button
            key={at}
            variant="ghost"
            size="sm"
            className="h-auto min-h-8 max-w-full py-1 text-left [overflow-wrap:anywhere] whitespace-normal finger:min-h-11"
            aria-label={t('rules.links.toRule', { title: target.title, hook })}
            onClick={() => onGo(target.landing)}
          >
            {target.title}
          </Button>
        );
      })}
    </div>
  );
}

/** The operator-owned list a hook holds, folded under its line: each entry and what is said in its place. Read-only. */
function HeldList({ entries }: { entries: HookListEntry[] }) {
  const { t } = useTranslation();
  // Open is the line's own, so the list is drawn only while he reads it.
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-1">
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger className="flex min-h-11 items-center gap-2 rounded-md px-1 text-left text-xs text-muted-foreground transition-colors hover:bg-muted/60">
          <FoldChevron collapsed={!open} />
          {t('rules.links.list', { count: entries.length })}
        </CollapsibleTrigger>
        <CollapsibleContent>
          {open && (
            <ul className="space-y-1.5 pb-1 pl-7 text-sm">
              {entries.map((item, at) => (
                <li key={at} className="[overflow-wrap:anywhere]">
                  <span className="text-foreground">{item.entry}</span>
                  <span className="text-muted-foreground">
                    {' — ' + (item.instead === null ? t('rules.links.leaveOut') : t('rules.links.sayInstead', { instead: item.instead }))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
