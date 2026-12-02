import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { HealRuleList, useHeal } from '@/modules/heal';
import type { HealRule, HealRuleShelfLink } from '@/modules/heal';
import { useWrittenRules } from '@/modules/rules/hooks/useWrittenRules';
import { writtenAnchor } from '@/modules/rules/ruleAnchors';
import type { RuleLanding } from '@/modules/rules/ruleAnchors';
import type { RuleSourceId, WrittenRuleSource } from '@/shared/rules-types';
import type { ProjectChoice } from '@/shared/types';
import { AsleepMark, Collapsible, CollapsibleContent, CollapsibleTrigger, EmptyState, FoldChevron, Spinner } from '@/shared/ui';

/** How much of his sentence, as plain words, must stand in a written rule for the two to be read as one. */
const MATCH_PREFIX_CHARS = 60;

type CorrectionsFaceProps = { onGo: (landing: RuleLanding) => void; projectChoices: readonly ProjectChoice[] };

/**
 * The Proposed face: the corrections he gave more than once, each lifted by the heal as a rule in his own words, NOT IN FORCE until
 * he files it. The cards are the heal module's own (HealRuleList, through its barrel): the same presses, states and words, read
 * from the app's one heal reading (useHeal), so a frame that changes the ledger changes this face as it did the Heal panel.
 *
 * ONE STORY WITH THE WRITTEN FACE: a correction whose words stand in a written rule on its shelf wears a press that opens Written
 * on that rule, the landing the hook links use. Found by its words, because the ledger keeps no id of the shelf entry; a rule the
 * words do not find wears nothing rather than a guess. A shelf read that fails costs only the links.
 *
 * A CLOSED correction (one he discarded, or one a session withdrew, a chat's candidate included) is folded under its count: nothing was filed and the
 * ledger keeps it, so it stays one press away rather than among those waiting.
 */
export function CorrectionsFace({ onGo, projectChoices }: CorrectionsFaceProps) {
  const { t } = useTranslation();
  const { state, refresh } = useHeal();
  const { sources } = useWrittenRules();
  // The closed fold starts shut on every visit: a closed correction is one press away, never among those still standing.
  const [closedOpen, setClosedOpen] = useState(false);
  const goToShelf = useCallback((rule: HealRule): HealRuleShelfLink | null => {
    const written = writtenRuleOf(rule, sources ?? []);
    if (written === null) return null;
    return {
      label: t('rules.corrections.toWritten'),
      title: written.title,
      onGo: () => onGo({ face: 'written', anchor: writtenAnchor(written.source, written.title) }),
    };
  }, [sources, onGo, t]);

  if (state.phase === 'loading') {
    return <div className="flex justify-center py-10"><Spinner label={t('rules.corrections.reading')} /></div>;
  }
  if (state.phase === 'error') {
    return (
      <div className="flex justify-center py-10">
        <EmptyState icon={AsleepMark} title={t('rules.corrections.unreadable')} message={state.reason} actionLabel={t('rules.corrections.retry')} onAction={() => void refresh()} />
      </div>
    );
  }

  // `rules` is absent on a worker that predates the list: that reads as none, never as a broken face.
  const rules = state.summary.rules ?? [];
  const more = state.summary.rules_more ?? 0;
  const closed = rules.filter(isClosed);
  const open = rules.filter((rule) => !isClosed(rule));
  return (
    <div className="flex min-w-0 flex-col gap-4 py-4" data-rules-face="corrections">
      <p className="text-sm text-muted-foreground">{t('rules.corrections.lead')}</p>
      {(open.length > 0 || more > 0 || closed.length === 0) && (
        <HealRuleList rules={open} more={more} projectChoices={projectChoices} goToShelf={goToShelf} />
      )}
      {closed.length > 0 && (
        <Collapsible open={closedOpen} onOpenChange={setClosedOpen} data-rules-corrections-closed>
          <CollapsibleTrigger className="flex items-center gap-1.5 text-left text-xs text-muted-foreground hover:text-foreground finger:min-h-11">
            <FoldChevron collapsed={!closedOpen} />
            {t('rules.corrections.closed', { count: closed.length })}
          </CollapsibleTrigger>
          <CollapsibleContent aria-hidden={!closedOpen}>
            <div className="mt-3">
              <HealRuleList rules={closed} more={0} projectChoices={projectChoices} goToShelf={goToShelf} />
            </div>
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  );
}

/**
 * A correction that ended unfiled: he discarded it or a session withdrew it, whether the heal lifted it or a chat queued it.
 * A shelf entry with no decision is on a shelf and stays open.
 */
function isClosed(rule: HealRule): boolean {
  if (rule.decision === null) return false;
  return rule.decision.status === 'rejected' || rule.decision.status === 'withdrawn';
}

/** A shelf's text as plain lower-case words: bold, code ticks, bullets and heading marks dropped, one run of spaces. */
function plainWords(text: string): string {
  return text.replace(/\*\*|`/g, '').replace(/^\s*(?:[-*]|#{1,6})\s+/gm, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * The written rule a correction's words stand in, on the shelf it lands on; null for a project's memory (not a written shelf) or
 * words no rule holds. A chat's candidate is quoted as "<name> — <body>", and a name may hold a dash, so every tail after a
 * " — " is tried as well.
 */
function writtenRuleOf(rule: HealRule, sources: readonly WrittenRuleSource[]): { source: RuleSourceId; title: string } | null {
  if (rule.shelf === 'memory') return null;
  const source = sources.find((candidate) => candidate.id === rule.shelf);
  if (source === undefined) return null;
  const parts = rule.quote.split(' — ');
  const said = parts.map((_, index) => parts.slice(index).join(' — '))
    .map((words) => plainWords(words).slice(0, MATCH_PREFIX_CHARS))
    .filter((words) => words.length > 0);
  const found = source.rules.find((written) => {
    const body = plainWords(written.title + ' ' + written.text);
    return said.some((words) => body.includes(words));
  });
  return found === undefined ? null : { source: source.id, title: found.title };
}
