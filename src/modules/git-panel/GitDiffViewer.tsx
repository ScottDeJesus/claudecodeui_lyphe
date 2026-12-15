import { useMemo } from 'react';

import { classifyDiffLines } from '@/shared/utils';

type GitDiffViewerProps = {
  diff: string | null;
  isMobile: boolean;
};

const PREVIEW_CHARACTER_LIMIT = 200_000;
const PREVIEW_LINE_LIMIT = 1_500;

type DiffPreview = {
  lines: string[];
  isCharacterTruncated: boolean;
  isLineTruncated: boolean;
};

function buildDiffPreview(diff: string): DiffPreview {
  const isCharacterTruncated = diff.length > PREVIEW_CHARACTER_LIMIT;
  const previewText = isCharacterTruncated ? diff.slice(0, PREVIEW_CHARACTER_LIMIT) : diff;
  const previewLines = previewText.split('\n');
  const isLineTruncated = previewLines.length > PREVIEW_LINE_LIMIT;

  return {
    lines: isLineTruncated ? previewLines.slice(0, PREVIEW_LINE_LIMIT) : previewLines,
    isCharacterTruncated,
    isLineTruncated,
  };
}

/** Rendered by the git panel's changes and history views to display one file's diff. */
export default function GitDiffViewer({ diff, isMobile }: GitDiffViewerProps) {
  // Render a bounded preview to keep huge commit diffs from freezing the UI thread.
  const preview = useMemo(() => buildDiffPreview(diff || ''), [diff]);
  const lineKinds = useMemo(() => classifyDiffLines(preview.lines), [preview.lines]);
  const isPreviewTruncated = preview.isCharacterTruncated || preview.isLineTruncated;

  if (!diff) {
    return (
      <div className="p-4 text-center text-sm text-muted-foreground">
        No diff available
      </div>
    );
  }

  const renderDiffLine = (line: string, index: number) => {
    // By place, not prefix: inside a hunk a '---'/'+++' line is a change whose text starts '--'/'++'.
    const kind = lineKinds[index];
    const isAddition = kind === 'add';
    const isDeletion = kind === 'remove';
    const isHeader = kind === 'hunk';

    return (
      <div
        key={index}
        className={`px-3 py-0.5 font-mono text-xs ${isMobile ? 'whitespace-pre-wrap break-all' : 'overflow-x-auto whitespace-pre'
          } ${isAddition ? 'bg-[var(--pos-soft)] text-[var(--pos-ink)]' :
            isDeletion ? 'bg-[var(--danger-soft)] text-[var(--danger-ink)]' :
              isHeader ? 'bg-primary/5 text-primary' :
                'text-muted-foreground/70'
          }`}
      >
        {line}
      </div>
    );
  };

  return (
    <div className="diff-viewer">
      {isPreviewTruncated && (
        <div className="mb-2 rounded-md border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
          Large diff preview: rendering is limited to keep the tab responsive.
        </div>
      )}
      {preview.lines.map((line, index) => renderDiffLine(line, index))}
    </div>
  );
}
