import { useTranslation } from 'react-i18next';

import type { Tone } from '@/shared/types';
import { Badge } from '@/shared/ui';

/**
 * Where a cure stands, for each word the house reads off a cure walk (`due.cure_state`: `walking`, `stopped`, `gone`,
 * or the walk record's own status), each with its tone. A word not listed here is said as a cure that ended without
 * curing the case, which is all that is known of it: the raw word is never printed.
 */
const CURE_WORDS: Record<string, { key: string; tone: Tone }> = {
  walking: { key: 'kanban.dashboard.cases.cure.walking', tone: 'info' },
  done: { key: 'kanban.dashboard.cases.cure.done', tone: 'positive' },
  ruling: { key: 'kanban.dashboard.cases.cure.ruling', tone: 'warn' },
  'nothing-changed': { key: 'kanban.dashboard.cases.cure.nothingChanged', tone: 'warn' },
  blocked: { key: 'kanban.dashboard.cases.cure.blocked', tone: 'warn' },
  stopped: { key: 'kanban.dashboard.cases.cure.stopped', tone: 'warn' },
  dead: { key: 'kanban.dashboard.cases.cure.stopped', tone: 'warn' },
  gone: { key: 'kanban.dashboard.cases.cure.gone', tone: 'neutral' },
};

type CaseCureBadgeProps = {
  /** The word the house read off the regression's cure walk, or null when no cure was sent. */
  walkWord: string | null;
};

/**
 * Where a regression's cure stands, as a badge: the sentence for the word the house read, or for an ending it has no
 * word for. Drawn by the Bugs dashboard's `DashboardCases` and by this module's regressed rows.
 */
export function CaseCureBadge({ walkWord }: CaseCureBadgeProps) {
  const { t } = useTranslation();
  if (walkWord === null) return <Badge tone="neutral" className="vv-badge--compact">{t('kanban.dashboard.cases.cure.none')}</Badge>;
  const known = CURE_WORDS[walkWord];
  return <Badge tone={known?.tone ?? 'warn'} className="vv-badge--compact">{t(known?.key ?? 'kanban.dashboard.cases.cure.ended')}</Badge>;
}
