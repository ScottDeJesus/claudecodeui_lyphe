import React from 'react';
import { useTranslation } from 'react-i18next';

import { Collapsible, CollapsibleTrigger, CollapsibleContent } from '@/shared/ui';

type RawParamsFoldProps = {
  rawContent: string;
  /** Spacing above the fold, which differs by where it sits (a tool row or a plan card). */
  className?: string;
};

/**
 * The closed 'raw params' fold under a tool call: a caret that turns when it opens, and the call's raw input.
 * The caret reads the trigger's data-state through `group`: the shared Collapsible sets data-state on the
 * trigger button, never on its children, so a bare `data-[state=open]:` on the svg would never match.
 * Used by chat's CollapsibleDisplay and PlanDisplay.
 */
export const RawParamsFold: React.FC<RawParamsFoldProps> = ({ rawContent, className = '' }) => {
  const { t } = useTranslation('chat');

  return (
    <Collapsible className={className}>
      <CollapsibleTrigger className="group flex items-center gap-1.5 py-0.5 text-[11px] text-muted-foreground hover:text-foreground finger:min-h-11">
        <svg
          aria-hidden="true"
          className="h-2.5 w-2.5 shrink-0 transition-transform duration-150 group-data-[state=open]:rotate-90"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
        {t('tools.rawParams', { defaultValue: 'raw params' })}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <pre className="mt-1 overflow-hidden whitespace-pre-wrap break-words rounded border border-border/40 bg-muted p-2 font-mono text-[11px] text-muted-foreground">
          {rawContent}
        </pre>
      </CollapsibleContent>
    </Collapsible>
  );
};
