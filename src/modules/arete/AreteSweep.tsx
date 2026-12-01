import { GroundRow } from '@/modules/arete/AreteRows';
import { useAreteWords } from '@/modules/arete/areteLine';
import { removedByRun } from '@/modules/arete/areteModel';
import type { AreteGround, AretePicture, AreteRemoval } from '@/shared/arete-types';
import { Banner, Button, Rule } from '@/shared/ui';
import { formatRelativeTime } from '@/shared/utils';

/**
 * WHERE SHE LEFT OFF: one coverage row a project she sweeps, in her order, each with how far through its pass she is and how
 * many of its files a finder flagged for her to check.
 *
 * Rendered by AreteStation beside the tickets, on a line whose run is the file sweep. Where the picture holds no row it draws
 * nothing.
 */
export function SweepGround({ headingId, ground }: { headingId: string; ground: AreteGround[] }) {
  const { t } = useAreteWords();
  if (ground.length === 0) return null;
  return (
    <section aria-labelledby={headingId} data-arete-ground-list="">
      <Rule id={headingId} level={2}>{t('arete.ground.title')}</Rule>
      <ul>{ground.map((row) => <GroundRow key={row.project} ground={row} />)}</ul>
    </section>
  );
}

type RemovedRowProps = {
  row: AreteRemoval;
  /** Bring back is out on this file. */
  busy: boolean;
  /** The dispatcher's sentence for a Bring back it refused, or null. */
  refusal: string | null;
  onRestore: () => void;
};

/**
 * ONE FILE A RUN REMOVED: its whole path, the project it was in and why it went, and Bring back at the row's end. A file
 * already brought back says when, and offers no press. A refused Bring back is said under its own row.
 */
function RemovedRow({ row, busy, refusal, onRestore }: RemovedRowProps) {
  const { t } = useAreteWords();
  return (
    <li className="border-b border-border py-2.5 last:border-b-0" data-arete-removed={row.restored_at === null ? 'out' : 'back'}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1 basis-56">
          {/* The whole path, wrapped where it must: the file's name is the end of it and is never cut. */}
          <p className="font-mono text-xs break-all text-foreground">{row.unit}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{t('arete.removed.meta', { project: row.project, reason: row.reason })}</p>
        </div>
        {row.restored_at === null ? (
          <Button variant="outline" size="sm" className="flex-none finger:h-11" busy={busy} aria-label={t('arete.removed.bringBackLabel', { unit: row.unit })} onClick={onRestore} data-arete-act="restore">
            {t('arete.removed.bringBack')}
          </Button>
        ) : (
          <span className="flex-none text-xs text-muted-foreground">{t('arete.removed.back', { ago: formatRelativeTime(row.restored_at) })}</span>
        )}
      </div>
      {refusal !== null && (
        <div className="pt-2">
          <Banner tone="warn">{refusal}</Banner>
        </div>
      )}
    </li>
  );
}

type SweepRemovedProps = {
  headingId: string;
  /** Newest first, as the picture carries them. */
  removed: AreteRemoval[];
  /** The runs the picture names, so a group is said by when its run went out. */
  run: AretePicture['run'];
  /** The removal whose Bring back is out, by its id, or null. */
  restoring: number | null;
  /** The dispatcher's sentence for a Bring back it refused, with that removal's id, or null. */
  refusal: { id: number; sentence: string } | null;
  onRestore: (removal: number) => void;
};

/**
 * REMOVED WITHOUT A CARD: the empty and leftover files a run removed as it started, grouped by run, newest run first. The
 * heading counts the files that can still be brought back; each group says when its run went out and how many files it took. Git holds every one,
 * so the way back stands on the row: Bring back. Nothing removed yet is one line saying so.
 *
 * Rendered by AreteStation beside the tickets and last there, so a full list (the picture's newest 50) pushes nothing else down,
 * where the picture carries removals.
 */
export function SweepRemoved({ headingId, removed, run, restoring, refusal, onRestore }: SweepRemovedProps) {
  const { t } = useAreteWords();
  // What he can still act on from this list: the picture carries its newest 50 and no total, so the list's length says nothing.
  const out = removed.filter((row) => row.restored_at === null).length;
  return (
    <section aria-labelledby={headingId} data-arete-removed-list="">
      <Rule id={headingId} level={2} end={out === 0 ? undefined : t('arete.removed.out', { count: out })}>{t('arete.removed.title')}</Rule>
      {removed.length === 0 ? (
        <p className="py-2.5 text-xs text-muted-foreground">{t('arete.removed.empty')}</p>
      ) : (
        <>
          <p className="pt-1 text-xs text-muted-foreground">{t('arete.removed.about')}</p>
          {removedByRun(removed, run).map((group) => (
            <div key={group.run} className="pt-4" data-arete-removed-run="">
              <Rule id={headingId + group.run} end={t('arete.removed.files', { count: group.rows.length })}>{t('arete.removed.run', { ago: formatRelativeTime(group.wentOut) })}</Rule>
              <ul aria-labelledby={headingId + group.run}>
                {group.rows.map((row) => (
                  <RemovedRow
                    key={row.id}
                    row={row}
                    busy={restoring === row.id}
                    refusal={refusal !== null && refusal.id === row.id ? refusal.sentence : null}
                    onRestore={() => onRestore(row.id)}
                  />
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
