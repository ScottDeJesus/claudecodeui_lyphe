import React from 'react';

import { CollapsibleSection } from '@/modules/chat/tools/CollapsibleSection';
import { RawParamsFold } from '@/modules/chat/tools/RawParamsFold';

type CollapsibleDisplayProps = {
  toolName: string;
  toolId?: string;
  title: string;
  defaultOpen?: boolean;
  action?: React.ReactNode;
  badge?: React.ReactNode;
  onTitleClick?: () => void;
  children: React.ReactNode;
  showRawParameters?: boolean;
  rawContent?: string;
  className?: string;
  toolCategory?: string;
  /** Sits inside the shared tool-row frame (the call's card), so it drops its own stripe. */
  framed?: boolean;
  /** The tool's mark, drawn between the caret and the label. */
  icon?: React.ReactNode;
  /** Facts that read with the tool's name — an edit's `+12 -3` — drawn right after it. */
  meta?: React.ReactNode;
};

const borderColorMap: Record<string, string> = {
  edit: 'border-l-[var(--warn-dot)]',
  search: 'border-l-muted-foreground/40',
  bash: 'border-l-[var(--pos-dot)]',
  todo: 'border-l-[var(--info-dot)]',
  task: 'border-l-[var(--info-dot)]',
  agent: 'border-l-[var(--info-dot)]',
  plan: 'border-l-[var(--info-dot)]',
  question: 'border-l-[var(--info-dot)]',
  default: 'border-l-border',
};

/**
 * Rendered by chat's ToolRenderer for tools configured to show their input and
 * result inside an expandable, category-coloured section.
 */
export const CollapsibleDisplay: React.FC<CollapsibleDisplayProps> = ({
  toolName,
  title,
  defaultOpen = false,
  action,
  badge,
  onTitleClick,
  children,
  showRawParameters = false,
  rawContent,
  className = '',
  toolCategory,
  framed = false,
  icon,
  meta,
}) => {
  const borderColor = borderColorMap[toolCategory || 'default'] || borderColorMap.default;

  return (
    <div className={framed ? className : `border-l-2 ${borderColor} my-1 py-0.5 pl-3 ${className}`}>
      <CollapsibleSection
        title={title}
        toolName={toolName}
        open={defaultOpen}
        action={action}
        badge={badge}
        onTitleClick={onTitleClick}
        framed={framed}
        icon={icon}
        meta={meta}
      >
        {children}

        {showRawParameters && rawContent && (
          <RawParamsFold className="mt-2" rawContent={rawContent} />
        )}
      </CollapsibleSection>
    </div>
  );
};
