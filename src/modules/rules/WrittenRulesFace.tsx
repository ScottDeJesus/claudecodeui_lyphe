import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { MarkdownPreview } from '@/modules/markdown-preview';
import { HookMarks } from '@/modules/rules/HookMarks';
import { RemoveRuleDialog } from '@/modules/rules/RemoveRuleDialog';
import type { RemoveAsk, RemoveFailure } from '@/modules/rules/RemoveRuleDialog';
import { RULE_TEXT } from '@/modules/rules/ruleText';
import { useRuleLinks } from '@/modules/rules/hooks/useRuleLinks';
import { useWrittenRules } from '@/modules/rules/hooks/useWrittenRules';
import { landHere, writtenAnchor } from '@/modules/rules/ruleAnchors';
import type { RuleLanding, RulesFaceProps } from '@/modules/rules/ruleAnchors';
import { api, refusalSentence } from '@/shared/api';
import type { RuleSourceId, WrittenRule, WrittenRuleSource } from '@/shared/rules-types';
import { Banner, Button, Collapsible, CollapsibleContent, CollapsibleTrigger, EmptyState, FoldChevron, Rule, Spinner } from '@/shared/ui';
import { cn } from '@/shared/utils';

/** Each shelf under the name a person knows it by; the file's own path stands under it. */
const SOURCE_NAME = {
  claude: 'rules.written.sources.claude',
  rules: 'rules.written.sources.rules',
  requirements: 'rules.written.sources.requirements',
} as const satisfies Record<RuleSourceId, string>;

type WrittenRuleRowProps = {
  rule: WrittenRule;
  busy: boolean;
  onAsk: () => void;
  /** The row's id, which a hook's link lands on. */
  anchor: string;
  /** A hook's link landed here: the row is brought into view, focused and marked. */
  landed: boolean;
  /** The hooks that enforce this rule; with none it wears no mark. */
  hooks: readonly string[] | undefined;
  onGo: (landing: RuleLanding) => void;
};

/** One rule: its title is the press that opens its text; the marks of the hooks that enforce it and its quiet Remove stand beside it. */
function WrittenRuleRow({ rule, busy, onAsk, anchor, landed, hooks, onGo }: WrittenRuleRowProps) {
  const { t } = useTranslation();
  // Open is the row's own, so the text is drawn (MarkdownPreview) only while it is open.
  const [open, setOpen] = useState(false);

  return (
    <li
      id={anchor}
      tabIndex={-1}
      ref={landed ? landHere : undefined}
      aria-current={landed || undefined}
      className={cn('border-b border-border last:border-b-0', landed && 'bg-muted/60')}
      aria-busy={busy || undefined}
    >
      <Collapsible open={open} onOpenChange={setOpen}>
        <div className="flex items-center gap-1">
          <CollapsibleTrigger className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-md px-2 py-2 text-left text-sm text-foreground transition-colors hover:bg-muted/60">
            <FoldChevron collapsed={!open} className="text-muted-foreground" />
            <span className={cn('min-w-0 flex-1 font-medium [overflow-wrap:anywhere]', busy && 'text-muted-foreground')}>{rule.title}</span>
            {/* How much text leaves with the rule. A phone gives the room to the title; the remove question says the count again. */}
            <span className="hidden flex-none text-xs text-muted-foreground tabular-nums sm:inline">{t('rules.written.lines', { count: rule.lines })}</span>
          </CollapsibleTrigger>
          <HookMarks hooks={hooks} onGo={onGo} />
          <Button
            variant="ghost"
            size="sm"
            className="flex-none text-muted-foreground finger:h-11"
            busy={busy}
            aria-label={t('rules.remove.name', { title: rule.title })}
            onClick={onAsk}
          >
            {busy ? t('rules.remove.busy') : t('rules.remove.action')}
          </Button>
        </div>
        <CollapsibleContent>
          {open && (
            <div className={cn(RULE_TEXT, 'pr-2 pb-4 pl-8')}>
              <MarkdownPreview content={rule.text} />
            </div>
          )}
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

/**
 * The Written face: what every session is told, as the three files tell it. Each shelf stands under the kit's Rule (its name:
 * Global instructions, Session rules, Session requirements; its count at the line's end) with its file path, and each rule is
 * one row.
 *
 * THE TITLES ARE THE SCREEN. A rule's text is one press away, folded under its title; Remove is a quiet word at the row's end and
 * asks before anything goes (RemoveRuleDialog). There is no edit: a rule is kept or taken out whole. A rule a hook enforces wears that hook's
 * mark (HookMarks), which lands on the hook in the Hooks face; a hook's link that lands here marks the row.
 *
 * EVERY STATE: the first read is the kit's Spinner; a failed read says its sentence above the last good rows and offers Read
 * again; a shelf whose file is not there says so in a Banner where its rows would be; a shelf with no rule is an EmptyState.
 * A row whose Remove is out is held busy (its title quiet, its Remove saying Removing). A Remove that did not happen says so in
 * a line he can close, with the door's own sentence and the fact that the rule is still here; a rule that had already changed
 * (409) says that in a line of its own.
 */
export function WrittenRulesFace({ landOn, onGo }: RulesFaceProps) {
  const { t } = useTranslation();
  const { sources, loading, error, reload, takeSource } = useWrittenRules();
  const { hooksByRule, error: linksError } = useRuleLinks();
  // The rule whose Remove is out (source id, a colon, rule id), a 409's sentence, and a Remove that did not happen.
  const [busyId, setBusyId] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [removeFailed, setRemoveFailed] = useState<RemoveFailure | null>(null);
  // The rule a Remove was pressed on; the question is open while this is set.
  const [ask, setAsk] = useState<RemoveAsk | null>(null);

  const removeRule = async (sourceId: RuleSourceId, rule: WrittenRule) => {
    setBusyId(sourceId + ':' + rule.id);
    setChanged(false);
    setRemoveFailed(null);
    try {
      const response = await api.rules.removeWritten(sourceId, rule.id);
      if (response.ok) {
        // The door answers the shelf as it now stands, so the face draws that and reads nothing more.
        takeSource(((await response.json()) as { source: WrittenRuleSource }).source);
      } else if (response.status === 409) {
        // RULE_CHANGED: the shelf moved under the question, so the list is read again and nothing was removed.
        setChanged(true);
        await reload();
      } else {
        setRemoveFailed({ title: rule.title, sentence: await refusalSentence(response) });
      }
    } catch {
      // No answer at all (this app's own network): no door sentence to carry, and the rule is still there.
      setRemoveFailed({ title: rule.title, sentence: null });
    } finally {
      setBusyId(null);
    }
  };
  const onRemove = () => {
    if (ask?.kind === 'written') void removeRule(ask.source.id, ask.rule);
    setAsk(null);
  };
  const onReadAgain = () => void reload();
  const onRemoveFailedSeen = () => setRemoveFailed(null);
  const onChangedSeen = () => setChanged(false);

  return (
    <div className="flex flex-col gap-8 pt-5 pb-12">
      {(error !== null || removeFailed !== null || changed || linksError !== null) && (
        <div className="flex flex-col gap-2">
          {error !== null && (
            <Banner tone="warn" action={<Button variant="outline" size="sm" className="flex-none finger:h-11" onClick={onReadAgain}>{t('rules.readAgain')}</Button>}>
              {t('rules.readFailed', { sentence: error })}
              {sources !== null && ' ' + t('rules.lastGood')}
            </Banner>
          )}
          {removeFailed !== null && (
            <Banner tone="warn" onClose={onRemoveFailedSeen}>
              {removeFailed.sentence === null
                ? t('rules.remove.failedPlain', { title: removeFailed.title })
                : t('rules.remove.failed', { title: removeFailed.title, sentence: removeFailed.sentence })}
            </Banner>
          )}
          {changed && <Banner tone="info" onClose={onChangedSeen}>{t('rules.remove.changed')}</Banner>}
          {linksError !== null && <Banner tone="warn">{t('rules.links.readFailed', { sentence: linksError })}</Banner>}
        </div>
      )}

      {loading && sources === null && error === null && (
        <div className="flex justify-center py-16">
          <Spinner size={28} label={t('rules.written.reading')} />
        </div>
      )}

      {sources?.map((source) => {
        const headingId = 'rules-source-' + source.id;
        const count = source.rules.length;
        return (
          <section key={source.id} aria-labelledby={headingId}>
            <Rule id={headingId} level={2} end={source.missing ? undefined : t('rules.count', { count })}>{t(SOURCE_NAME[source.id])}</Rule>
            <p className="mt-1.5 font-mono text-xs [overflow-wrap:anywhere] text-muted-foreground">{source.path}</p>

            {source.missing && (
              <div className="pt-3">
                <Banner tone="warn">{t('rules.written.missing')}</Banner>
              </div>
            )}
            {!source.missing && count === 0 && (
              <div className="pt-3">
                <EmptyState size="sm" title={t('rules.written.none')} message={t('rules.written.noneMessage')} />
              </div>
            )}
            {count > 0 && (
              <ul className="mt-1.5">
                {source.rules.map((rule) => {
                  const anchor = writtenAnchor(source.id, rule.title);
                  return (
                    <WrittenRuleRow
                      key={rule.id}
                      rule={rule}
                      busy={busyId === source.id + ':' + rule.id}
                      onAsk={() => setAsk({ kind: 'written', source, rule })}
                      anchor={anchor}
                      landed={landOn === anchor}
                      hooks={hooksByRule.get(anchor)}
                      onGo={onGo}
                    />
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}

      <RemoveRuleDialog ask={ask} onRemove={onRemove} onKeep={() => setAsk(null)} />
    </div>
  );
}
