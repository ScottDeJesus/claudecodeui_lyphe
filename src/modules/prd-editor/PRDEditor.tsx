import { useCallback, useState } from 'react';

import type { Project,PrdEditorFile } from '@/shared/types';
import { usePrdDocument } from '@/modules/prd-editor/hooks/usePrdDocument';
import { usePrdKeyboardShortcuts } from '@/modules/prd-editor/hooks/usePrdKeyboardShortcuts';
import { usePrdRegistry } from '@/modules/prd-editor/hooks/usePrdRegistry';
import { usePrdSave } from '@/modules/prd-editor/hooks/usePrdSave';
import { ensurePrdExtension } from '@/modules/prd-editor/utils/fileName';
import OverwriteConfirmModal from '@/modules/prd-editor/modals/OverwriteConfirmModal';
import PrdEditorLoadingState from '@/modules/prd-editor/PrdEditorLoadingState';
import PrdEditorWorkspace from '@/modules/prd-editor/PrdEditorWorkspace';

const DISCARD_UNSAVED_PROMPT = 'This PRD has unsaved changes. Close the editor and discard them?';

type PRDEditorProps = {
  file?: PrdEditorFile | null;
  onClose: () => void;
  projectPath?: string;
  project?: Project | null;
  initialContent?: string;
  isNewFile?: boolean;
  onSave?: () => Promise<void> | void;
};

/** Used by the task-master module to create and edit a project's PRD documents before tasks are generated from them. */
export default function PRDEditor({
  file,
  onClose,
  projectPath,
  project,
  initialContent = '',
  isNewFile = false,
  onSave,
}: PRDEditorProps) {
  const [showOverwriteConfirm, setShowOverwriteConfirm] = useState<boolean>(false);
  const [overwriteFileName, setOverwriteFileName] = useState<string>('');
  const [isGenerateTasksOpen, setIsGenerateTasksOpen] = useState<boolean>(false);

  const { content, setContent, fileName, setFileName, fileExtension, loading, loadError, savedContent, markSaved } =
    usePrdDocument({
    file,
    isNewFile,
    initialContent,
    projectPath,
  });

  // PRD hooks are now addressed by DB `projectId`; the backend resolves the
  // `.taskmaster/docs` folder from the `projects` table.
  const { existingPrds, refreshExistingPrds } = usePrdRegistry({
    projectId: project?.projectId,
  });

  const isExistingFile = !isNewFile || Boolean(file?.isExisting);
  const openedFileName = isExistingFile && file?.name ? ensurePrdExtension(file.name) : null;
  // Once saved under a name, that name is this editor's own: saving it again must not ask to overwrite itself.
  // The saved name is kept with the opened file it belongs to, so handing this editor another file drops it.
  const [lastSave, setLastSave] = useState<{ openedFileName: string | null; savedFileName: string } | null>(null);
  const ownFileName =
    lastSave && lastSave.openedFileName === openedFileName ? lastSave.savedFileName : openedFileName;

  const { savePrd, saving, saveSuccess } = usePrdSave({
    projectId: project?.projectId,
    existingPrds,
    ownFileName,
    onAfterSave: async () => {
      await refreshExistingPrds();
      await onSave?.();
    },
  });

  const handleDownload = useCallback(() => {
    const blob = new Blob([content], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const downloadedFileName = ensurePrdExtension(fileName || 'prd', fileExtension);

    anchor.href = url;
    anchor.download = downloadedFileName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }, [content, fileExtension, fileName]);

  const handleSave = useCallback(
    async (allowOverwrite = false) => {
      const result = await savePrd({
        content,
        fileName,
        fileExtension,
        allowOverwrite,
      });

      if (result.status === 'needs-overwrite') {
        setOverwriteFileName(result.fileName);
        setShowOverwriteConfirm(true);
        return;
      }

      if (result.status === 'saved') {
        setLastSave({ openedFileName, savedFileName: result.fileName });
        markSaved(content);
        return;
      }

      if (result.status === 'failed') {
        alert(result.message);
      }
    },
    [content, fileExtension, fileName, markSaved, openedFileName, savePrd],
  );

  const confirmOverwrite = useCallback(async () => {
    setShowOverwriteConfirm(false);
    await handleSave(true);
  }, [handleSave]);

  const hasUnsavedChanges = content !== savedContent;

  // Closing unmounts the editor, and a new PRD lives only in its state: unsaved text is never dropped without a yes.
  const requestClose = useCallback(() => {
    if (hasUnsavedChanges && !window.confirm(DISCARD_UNSAVED_PROMPT)) return;
    onClose();
  }, [hasUnsavedChanges, onClose]);

  usePrdKeyboardShortcuts({
    onSave: () => {
      void handleSave();
    },
    onClose: requestClose,
    isInnerDialogOpen: showOverwriteConfirm || isGenerateTasksOpen,
  });

  if (loading) {
    return <PrdEditorLoadingState />;
  }

  return (
    <>
      <PrdEditorWorkspace
        content={content}
        onContentChange={setContent}
        fileName={fileName}
        onFileNameChange={setFileName}
        fileExtension={fileExtension}
        isNewFile={isNewFile}
        saving={saving}
        saveSuccess={saveSuccess}
        onSave={() => {
          void handleSave();
        }}
        onDownload={handleDownload}
        onClose={requestClose}
        loadError={loadError}
        onInnerDialogOpenChange={setIsGenerateTasksOpen}
      />

      <OverwriteConfirmModal
        isOpen={showOverwriteConfirm}
        fileName={overwriteFileName || ensurePrdExtension(fileName || 'prd', fileExtension)}
        saving={saving}
        onCancel={() => setShowOverwriteConfirm(false)}
        onConfirm={() => {
          void confirmOverwrite();
        }}
      />
    </>
  );
}
