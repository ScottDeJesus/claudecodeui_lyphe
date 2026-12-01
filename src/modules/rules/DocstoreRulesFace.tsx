import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { MarkdownPreview } from '@/modules/markdown-preview';
import { HookMarks } from '@/modules/rules/HookMarks';
import { RemoveRuleDialog } from '@/modules/rules/RemoveRuleDialog';
import type { RemoveAsk, RemoveFailure } from '@/modules/rules/RemoveRuleDialog';
import { RULE_TEXT } from '@/modules/rules/ruleText';
import { useDocstoreRules } from '@/modules/rules/hooks/useDocstoreRules';
import { useRuleBody } from '@/modules/rules/hooks/useRuleBody';
import { useRuleLinks } from '@/modules/rules/hooks/useRuleLinks';
import { docstoreAnchor, landHere } from '@/modules/rules/ruleAnchors';
import type { RuleLanding, RulesFaceProps } from '@/modules/rules/ruleAnchors';
import { api, refusalSentence } from '@/shared/api';
import type { DocstoreRule } from '@/shared/rules-types';
import { Banner, Button, Collapsible, CollapsibleContent, CollapsibleTrigger, EmptyState, FoldChevron, Input, Spinner } from '@/shared/ui';
import { cn } from '@/shared/utils';

/** A package as the store names it, and the key its rows are grouped by. */
const packageKey = (row: DocstoreRule) => row.repo + ':' + row.packagePath;

/** The search reads a row's token, its title and its package (by key and by name), whatever the case. */
function matches(row: DocstoreRule, needle: string): boolean {
  return [row.token, row.title, packageKey(row), row.packageName].some((word) => word.toLowerCase().includes(needle));
}

/** A package key that wraps at its slashes: a narrow screen breaks it between folders and never inside a name. */
function atSlashes(key: string) {
  return key.split('/').flatMap((part, at) => (at === 0 ? [part] : [<wbr key={at} />, '/' + part]));
}

type PackageGroup = { key: string; rows: DocstoreRule[]; total: number };

/** The rows by package, in the packages' alphabetical order so a group stays where it was; a package with no hit is left out. */
function groupsOf(rows: DocstoreRule[], needle: string): PackageGroup[] {
  const groups = new Map<string, PackageGroup>();
  for (const row of rows) {
    const key = packageKey(row);
    const group = groups.get(key) ?? { key, rows: [], total: 0 };
    group.total += 1;
    if (needle === '' || matches(row, needle)) group.rows.push(row);
    groups.set(key, group);
  }
  return [...groups.values()].filter((group) => group.rows.length > 0).sort((a, b) => a.key.localeCompare(b.key));
}

type DocstoreRuleRowProps = {
  row: DocstoreRule;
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

/** One rule row: its token and its title are the press; open, it shows its body and the files it governs. */
function DocstoreRuleRow(props: DocstoreRuleRowProps) {
  const { row, busy, onAsk, anchor, landed, hooks, onGo } = props;
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { body, bodyError } = useRuleBody(row.token, open);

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
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <span className="mr-2 font-mono text-xs text-muted-foreground">{row.token}</span>
              <span className={cn('font-medium', busy && 'text-muted-foreground')}>{row.title}</span>
            </span>
          </CollapsibleTrigger>
          <HookMarks hooks={hooks} onGo={onGo} />
          <Button variant="ghost" size="sm" className="flex-none text-muted-foreground finger:h-11" busy={busy} aria-label={t('rules.remove.name', { title: row.token })} onClick={onAsk}>
            {busy ? t('rules.remove.busy') : t('rules.remove.action')}
          </Button>
        </div>
        <CollapsibleContent>
          {open && (
            <div className="space-y-3 pr-2 pb-4 pl-8">
              {bodyError !== null && <Banner tone="warn">{t('rules.docstore.rowFailed', { sentence: bodyError })}</Banner>}
              {bodyError === null && body === undefined && (
                <div className="flex justify-start py-2">
                  <Spinner size={20} label={t('rules.docstore.readingRow')} />
                </div>
              )}
              {body !== undefined && (
                <div className={RULE_TEXT}>
                  <MarkdownPreview content={body.body} />
                </div>
              )}
              <div>
                <p className="text-xs font-medium text-muted-foreground">{t('rules.docstore.governs')}</p>
                {row.governs.length === 0 && <p className="mt-1 text-xs text-muted-foreground">{t('rules.docstore.governsNone')}</p>}
                {row.governs.length > 0 && (
                  <ul className="mt-1 space-y-0.5">
                    {row.governs.map((file) => (
                      <li key={file} className="font-mono text-xs [overflow-wrap:anywhere] text-foreground">{file}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

/**
 * The DocStore face: the store's rule rows, found by search or by package.
 *
 * THE SEARCH LEADS, over token, title and package, because nobody reads hundreds of rows: beside it stands how many rules there
 * are and in how many packages, or how many match. Under it each package (repo:path) is one fold with its count, closed until it
 * is pressed or the search finds a row in it; a package with no hit is not drawn while he searches.
 *
 * A row shows its token and its title; open, its body (the row's own read, drawn by MarkdownPreview) and the files it governs.
 * Remove is the same quiet word and the same question as on the Written face, and a row a hook enforces wears its mark as there.
 * A hook's link that lands here opens the row's package and marks the row.
 *
 * EVERY STATE: the first read is the Spinner, an empty store and a search with no hit are each an EmptyState (the second offers
 * Clear search), and a failed read says its sentence above the last good rows and offers Read again. A Remove that did not
 * happen says so in a line he can close, with the door's own sentence and the fact that the rule is still here; a row that was
 * already gone (404) says that in a line of its own.
 */
export function DocstoreRulesFace({ landOn, onGo }: RulesFaceProps) {
  const { t } = useTranslation();
  const { rows, loading, error, reload } = useDocstoreRules();
  const { hooksByRule, error: linksError } = useRuleLinks();
  // He shut the package a hook's link opened: it stays shut until he opens it again.
  const [landedShut, setLandedShut] = useState(false);
  // The row whose Remove is out, a 404's sentence, and a Remove that did not happen.
  const [busyToken, setBusyToken] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [removeFailed, setRemoveFailed] = useState<RemoveFailure | null>(null);
  const [query, setQuery] = useState('');
  // The folds he opened by hand, and, while he searches, the ones he shut: a search opens every package it finds a row in.
  const [pressed, setPressed] = useState<ReadonlySet<string>>(new Set());
  const [shut, setShut] = useState<ReadonlySet<string>>(new Set());
  const [ask, setAsk] = useState<RemoveAsk | null>(null);

  const needle = query.trim().toLowerCase();
  const searching = needle !== '';
  const groups = useMemo(() => groupsOf(rows ?? [], needle), [rows, needle]);
  const total = rows?.length ?? 0;
  const shown = groups.reduce((sum, group) => sum + group.rows.length, 0);
  // The package of the row a hook's link landed on stands open, so the row is drawn and brought into view.
  const landedKey = useMemo(() => {
    const landed = rows?.find((row) => docstoreAnchor(row.token) === landOn);
    return landed === undefined ? null : packageKey(landed);
  }, [rows, landOn]);

  const onSearch = (value: string) => {
    setQuery(value);
    setShut(new Set());
  };
  const onFold = (key: string, open: boolean) => {
    const flip = (held: ReadonlySet<string>, on: boolean) => {
      const next = new Set(held);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    };
    if (key === landedKey && !open) setLandedShut(true);
    if (searching) setShut((held) => flip(held, !open));
    else setPressed((held) => flip(held, open));
  };
  const retireRule = async (rule: DocstoreRule) => {
    setBusyToken(rule.token);
    setGone(false);
    setRemoveFailed(null);
    try {
      const response = await api.rules.retire(rule.token);
      if (response.ok) {
        await reload();
      } else if (response.status === 404) {
        // No longer a rule row: someone retired it first. The list is read again.
        setGone(true);
        await reload();
      } else {
        setRemoveFailed({ title: rule.token, sentence: await refusalSentence(response) });
      }
    } catch {
      setRemoveFailed({ title: rule.token, sentence: null });
    } finally {
      setBusyToken(null);
    }
  };
  const onRemove = () => {
    if (ask?.kind === 'docstore') void retireRule(ask.rule);
    setAsk(null);
  };
  const onReadAgain = () => void reload();
  const onRemoveFailedSeen = () => setRemoveFailed(null);
  const onGoneSeen = () => setGone(false);

  return (
    <div className="flex flex-col gap-4 pt-5 pb-12">
      {(error !== null || removeFailed !== null || gone || linksError !== null) && (
        <div className="flex flex-col gap-2">
          {error !== null && (
            <Banner tone="warn" action={<Button variant="outline" size="sm" className="flex-none finger:h-11" onClick={onReadAgain}>{t('rules.readAgain')}</Button>}>
              {t('rules.readFailed', { sentence: error })}
              {rows !== null && ' ' + t('rules.lastGood')}
            </Banner>
          )}
          {removeFailed !== null && (
            <Banner tone="warn" onClose={onRemoveFailedSeen}>
              {removeFailed.sentence === null
                ? t('rules.remove.failedPlain', { title: removeFailed.title })
                : t('rules.remove.failed', { title: removeFailed.title, sentence: removeFailed.sentence })}
            </Banner>
          )}
          {gone && <Banner tone="info" onClose={onGoneSeen}>{t('rules.remove.gone')}</Banner>}
          {linksError !== null && <Banner tone="warn">{t('rules.links.readFailed', { sentence: linksError })}</Banner>}
        </div>
      )}

      {loading && rows === null && error === null && (
        <div className="flex justify-center py-16">
          <Spinner size={28} label={t('rules.docstore.reading')} />
        </div>
      )}

      {rows !== null && total === 0 && <EmptyState title={t('rules.docstore.none')} message={t('rules.docstore.noneMessage')} />}

      {total > 0 && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <Input
            type="search"
            value={query}
            onChange={(event) => onSearch(event.target.value)}
            placeholder={t('rules.docstore.searchPlaceholder')}
            aria-label={t('rules.docstore.search')}
            className="sm:max-w-sm finger:h-11"
          />
          <p className="flex-none text-xs text-muted-foreground tabular-nums" aria-live="polite">
            {searching
              ? t('rules.docstore.matching', { shown, total })
              : t('rules.count', { count: total }) + ' · ' + t('rules.docstore.packages', { count: groups.length })}
          </p>
        </div>
      )}

      {total > 0 && groups.length === 0 && (
        <EmptyState
          size="sm"
          title={t('rules.docstore.noMatch', { query: query.trim() })}
          message={t('rules.docstore.noMatchMessage')}
          actionLabel={t('rules.docstore.clear')}
          onAction={() => onSearch('')}
        />
      )}

      {groups.length > 0 && (
        <ul className="border-t border-border">
          {groups.map((group) => {
            const open = searching ? !shut.has(group.key) : pressed.has(group.key) || (group.key === landedKey && !landedShut);
            return (
              <li key={group.key} className="border-b border-border">
                <Collapsible open={open} onOpenChange={(next) => onFold(group.key, next)}>
                  <CollapsibleTrigger className="flex min-h-11 w-full items-center gap-2.5 rounded-md px-2 py-2 text-left text-sm text-foreground transition-colors hover:bg-muted/60">
                    <FoldChevron collapsed={!open} className="text-muted-foreground" />
                    <span className="min-w-0 flex-1 font-mono text-[13px] [overflow-wrap:anywhere]">{atSlashes(group.key)}</span>
                    <span className="flex-none text-xs text-muted-foreground tabular-nums">
                      {searching ? t('rules.docstore.matchingShort', { shown: group.rows.length, total: group.total }) : group.total}
                    </span>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    {open && (
                      <ul className="pb-2 pl-3 sm:pl-6">
                        {group.rows.map((row) => {
                          const anchor = docstoreAnchor(row.token);
                          return (
                            <DocstoreRuleRow
                              key={row.token}
                              row={row}
                              busy={busyToken === row.token}
                              onAsk={() => setAsk({ kind: 'docstore', rule: row })}
                              anchor={anchor}
                              landed={landOn === anchor}
                              hooks={hooksByRule.get(anchor)}
                              onGo={onGo}
                            />
                          );
                        })}
                      </ul>
                    )}
                  </CollapsibleContent>
                </Collapsible>
              </li>
            );
          })}
        </ul>
      )}

      <RemoveRuleDialog ask={ask} onRemove={onRemove} onKeep={() => setAsk(null)} />
    </div>
  );
}
