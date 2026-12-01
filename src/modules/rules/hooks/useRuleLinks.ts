import { useMemo } from 'react';

import { rulesAnswer, useRulesRead } from '@/modules/rules/hooks/useRulesRead';
import { ruleLinkTarget } from '@/modules/rules/ruleAnchors';
import { api } from '@/shared/api';
import type { HookLinks } from '@/shared/rules-types';

type RuleLinkIndex = {
  /** Each hook file's links, by the file as the Hooks face names it. */
  byHook: ReadonlyMap<string, HookLinks>;
  /** The hooks that enforce a rule, by the rule row's anchor. A broken link reaches no rule, so it marks none. */
  hooksByRule: ReadonlyMap<string, string[]>;
};

async function readLinks(): Promise<HookLinks[]> {
  return (await rulesAnswer<{ hooks: HookLinks[] }>(await api.rules.links())).hooks;
}

/** Which hook enforces which rule (hooks/HOOK_RULES.toml, resolved by the server), read once each time a face is opened. */
export function useRuleLinks(): RuleLinkIndex & { error: string | null } {
  const { value: links, error } = useRulesRead(readLinks);
  const index = useMemo(() => indexLinks(links ?? []), [links]);
  return { ...index, error };
}

function indexLinks(links: HookLinks[]): RuleLinkIndex {
  const byHook = new Map(links.map((hook) => [hook.hook, hook]));
  const hooksByRule = new Map<string, string[]>();
  for (const hook of links) {
    for (const link of hook.rules) {
      const target = ruleLinkTarget(link);
      if (target === null) continue;
      hooksByRule.set(target.landing.anchor, [...(hooksByRule.get(target.landing.anchor) ?? []), hook.hook]);
    }
  }
  return { byHook, hooksByRule };
}
