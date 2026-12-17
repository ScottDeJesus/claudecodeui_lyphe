import type { DragEvent } from 'react';

import { EmptyState, Meter, Spinner } from '@/shared/ui';
import { cn, formatBytes, formatRelativeTime } from '@/shared/utils';
import type { DirectoryEntry, FileTreeUploadProgressState } from '@/shared/types';

/** What the file manager's listing pane needs; rendered by the file-manager module's FileManager. */
type DirectoryListingProps = {
  entries: DirectoryEntry[];
  /** False at the project root, where there is no level to go up to and no row offering one. */
  hasParent: boolean;
  /** The selected file's name, when it lives in THIS directory. */
  selectedName: string | null;
  loading: boolean;
  error: string | null;
  /** The in-flight upload, so the row it is landing in can show its own progress. */
  upload: FileTreeUploadProgressState | null;
  onOpenDirectory: (name: string) => void;
  onOpenFile: (name: string) => void;
  onUp: () => void;
  onDropFiles: (transfer: DataTransfer) => void;
};

/**
 * A row is a grid of the mark, the name and the two figures, laid out by the PANE's width (the
 * section is the container), never the window's: the pane is a third of a desk and the whole of a
 * phone. Under 28rem of pane the figures stand on a line under the name, which then has the row's
 * width to itself; from 28rem up they are the two columns the header names, 74px and 96px. At
 * either the name is never cut: it wraps, and its row grows with it. A row is 44px tall at least,
 * Verve's touch minimum.
 */
const ROW = 'grid min-h-11 w-full grid-cols-[1rem_minmax(0,1fr)] content-center items-baseline gap-x-3 gap-y-0.5 border-b border-border px-3.5 py-2 text-left leading-snug transition-transform duration-quick ease-enter hover:bg-muted @md:grid-cols-[1rem_minmax(0,1fr)_74px_96px] @md:py-2.5';
const NAME_CELL = 'min-w-0 text-[13.5px] [overflow-wrap:anywhere]';
/** The two figures' holder: a line of its own under the name, and no box at all once they are columns. */
const FIGURES = 'col-start-2 flex min-w-0 flex-wrap gap-x-1.5 text-[12.5px] @md:contents';
const SIZE_CELL = 'tabular-nums @md:text-right';
const CHANGED_CELL = '@md:text-right';
/** A cell drawn only while the columns are: the header's two names, and a dash that holds a column open. */
const COLUMN_ONLY = 'hidden @md:block';

/**
 * The middle pane: what is in this directory, as the three things a person scans — Name, Size,
 * Changed — over a footer that takes a drop. They are three columns where the pane is wide enough
 * for them and a name over its two figures where it is not; `ROW` says where the line is drawn.
 *
 * Used by the file-manager module's FileManager, which owns the directory it is showing.
 *
 * A cell reads `—` wherever the server sent `null`: an entry whose `lstat` failed still has a
 * row, and a size of `0 B` or a timestamp of "just now" would be an answer the app does not have.
 * A directory's size is `—` for the same reason: the listing route publishes no child count, and
 * the folder's own inode size is not one.
 */
export function DirectoryListing({
  entries,
  hasParent,
  selectedName,
  loading,
  error,
  upload,
  onOpenDirectory,
  onOpenFile,
  onUp,
  onDropFiles,
}: DirectoryListingProps) {
  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    onDropFiles(event.dataTransfer);
  };

  return (
    <section aria-label="Folder contents" className="@container flex min-h-[250px] min-w-0 flex-1 basis-[260px] flex-col overflow-hidden border-b border-r border-border">
      <div className="flex flex-none items-center gap-3 border-b border-border px-3.5 py-2 text-xs uppercase tracking-[0.14em] text-ink-faint">
        <span className="min-w-0 flex-1">Name</span>
        <span className={cn(COLUMN_ONLY, 'w-[74px] flex-none text-right')}>Size</span>
        <span className={cn(COLUMN_ONLY, 'w-[96px] flex-none text-right')}>Changed</span>
      </div>

      {/* Sideways there is nothing to scroll to: a name wraps, and a hovered row's 3px nudge is cut
          at the pane's edge rather than offered as 3px of scroll and a scrollbar under the rows. */}
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        {/* Said above the rows, and beside them rather than instead of them: a refused read did not
            move the reader, so what they were looking at is still what they are in. */}
        {error && (
          <p className="px-3.5 py-4 text-[13px] text-warn-ink">▲ {error}</p>
        )}

        {/* Only while there is nothing to show. A re-read of the folder already on screen keeps its
            rows up rather than blinking them away for a spinner. */}
        {loading && entries.length === 0 && !error && (
          <div className="flex items-center gap-2 px-3.5 py-4 text-[13px] text-ink-faint">
            <Spinner />
            <span>Reading this folder…</span>
          </div>
        )}

        {/* The way out needs no listing — `up()` reads the directory in view — so it survives a
            refusal, which is exactly when a pane with no rows would otherwise trap the reader. */}
        {hasParent && (
          <button type="button" className={ROW} onClick={onUp}>
            <span aria-hidden="true" className="text-[11px] text-ink-faint">◀</span>
            <span className={cn(NAME_CELL, 'text-muted-foreground')}>Up one level</span>
            <span className={cn(COLUMN_ONLY, 'text-right text-[12.5px] text-ink-faint')}>—</span>
            <span className={cn(COLUMN_ONLY, 'text-right text-[12.5px] text-ink-faint')}>—</span>
          </button>
        )}

        {entries.map((entry) => {
          const isSelected = entry.kind === 'file' && entry.name === selectedName;

          return (
            <button
              key={`${entry.kind}:${entry.name}`}
              type="button"
              {...(isSelected ? { 'aria-current': true } : {})}
              className={cn(
                ROW,
                'hover:translate-x-[3px]',
                // The wash alone would be the only thing saying "chosen", so the bar says it too.
                isSelected && 'border-l-2 border-l-primary bg-primary/10',
              )}
              onClick={() => (entry.kind === 'dir' ? onOpenDirectory(entry.name) : onOpenFile(entry.name))}
            >
              <span aria-hidden="true" className="text-[11px] text-ink-faint">
                {entry.kind === 'dir' ? '≔' : '·'}
              </span>
              {/* The name is whole on the row itself. The title stays as the walk's handle on a row
                  (`walk/app.mjs` presses a listing row by it), not as the place to read the name. */}
              <span title={entry.name} className={cn(NAME_CELL, entry.kind === 'dir' && 'font-medium')}>{entry.name}</span>
              <span className={cn(FIGURES, 'text-muted-foreground')}>
                {/* A folder has no size to say: under its name the line is the date alone, and only
                    the Size column, where a gap would read as a fault, keeps the dash. */}
                <span className={cn(SIZE_CELL, entry.kind === 'dir' && COLUMN_ONLY)}>
                  {entry.kind === 'dir' ? '—' : formatBytes(entry.bytes)}
                </span>
                {entry.kind !== 'dir' && <span aria-hidden="true" className="@md:hidden">·</span>}
                <span className={CHANGED_CELL}>{formatRelativeTime(entry.mtime)}</span>
              </span>
            </button>
          );
        })}

        {upload && upload.status === 'uploading' && (
          <div className="border-b border-border bg-primary/10 px-3.5 py-2.5">
            <Meter
              percent={upload.progress}
              label={upload.fileName ?? `${upload.fileCount} files`}
              value={`${upload.progress}%`}
              sub="Uploading"
            />
          </div>
        )}

        {!loading && !error && entries.length === 0 && (
          <div className="p-4">
            <EmptyState title="Nothing in this folder" message="Drop a file below, or ask an agent here to write one." />
          </div>
        )}
      </div>

      {/* No folder, no offer to put something in it: a refusal with no rows means nothing of this
          directory came back, and "upload them into this folder" under "Directory not found" is one
          sentence contradicting itself — over a server that would CREATE the missing target. */}
      {!(error && entries.length === 0) && (
        <div
          className="flex flex-none items-center gap-2.5 border-t border-dashed border-input px-3.5 py-2.5 text-[12.5px] text-ink-faint"
          onDragOver={(event) => event.preventDefault()}
          onDrop={handleDrop}
        >
          <span aria-hidden="true" className="text-[11px]">↑</span>
          <span className="min-w-0 flex-1">Drop files here to upload them into this folder</span>
        </div>
      )}
    </section>
  );
}
