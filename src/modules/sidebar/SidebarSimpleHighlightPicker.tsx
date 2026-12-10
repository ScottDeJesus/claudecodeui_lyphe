import { Ban } from 'lucide-react';
import type { TFunction } from 'i18next';

import { Button, Dialog, DialogContent, DialogTitle } from '@/shared/ui';
import { cn } from '@/shared/utils';

/**
 * The colours a chat can be marked with from its row's menu, by the name `sessions.highlight` stores; the server's
 * `SESSION_HIGHLIGHTS` (`session-user-state.routes.ts`) holds the same six names. Map order is the picker's order.
 * A personal label, not a state: none of these is one of the app's status colours' names. Read by
 * SidebarSimpleListRow.tsx, which tints the row, and by the picker below. It lives beside its picker the way
 * SIMPLE_CHAT_ICONS lives beside its glyph.
 */
export const SIMPLE_CHAT_HIGHLIGHTS: Record<string, string> = {
  red: 'oklch(0.66 0.2 25)',
  orange: 'oklch(0.74 0.17 60)',
  yellow: 'oklch(0.84 0.16 95)',
  green: 'oklch(0.72 0.17 150)',
  blue: 'oklch(0.68 0.15 245)',
  purple: 'oklch(0.66 0.19 300)',
};

/** The colour a stored highlight name draws in, or null for no mark: an absent value, null, and a name the map does not know. */
export const simpleChatHighlightColor = (highlight: string | null | undefined): string | null =>
  highlight && Object.prototype.hasOwnProperty.call(SIMPLE_CHAT_HIGHLIGHTS, highlight) ? SIMPLE_CHAT_HIGHLIGHTS[highlight] : null;

// File-local: read only by SidebarSimpleList, which owns the highlightTarget state and the pick
// handler this dialog is bound to.
type SidebarSimpleHighlightPickerProps = {
  open: boolean;
  currentHighlight: string | null;
  onPick: (highlight: string | null) => void;
  onCancel: () => void;
  t: TFunction;
};

/** The swatches SidebarSimpleList opens from a row's "Highlight" menu item: None first, then every SIMPLE_CHAT_HIGHLIGHTS entry. */
export default function SidebarSimpleHighlightPicker({ open, currentHighlight, onPick, onCancel, t }: SidebarSimpleHighlightPickerProps) {
  // A stored name the map does not know draws no mark, so None is what reads as pressed.
  const current = simpleChatHighlightColor(currentHighlight) === null ? null : currentHighlight;
  const title = t('simpleList.highlightTitle', { defaultValue: 'Highlight this chat' });
  const options: { key: string; highlight: string | null; label: string }[] = [
    { key: 'none', highlight: null, label: t('simpleList.highlightNone', { defaultValue: 'No highlight' }) },
    ...Object.keys(SIMPLE_CHAT_HIGHLIGHTS).map((name) => ({
      key: name,
      highlight: name,
      label: t('simpleList.highlightOption', { name, defaultValue: '{{name}} highlight' }),
    })),
  ];

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <DialogContent
        data-testid="simple-chat-highlight-dialog"
        className="w-[calc(100vw-2rem)] max-w-sm rounded-2xl border border-border bg-popover p-5 shadow-2xl"
      >
        <DialogTitle>{title}</DialogTitle>
        <p className="text-sm font-medium text-foreground">{title}</p>
        <div className="mt-3 grid grid-cols-7 justify-items-center gap-2">
          {options.map((option) => {
            const isCurrent = option.highlight === current;
            return (
              <Button
                key={option.key}
                data-testid="simple-chat-highlight-option"
                data-highlight={option.key}
                variant="ghost"
                size="icon"
                aria-label={option.label}
                title={option.label}
                aria-pressed={isCurrent}
                className={cn(isCurrent ? 'text-foreground ring-2 ring-primary' : 'text-muted-foreground hover:text-foreground')}
                onClick={() => onPick(option.highlight)}
              >
                {option.highlight === null ? (
                  <Ban className="h-5 w-5" />
                ) : (
                  <span className="h-5 w-5 rounded-full" style={{ backgroundColor: SIMPLE_CHAT_HIGHLIGHTS[option.highlight] }} />
                )}
              </Button>
            );
          })}
        </div>
        <div className="mt-4 flex justify-end">
          <Button data-testid="simple-chat-highlight-cancel" variant="ghost" size="sm" onClick={onCancel}>
            {t('actions.cancel')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
