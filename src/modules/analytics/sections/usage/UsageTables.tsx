import { useId } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import type { UsageAnalytics, UsageGuard, UsageSkill, UsageStale } from '@/shared/analytics-types';
import type { DataTableColumn } from '@/shared/types';
import { DataTable, Rule } from '@/shared/ui';

/** One titled table of the section, or its quiet line when it has no row. */
function UsageTable({ title, quiet, note, children }: { title: string; quiet: string | null; note?: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby={headingId}>
      <Rule id={headingId}>{title}</Rule>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
      {quiet === null ? <div className="[container-type:inline-size] min-w-0 tabular-nums">{children}</div> : <p className="text-sm text-muted-foreground">{quiet}</p>}
    </section>
  );
}

/** The skills loaded in the window, the most loads first: through the Skill tool, typed, and when last. Rendered by UsageSection, first. */
export function UsageSkills({ skills, days }: { skills: UsageSkill[]; days: number }) {
  const { t } = useTranslation('common');
  const columns: DataTableColumn<UsageSkill>[] = [
    { key: 'name', label: t('analytics.usage.skills.columns.name'), render: (row) => <span className="font-mono text-xs">/{row.name}</span> },
    { key: 'kind', label: t('analytics.usage.columns.kind'), render: (row) => t(`analytics.usage.kinds.${row.kind}`) },
    { key: 'loads', label: t('analytics.usage.skills.columns.loads'), align: 'end', render: (row) => row.loads.toLocaleString() },
    { key: 'tool', label: t('analytics.usage.skills.columns.tool'), align: 'end', render: (row) => row.tool_loads.toLocaleString() },
    { key: 'typed', label: t('analytics.usage.skills.columns.typed'), align: 'end', render: (row) => row.typed_loads.toLocaleString() },
    { key: 'last', label: t('analytics.usage.skills.columns.last'), render: (row) => row.last_loaded },
  ];
  return (
    <UsageTable title={t('analytics.usage.skills.title')} quiet={skills.length === 0 ? t('analytics.usage.skills.quiet', { days }) : null}>
      <DataTable rows={skills} columns={columns} rowKey={(row) => row.name} label={t('analytics.usage.skills.tableLabel', { days })} />
    </UsageTable>
  );
}

/** The guards that fired in the window, the most firings first, split by the word each logged. Rendered by UsageSection, second. */
export function UsageGuards({ guards, days }: { guards: UsageGuard[]; days: number }) {
  const { t } = useTranslation('common');
  const columns: DataTableColumn<UsageGuard>[] = [
    { key: 'guard', label: t('analytics.usage.guards.columns.guard'), render: (row) => <span className="font-mono text-xs">{row.guard}</span> },
    { key: 'kind', label: t('analytics.usage.columns.kind'), render: (row) => t(`analytics.usage.kinds.${row.source}`) },
    { key: 'firings', label: t('analytics.usage.guards.columns.firings'), align: 'end', render: (row) => row.firings.toLocaleString() },
    {
      key: 'words',
      label: t('analytics.usage.guards.columns.words'),
      render: (row) => <span className="text-xs whitespace-normal">{row.words.map(({ word, count }) => `${word} ${count.toLocaleString()}`).join(' · ')}</span>,
    },
    { key: 'last', label: t('analytics.usage.guards.columns.last'), render: (row) => row.last_fired },
  ];
  return (
    <UsageTable title={t('analytics.usage.guards.title')} quiet={guards.length === 0 ? t('analytics.usage.guards.quiet', { days }) : null}>
      <DataTable rows={guards} columns={columns} rowKey={(row) => `${row.source}:${row.guard}`} label={t('analytics.usage.guards.tableLabel', { days })} />
    </UsageTable>
  );
}

/**
 * THE STALE LIST, ITS OWN TABLE: installed skills and registered guards with no use in the window, and when each was last
 * used. Skills join it only once both kinds of load were recorded over the whole window. Shown only; nothing acts on it.
 */
export function UsageStaleList({ stale, days }: { stale: UsageAnalytics['stale']; days: number }) {
  const { t } = useTranslation('common');
  /** What the list holds: each half is listed only when its logs cover the whole window. */
  const staleNoteKey = (skillsWait: boolean, guardsWait: boolean): string => {
    if (skillsWait && guardsWait) return t('analytics.usage.stale.bothWait');
    if (skillsWait) return t('analytics.usage.stale.skillsWait');
    if (guardsWait) return t('analytics.usage.stale.guardsWait');
    return t('analytics.usage.stale.about');
  };
  const rows: UsageStale[] = [...(stale.skills ?? []), ...(stale.guards ?? [])];
  const note = staleNoteKey(stale.skills === null, stale.guards === null);
  const columns: DataTableColumn<UsageStale>[] = [
    { key: 'name', label: t('analytics.usage.stale.columns.name'), render: (row) => <span className="font-mono text-xs">{row.name}</span> },
    { key: 'kind', label: t('analytics.usage.columns.kind'), render: (row) => t(`analytics.usage.kinds.${row.kind}`) },
    { key: 'last', label: t('analytics.usage.stale.columns.last'), render: (row) => row.last_used ?? t('analytics.usage.stale.never') },
  ];
  return (
    <UsageTable title={t('analytics.usage.stale.title', { days })} note={note} quiet={rows.length === 0 ? t('analytics.usage.stale.quiet') : null}>
      <DataTable rows={rows} columns={columns} rowKey={(row) => `${row.kind}:${row.name}`} label={t('analytics.usage.stale.tableLabel', { days })} />
    </UsageTable>
  );
}
