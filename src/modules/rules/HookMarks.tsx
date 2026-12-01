import { Webhook } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { hookAnchor } from '@/modules/rules/ruleAnchors';
import type { RuleLanding } from '@/modules/rules/ruleAnchors';
import { Button, IconWord } from '@/shared/ui';

type HookMarksProps = { hooks: readonly string[] | undefined; onGo: (landing: RuleLanding) => void };

/**
 * The hook marks a rule wears, used by the Written and DocStore faces of this module: one small press per hook that enforces the
 * rule, its mark and the hook's file at a desk and its mark alone under a finger (IconWord), each landing on that hook in the Hooks
 * face. A rule no hook enforces wears nothing, so the rules that are only words show at a glance.
 */
export function HookMarks({ hooks, onGo }: HookMarksProps) {
  const { t } = useTranslation();
  if (hooks === undefined || hooks.length === 0) return null;
  return (
    <span className="flex flex-none items-center">
      {hooks.map((hook) => {
        const name = t('rules.links.toHook', { hook });
        return (
          <Button
            key={hook}
            variant="ghost"
            size="sm"
            className="flex-none text-muted-foreground finger:size-11 finger:px-0"
            aria-label={name}
            title={name}
            onClick={() => onGo({ face: 'hooks', anchor: hookAnchor(hook) })}
          >
            <IconWord icon={Webhook} word={hook} />
          </Button>
        );
      })}
    </span>
  );
}
