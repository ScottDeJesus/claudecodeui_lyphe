import type { HookRuleLink, RuleSourceId } from '@/shared/rules-types';

/**
 * How a press in the Rules place reaches a row on another face: a rule's hook mark lands on its hook, and a hook's link lands on
 * the rule. Shared by RulesPlace and its three faces, as ruleText.ts is, so the ids a link aims at and the ids a row wears are spelt
 * in one place.
 */

/** The four faces of the place, in the strip's order; the first is where the place opens. The last holds what is proposed, not in force. */
export const RULES_FACES = ['written', 'docstore', 'hooks', 'corrections'] as const;

export type RulesFaceId = (typeof RULES_FACES)[number];

/** Where a link press lands: the face it opens and the id of the row it brings into view there. */
export type RuleLanding = { face: RulesFaceId; anchor: string };

/** What each face is handed: the row a link press landed on there (null: none), and the press that goes to another face. */
export type RulesFaceProps = { landOn: string | null; onGo: (landing: RuleLanding) => void };

/** The row id of a hook on the Hooks face: its first registration, when it runs on several events. */
export function hookAnchor(hook: string): string {
  return 'rules-hook-' + hook;
}

/**
 * The row id of a written rule, by shelf and title as HOOK_RULES.toml names it, never by its id: the id moves with every edit of
 * the rule's text, and a mark keyed by it would drop while the face re-reads under the new one.
 */
export function writtenAnchor(source: RuleSourceId, title: string): string {
  return 'rules-written-' + source + '-' + encodeURIComponent(title);
}

export function docstoreAnchor(token: string): string {
  return 'rules-docstore-' + token;
}

/** Where a hook's link to a rule lands, and the rule's title to press; null for a broken link, which reaches nothing. */
export function ruleLinkTarget(link: HookRuleLink): { landing: RuleLanding; title: string } | null {
  switch (link.kind) {
    case 'written':
      return link.ruleId === null ? null : { landing: { face: 'written', anchor: writtenAnchor(link.source, link.title) }, title: link.title };
    case 'docstore':
      return link.title === null ? null : { landing: { face: 'docstore', anchor: docstoreAnchor(link.token) }, title: link.title };
    default: {
      const unhandled: never = link;
      return unhandled;
    }
  }
}

/** The ref of the row a press landed on: as it mounts, it is brought into view and given focus, once. */
export function landHere(node: HTMLElement | null): void {
  if (node === null) return;
  node.scrollIntoView({ block: 'center' });
  node.focus({ preventScroll: true });
}
