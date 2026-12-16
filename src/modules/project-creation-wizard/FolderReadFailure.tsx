import { FolderX, RotateCw } from 'lucide-react';

import { Button } from '@/shared/ui';

/** A folder read that failed: the folder asked for, and whether the server refused it (403: outside the folders it may open) rather than failing to read it. */
export type FailedFolderRead = {
  path: string;
  refused: boolean;
  /** When it failed. A second failure of the same folder reads the same; this makes it a new sentence, said again. */
  at: number;
};

type FolderReadFailureProps = {
  failure: FailedFolderRead;
  /** True when the last good listing is still on screen under this message. */
  listingKept?: boolean;
  /** True while the next folder's read is out: Try again is busy (dimmed, takes no press, keeps the keyboard) and the sentence keeps its full ink, being the one thing that still says what went wrong. */
  readOut?: boolean;
  onRetry: () => void;
};

const folderName = (folderPath: string): string =>
  folderPath.split(/[\\/]/).filter(Boolean).pop() ?? folderPath;

/**
 * Rendered by FolderBrowserModal when a folder read fails, in the person's words and never the server's. With nothing
 * read yet it is the whole list area; with a listing kept it is a strip in the footer, over the Path row, that names the folder that failed. Try again
 * re-reads that folder; a refusal offers none, because asking again gets the same answer. The press is 44 px high at
 * every width, the touch floor. The strip's sentence is keyed by the failure: a repeat is a new sentence, said again,
 * while Try again stays where it is and keeps the keyboard. While the next read is out Try again is busy and the
 * sentence keeps its full ink.
 */
export default function FolderReadFailure({ failure, listingKept = false, readOut = false, onRetry }: FolderReadFailureProps) {
  if (listingKept) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 bg-[var(--danger-soft)] px-4 py-2"
      >
        <p key={failure.at} className="min-w-0 flex-1 text-sm break-words text-[var(--danger-ink)]">
          “{folderName(failure.path)}” {failure.refused ? 'is outside the folders this app can open.' : 'could not be read.'}
        </p>
        {!failure.refused && (
          <Button variant="outline" size="sm" className="min-h-11 shrink-0" busy={readOut} onClick={onRetry}>
            Try again
          </Button>
        )}
      </div>
    );
  }

  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-2 py-8 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--danger-soft)]">
        <FolderX className="h-5 w-5 text-[var(--danger-ink)]" aria-hidden="true" />
      </div>
      <p className="font-medium text-foreground">
        {failure.refused ? 'This folder is outside the folders this app can open' : 'Your folders could not be read'}
      </p>
      {!failure.refused && (
        <Button className="min-h-11" onClick={onRetry}>
          <RotateCw aria-hidden="true" />
          Try again
        </Button>
      )}
    </div>
  );
}
