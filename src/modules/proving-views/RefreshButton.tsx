import { RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button, IconWord } from '@/shared/ui';
import { cn } from '@/shared/utils';

type RefreshButtonProps = {
  onRefresh: () => void;
  /** A read is out: the press is refused and says so, its glyph turns, and the button keeps its focus. Absent, the button always takes a press. */
  busy?: boolean;
};

/**
 * Refresh: reads again what the shown view draws. A Proving view reads when it is first shown and on this press, never on a
 * timer and never while hidden, so this is how a person sees what changed while they looked.
 *
 * Used by the proving-views module's three screens (Bulletin compare, Codex review, Shadow scoreboard), at the top right of each
 * head. Codex review passes `busy` while its queue is being read.
 */
export function RefreshButton({ onRefresh, busy = false }: RefreshButtonProps) {
  const { t } = useTranslation();
  return (
    <Button variant="outline" size="sm" className={cn('h-8 flex-none max-md:h-11 finger:size-11 finger:px-0', busy && 'motion-safe:[&_svg]:animate-spin')} aria-label={t('cerberus.provingViews.refresh')} title={t('cerberus.provingViews.refresh')} busy={busy} onClick={onRefresh}>
      <IconWord icon={RefreshCw} word={t('cerberus.provingViews.refresh')} />
    </Button>
  );
}
