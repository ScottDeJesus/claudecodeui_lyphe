import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '@/shared/api';
import type { ExistingPrdFile } from '@/shared/types';
import { ensurePrdExtension } from '@/modules/prd-editor/utils/fileName';

type SavePrdInput = {
  content: string;
  fileName: string;
  /** Given to a filename typed without an extension: the opened file's own. */
  fileExtension: string;
  allowOverwrite?: boolean;
};

type SavePrdResult =
  | { status: 'saved'; fileName: string }
  | { status: 'needs-overwrite'; fileName: string }
  | { status: 'failed'; message: string };

type UsePrdSaveArgs = {
  // DB primary key of the project (post migration).
  projectId?: string;
  existingPrds: ExistingPrdFile[];
  // The name (with its extension) of the PRD this editor holds: the file it was opened on, or the name it last saved.
  // Null for a new PRD not yet saved. Only this name may be written without the overwrite confirm.
  ownFileName: string | null;
  onAfterSave?: () => Promise<void>;
};

type UsePrdSaveResult = {
  savePrd: (input: SavePrdInput) => Promise<SavePrdResult>;
  saving: boolean;
  saveSuccess: boolean;
};

export function usePrdSave({
  projectId,
  existingPrds,
  ownFileName,
  onAfterSave,
}: UsePrdSaveArgs): UsePrdSaveResult {
  const [saving, setSaving] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);
  const saveSuccessTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (saveSuccessTimeoutRef.current) {
        clearTimeout(saveSuccessTimeoutRef.current);
      }
    };
  }, []);

  const savePrd = useCallback(
    async ({ content, fileName, fileExtension, allowOverwrite = false }: SavePrdInput): Promise<SavePrdResult> => {
      if (!content.trim()) {
        return { status: 'failed', message: 'Please add content before saving.' };
      }

      if (!fileName.trim()) {
        return { status: 'failed', message: 'Please provide a filename for the PRD.' };
      }

      if (!projectId) {
        return { status: 'failed', message: 'No project selected. Please reopen the editor.' };
      }

      const finalFileName = ensurePrdExtension(fileName.trim(), fileExtension);
      const hasConflict = existingPrds.some((prd) => prd.name === finalFileName);
      const isOwnFile = finalFileName === ownFileName;

      // The filename stays editable, so an opened PRD saved under ANOTHER existing PRD's name must ask first.
      if (hasConflict && !allowOverwrite && !isOwnFile) {
        return { status: 'needs-overwrite', fileName: finalFileName };
      }

      setSaving(true);

      try {
        const response = await api.taskmaster.savePrd(projectId, {
          fileName: finalFileName,
          content,
        });

        if (!response.ok) {
          const fallbackMessage = `Save failed: ${response.status}`;

          try {
            const errorData = (await response.json()) as { message?: string };
            return { status: 'failed', message: errorData.message || fallbackMessage };
          } catch {
            return { status: 'failed', message: fallbackMessage };
          }
        }

        if (saveSuccessTimeoutRef.current) {
          clearTimeout(saveSuccessTimeoutRef.current);
        }

        setSaveSuccess(true);
        saveSuccessTimeoutRef.current = setTimeout(() => {
          setSaveSuccess(false);
          saveSuccessTimeoutRef.current = null;
        }, 2000);

        if (onAfterSave) {
          await onAfterSave();
        }

        return { status: 'saved', fileName: finalFileName };
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        return { status: 'failed', message: `Error saving PRD: ${message}` };
      } finally {
        setSaving(false);
      }
    },
    [existingPrds, onAfterSave, ownFileName, projectId],
  );

  return {
    savePrd,
    saving,
    saveSuccess,
  };
}
