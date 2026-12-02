import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { CorrectionsFace } from '@/modules/rules/CorrectionsFace';
import { DocstoreRulesFace } from '@/modules/rules/DocstoreRulesFace';
import { HooksFace } from '@/modules/rules/HooksFace';
import { RULES_FACES } from '@/modules/rules/ruleAnchors';
import type { RuleLanding, RulesFaceId } from '@/modules/rules/ruleAnchors';
import { WrittenRulesFace } from '@/modules/rules/WrittenRulesFace';
import { SCREEN_FRAME } from '@/shared/constants';
import type { ProjectChoice } from '@/shared/types';
import { ScrollArea, Tabs } from '@/shared/ui';
import { cn } from '@/shared/utils';

/** Where this device keeps the tab last stood on. */
const TAB_KEY = 'rules.tab';

/** The strip and every face share one reading column at the frame's start: a rule's title and its Remove stay one glance apart. */
const READING_COLUMN = 'max-w-4xl';

function storedFace(): RulesFaceId {
  try {
    const kept = window.localStorage.getItem(TAB_KEY);
    return RULES_FACES.find((face) => face === kept) ?? 'written';
  } catch {
    return 'written';
  }
}

/**
 * The Rules place: everything a session is held to, by kind. Written (the three files every session reads), DocStore (the
 * store's rule rows) and Hooks (what runs on each event), on the kit's underline Tabs; then Proposed, the corrections he gave
 * more than once, lifted as rules and not in force until he files one (CorrectionsFace). The workspace hands the place its
 * projects (projectChoices), so a correction's rows name their project the way the sidebar does.
 *
 * IT OPENS ON WRITTEN, the rules a person wrote and can take out, and then on the tab last stood on (kept on this device as
 * rules.tab). ONLY THE ACTIVE FACE IS MOUNTED: each face reads when it is opened, and a face left is a face forgotten.
 *
 * A LINK CROSSES FACES: a rule's hook mark opens Hooks on that hook, and a hook's rule opens Written or DocStore on that rule. The
 * place keeps where the press landed so the face it opens brings that row into view and marks it; a tab pressed by hand clears it.
 *
 * The strip stands still in the place's head; the face scrolls under it in the page's frame (SCREEN_FRAME).
 */
export function RulesPlace({ projectChoices }: { projectChoices: readonly ProjectChoice[] }) {
  const { t } = useTranslation();
  const [face, setFace] = useState<RulesFaceId>(storedFace);
  // Where the last link press asked to land: the face it opened and the row it marks there. A tab pressed by hand clears it.
  const [landing, setLanding] = useState<RuleLanding | null>(null);

  const tabs = [
    { id: 'written', label: t('rules.tabs.written'), hint: t('rules.tabs.writtenHint') },
    { id: 'docstore', label: t('rules.tabs.docstore'), hint: t('rules.tabs.docstoreHint') },
    { id: 'hooks', label: t('rules.tabs.hooks'), hint: t('rules.tabs.hooksHint') },
    { id: 'corrections', label: t('rules.tabs.proposed'), hint: t('rules.tabs.proposedHint') },
  ];

  const keepFace = (next: RulesFaceId) => {
    setFace(next);
    try {
      window.localStorage.setItem(TAB_KEY, next);
    } catch {
      // A device that keeps nothing still changes tab.
    }
  };
  const onFace = (id: string) => {
    const next = RULES_FACES.find((known) => known === id);
    if (next === undefined) return;
    setLanding(null);
    keepFace(next);
  };
  const onGo = (next: RuleLanding) => {
    setLanding(next);
    keepFace(next.face);
  };
  const landOn = landing?.face === face ? landing.anchor : null;

  return (
    <section aria-label={t('rules.title')} className="flex h-full min-h-0 flex-col">
      <header className="flex-none border-b border-border">
        <div className={SCREEN_FRAME}>
          <div className={cn(READING_COLUMN, 'flex pt-1')}>
            <Tabs tabs={tabs} active={face} onChange={onFace} ariaLabel={t('rules.tabsLabel')} variant="underline" equal />
          </div>
        </div>
      </header>

      <ScrollArea className="min-h-0 flex-1">
        <div className={SCREEN_FRAME}>
          <div className={READING_COLUMN} role="tabpanel" aria-label={tabs.find((tab) => tab.id === face)?.label}>
            {face === 'written' && <WrittenRulesFace landOn={landOn} onGo={onGo} />}
            {face === 'docstore' && <DocstoreRulesFace landOn={landOn} onGo={onGo} />}
            {face === 'hooks' && <HooksFace landOn={landOn} onGo={onGo} />}
            {face === 'corrections' && <CorrectionsFace onGo={onGo} projectChoices={projectChoices} />}
          </div>
        </div>
      </ScrollArea>
    </section>
  );
}
