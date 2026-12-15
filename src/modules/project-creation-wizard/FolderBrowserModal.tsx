import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, FolderOpen, FolderPlus, Loader2, Plus } from 'lucide-react';

import { HEAD_PRESS } from '@/shared/constants';
import { Button, Dialog, DialogContent, Input } from '@/shared/ui';
import { OWNS_ESCAPE } from '@/shared/ui/overlayEscape';
import FolderReadFailure, { type FailedFolderRead } from '@/modules/project-creation-wizard/FolderReadFailure';
import { browseFilesystemFolders, createFolderInFilesystem } from '@/modules/project-creation-wizard/utils/workspaceApi';
import { getParentPath, joinFolderPath } from '@/modules/project-creation-wizard/utils/pathUtils';
import type { FolderSuggestion } from '@/shared/types';

type FolderBrowserModalProps = {
  isOpen: boolean;
  autoAdvanceOnSelect: boolean;
  onClose: () => void;
  onFolderSelected: (folderPath: string, advanceToConfirm: boolean) => void;
};

/** A folder the server has read: the path it resolved, the top folder the server allows (null when its answer names none) and the folders inside it. */
type FolderListing = {
  path: string;
  root: string | null;
  folders: FolderSuggestion[];
};

/** The folder every opening reads first; the server resolves it to a real path. */
const FIRST_FOLDER = '~';

/** A mark-only press in the head: 36 px at a desk, a real 44 px box under a finger (the touch floor). */
const HEAD_MARK_PRESS = 'flex size-9 items-center justify-center rounded-md transition-colors finger:size-11';

/** Opened by WorkspacePathField so the user can browse the filesystem and pick or create the workspace folder, and by the file-manager module's FilesView to pick a folder to pin. */
export default function FolderBrowserModal({
  isOpen,
  autoAdvanceOnSelect,
  onClose,
  onFolderSelected,
}: FolderBrowserModalProps) {
  // The last folder read. Null until a read succeeds: there is then no path to show, to create a folder in or to hand back.
  const titleId = useId();
  const [listing, setListing] = useState<FolderListing | null>(null);
  // The read that failed, kept so Try again asks for the same folder. The listing stays as it was last read.
  const [failedRead, setFailedRead] = useState<FailedFolderRead | null>(null);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [showHiddenFolders, setShowHiddenFolders] = useState(false);
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  // The name of a folder that could not be created; the banner says so in the app's own words.
  const [uncreatedName, setUncreatedName] = useState<string | null>(null);

  const loadFolders = useCallback(async (pathToLoad: string) => {
    setLoadingFolders(true);
    setFailedRead(null);
    setUncreatedName(null);

    try {
      const result = await browseFilesystemFolders(pathToLoad);
      setListing({ path: result.path, root: result.root, folders: result.suggestions });
    } catch (loadError) {
      // The server's own text (an errno, a path) never reaches the screen. Its status tells a refusal (403: outside
      // the folders it may open) from a read that may work on a second try.
      const status = (loadError as { status?: number } | null)?.status;
      setFailedRead({ path: pathToLoad, refused: status === 403 });
    } finally {
      setLoadingFolders(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    // Every opening starts with nothing read, so a failed first read never stands on an earlier opening's folders.
    setListing(null);
    loadFolders(FIRST_FOLDER);
  }, [isOpen, loadFolders]);

  const visibleFolders = useMemo(
    () =>
      (listing?.folders ?? [])
        .filter((folder) => showHiddenFolders || !folder.name.startsWith('.'))
        .sort((firstFolder, secondFolder) =>
          firstFolder.name.toLowerCase().localeCompare(secondFolder.name.toLowerCase()),
        ),
    [listing, showHiddenFolders],
  );

  const resetNewFolderState = () => {
    setShowNewFolderInput(false);
    setNewFolderName('');
  };

  const handleClose = () => {
    setListing(null);
    setFailedRead(null);
    setUncreatedName(null);
    resetNewFolderState();
    onClose();
  };

  const handleCreateFolder = useCallback(async () => {
    const folderName = newFolderName.trim();
    if (!folderName || !listing) {
      return;
    }

    setCreatingFolder(true);
    setUncreatedName(null);

    try {
      const createdPath = await createFolderInFilesystem(joinFolderPath(listing.path, folderName));
      resetNewFolderState();
      await loadFolders(createdPath);
    } catch {
      setUncreatedName(folderName);
    } finally {
      setCreatingFolder(false);
    }
  }, [listing, loadFolders, newFolderName]);

  const retryFailedRead = () => {
    if (failedRead) {
      loadFolders(failedRead.path);
    }
  };

  // No '..' at the top folder the server allows: it refuses the folder above, so the row there could only fail.
  const parentPath = listing ? getParentPath(listing.path, listing.root) : null;
  // Nothing read and nothing failed is the instant before the first read starts: it reads as loading, never as empty.
  const reading = loadingFolders || (!listing && !failedRead);

  // Opened over the wizard's own dialog, so it states that it owns Escape: the wizard stands down and one press
  // closes only the browser.
  return (
    <Dialog open={isOpen} onOpenChange={(nextOpen) => { if (!nextOpen) handleClose(); }}>
      <DialogContent
        aria-labelledby={titleId}
        wrapperClassName="z-[70]"
        className="flex max-h-[80vh] w-[calc(100vw-2rem)] max-w-2xl flex-col"
        {...OWNS_ESCAPE}
      >
        <div className="flex items-center gap-3 border-b border-border p-4">
          <Button variant="outline" size="icon" className={HEAD_PRESS} onClick={handleClose} aria-label={"Close"} title={"Close"}>
            <ArrowLeft aria-hidden="true" />
          </Button>
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--info-soft)]">
              <FolderOpen className="h-4 w-4 text-[var(--info-ink)]" />
            </div>
            <h3 id={titleId} className="text-lg font-semibold text-foreground">Select Folder</h3>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowHiddenFolders((previous) => !previous)}
              aria-label={showHiddenFolders ? 'Hide hidden folders' : 'Show hidden folders'}
              aria-pressed={showHiddenFolders}
              className={`${HEAD_MARK_PRESS} ${
                showHiddenFolders
                  ? 'bg-[var(--info-soft)] text-[var(--info-ink)]'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
              title={showHiddenFolders ? 'Hide hidden folders' : 'Show hidden folders'}
            >
              {showHiddenFolders ? <Eye className="h-5 w-5" aria-hidden="true" /> : <EyeOff className="h-5 w-5" aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={() => setShowNewFolderInput((previous) => !previous)}
              disabled={!listing}
              aria-label="Create new folder"
              aria-pressed={showNewFolderInput}
              className={`${HEAD_MARK_PRESS} disabled:pointer-events-none disabled:opacity-40 ${
                showNewFolderInput
                  ? 'bg-[var(--info-soft)] text-[var(--info-ink)]'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
              title="Create new folder"
            >
              <Plus className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {showNewFolderInput && listing && (
          // The row's own Escape (below) closes just the row: the dialog stands down while it is shown.
          <div {...OWNS_ESCAPE} className="border-b border-border bg-[var(--info-soft)] px-4 py-3">
            <div className="flex items-center gap-2">
              <Input
                type="text"
                value={newFolderName}
                onChange={(event) => setNewFolderName(event.target.value)}
                placeholder="New folder name"
                className="flex-1 finger:min-h-11"
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                    handleCreateFolder();
                  }
                  if (event.key === 'Escape') {
                    resetNewFolderState();
                  }
                }}
                autoFocus
              />
              <Button
                size="sm"
                className="finger:min-h-11 finger:min-w-11"
                onClick={handleCreateFolder}
                disabled={!newFolderName.trim() || creatingFolder}
              >
                {creatingFolder ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Create'}
              </Button>
              <Button size="sm" variant="ghost" className="finger:min-h-11 finger:min-w-11" onClick={resetNewFolderState}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        {uncreatedName && (
          <p role="alert" className="break-words px-4 pt-3 text-sm text-[var(--danger-ink)]">
            “{uncreatedName}” could not be created in this folder.
          </p>
        )}

        <div className="flex-1 overflow-y-auto p-4">
          {reading ? (
            <div role="status" aria-label="Reading folders" className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
            </div>
          ) : listing ? (
            <div className="space-y-1">
              {parentPath && (
                <button
                  onClick={() => loadFolders(parentPath)}
                  className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-left hover:bg-muted"
                >
                  <FolderOpen className="h-5 w-5 text-muted-foreground" />
                  <span className="font-medium text-foreground">..</span>
                </button>
              )}

              {visibleFolders.length === 0 ? (
                <div className="py-8 text-center text-muted-foreground">
                  No subfolders found
                </div>
              ) : (
                visibleFolders.map((folder) => (
                  <div key={folder.path} className="flex items-center gap-2">
                    <button
                      onClick={() => loadFolders(folder.path)}
                      className="flex flex-1 items-center gap-3 rounded-lg px-4 py-3 text-left hover:bg-muted"
                    >
                      <FolderPlus className="h-5 w-5 text-[var(--info-ink)]" />
                      <span className="font-medium text-foreground">
                        {folder.name}
                      </span>
                    </button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onFolderSelected(folder.path, autoAdvanceOnSelect)}
                      className="px-3 text-xs finger:min-h-11 finger:min-w-11 finger:text-sm"
                    >
                      Select
                    </Button>
                  </div>
                ))
              )}
            </div>
          ) : (
            failedRead && <FolderReadFailure failure={failedRead} onRetry={retryFailedRead} />
          )}
        </div>

        <div className="border-t border-border">
          {/* In the footer, over the Path it leaves standing: the failure reads with the folder the browser is still in, and a full-height list keeps its rows where they were. */}
          {failedRead && listing && !loadingFolders && (
            <FolderReadFailure failure={failedRead} listingKept onRetry={retryFailedRead} />
          )}
          {listing && (
            <div className="flex items-center gap-2 bg-muted px-4 py-3">
              <span className="text-sm text-muted-foreground">Path:</span>
              <code className="flex-1 truncate font-mono text-sm text-foreground">
                {listing.path}
              </code>
            </div>
          )}
          <div className="flex items-center justify-end gap-2 p-4">
            <Button variant="outline" className="finger:min-h-11" onClick={handleClose}>
              Cancel
            </Button>
            <Button
              variant="outline"
              className="finger:min-h-11"
              disabled={!listing}
              onClick={() => listing && onFolderSelected(listing.path, autoAdvanceOnSelect)}
            >
              Use this folder
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
