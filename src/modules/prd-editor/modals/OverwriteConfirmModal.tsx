import { useId } from 'react';

import { AlertTriangle, Save } from 'lucide-react';

import { Dialog, DialogContent } from '@/shared/ui';

type OverwriteConfirmModalProps = {
  isOpen: boolean;
  fileName: string;
  saving: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/** Opened by PRDEditor inside the prd-editor module to confirm overwriting a PRD file that already exists. */
export default function OverwriteConfirmModal({
  isOpen,
  fileName,
  saving,
  onCancel,
  onConfirm,
}: OverwriteConfirmModalProps) {
  const titleId = useId();

  // Matches the Cancel button, which is disabled while the overwrite is being written: Escape and the backdrop wait too.
  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && !saving) {
      onCancel();
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent role="alertdialog" aria-labelledby={titleId} wrapperClassName="z-[300]" className="w-[calc(100vw-2rem)] max-w-md">
        <div className="p-6">
          <div className="mb-4 flex items-center">
            <div className="mr-3 rounded-full bg-[var(--warn-soft)] p-2">
              <AlertTriangle className="h-5 w-5 text-[var(--warn-ink)]" />
            </div>
            <h3 id={titleId} className="text-lg font-semibold text-foreground">File Already Exists</h3>
          </div>

          <p className="mb-6 text-sm text-muted-foreground">
            A PRD named "{fileName}" already exists. Do you want to overwrite it?
          </p>

          <div className="flex justify-end gap-3">
            <button
              onClick={onCancel}
              disabled={saving}
              className="rounded-md border border-border bg-card px-4 py-2 text-sm text-foreground transition-colors hover:bg-muted"
            >
              Cancel
            </button>
            <button
              onClick={onConfirm}
              disabled={saving}
              className="flex items-center gap-2 rounded-md bg-[var(--warn-dot)] px-4 py-2 text-sm text-background transition-colors hover:bg-[var(--warn-dot)] disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Saving...' : 'Overwrite'}</span>
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
