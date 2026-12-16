import { Code, Download, Eye } from 'lucide-react';

import { Button, Tabs } from '@/shared/ui';
import type { PreviewToggle, PreviewView } from '@/shared/types';
import { useBelowMd } from '@/modules/file-manager/hooks/useBelowMd';

/** What the preview header needs; rendered by the file-manager module's PreviewPane. */
type PreviewHeaderProps = {
  /** The selected file, project-relative. Null when nothing is selected. */
  selectedPath: string | null;
  /** That file's own name, the last part of its path. Empty when nothing is selected. */
  fileName: string;
  /** Whether this file can be opened in the editor — a text file, not already being edited. */
  canEdit: boolean;
  onEdit: () => void;
  /** The two views of a rendered text file (Markdown, CSV/TSV), or null when the file has one. */
  toggle: PreviewToggle | null;
  /** Which of those two views is showing. */
  view: PreviewView;
  onViewChange: (view: PreviewView) => void;
  onDownload: () => void;
};

/**
 * The preview pane's header: on one row the pane's name, which view of the file is showing and
 * what can be done with it; under that row, the file's own name.
 *
 * The name has a line to itself at every width, for every kind of file. This is the one place a
 * sheet, a PDF or a Word file is named, and beside the tabs and the buttons there is room for a
 * few letters of it, so it stands under them and is never cut: a long name wraps.
 *
 * Used by the file-manager module's PreviewPane, which owns every value this row reads.
 *
 * The view toggle sits beside the pane's name because it changes what the pane SHOWS; Edit and
 * Download sit at the far end because they are things to DO with the file. Below `md` both
 * buttons are 44px tall, Verve's touch minimum, and the row stays ONE row: wrapped, it stood 100px
 * over a preview that is all a phone's screen has room for. Two things pay for the row there. The
 * toggle's tabs are handed their marks, and a tab with a mark draws the mark alone at that width
 * (the kit's own fold: 195px of words becomes 114, each word still the tab's name and title). And
 * Download is drawn as its mark under the same name. Edit keeps its word: a pencil alone could as
 * well mean rename. From `md` up nothing is folded.
 *
 * The folded tabs stand 44px tall by this row's own rule (`[&_[role=tab]]:min-h-11`): the kit's
 * segmented tab has no touch minimum of its own, and a mark alone is 31px.
 */
export function PreviewHeader({ selectedPath, fileName, canEdit, onEdit, toggle, view, onViewChange, onDownload }: PreviewHeaderProps) {
  // Handed over below `md` only: a tab that has a mark draws it BESIDE its word from `lg` up, which
  // would widen the desk's strip past the pane (measured: 505px of row in a 500px pane at 1440).
  const marks = useBelowMd() ? { rendered: Eye, source: Code } : null;

  return (
    <div className="flex-none border-b border-border px-3.5 py-2.5 max-md:py-1">
      <div className="flex flex-wrap items-center gap-2.5 max-md:flex-nowrap max-md:gap-2 max-md:[&_[role=tab]]:min-h-11">
        <span className="text-xs tracking-[0.14em] text-ink-faint uppercase max-md:flex-none">Preview</span>
        {toggle && (
          <Tabs
            variant="segmented"
            ariaLabel="Preview view"
            tabs={[
              { id: 'rendered', label: toggle.renderedLabel, ...(marks && { icon: marks.rendered }) },
              { id: 'source', label: toggle.sourceLabel, ...(marks && { icon: marks.source }) },
            ]}
            active={view}
            onChange={(id) => onViewChange(id === 'source' ? 'source' : 'rendered')}
          />
        )}
        {selectedPath && (
          <div className="ml-auto flex items-center gap-2 max-md:flex-none">
            {canEdit && (
              <Button variant="tonal" size="sm" className="max-md:h-11" aria-label="Edit file" onClick={onEdit}>Edit</Button>
            )}
            <Button variant="outline" size="sm" className="max-md:size-11 max-md:px-0" aria-label="Download" onClick={onDownload}>
              <Download aria-hidden="true" className="md:hidden" />
              <span className="max-md:hidden">Download</span>
            </Button>
          </div>
        )}
      </div>
      {selectedPath && (
        <p className="mt-1.5 text-sm font-medium [overflow-wrap:anywhere] max-md:mt-0 max-md:pb-1.5">{fileName}</p>
      )}
    </div>
  );
}
