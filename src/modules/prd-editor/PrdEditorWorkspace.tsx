import { useEffect, useState } from 'react';

import { cn } from '@/shared/utils';
import { ensurePrdExtension } from '@/modules/prd-editor/utils/fileName';
import GenerateTasksModal from '@/modules/prd-editor/modals/GenerateTasksModal';
import PrdEditorBody from '@/modules/prd-editor/PrdEditorBody';
import PrdEditorFooter from '@/modules/prd-editor/PrdEditorFooter';
import PrdEditorHeader from '@/modules/prd-editor/PrdEditorHeader';

type PrdEditorWorkspaceProps = {
  content: string;
  onContentChange: (nextContent: string) => void;
  fileName: string;
  onFileNameChange: (nextFileName: string) => void;
  /** Given to a filename typed without an extension: the opened file's own. */
  fileExtension: string;
  isNewFile: boolean;
  saving: boolean;
  saveSuccess: boolean;
  onSave: () => void;
  onDownload: () => void;
  onClose: () => void;
  loadError: string | null;
  /** Told whenever the Generate Tasks dialog opens or closes, so the editor's Escape leaves an Escape meant for it alone. */
  onInnerDialogOpenChange: (isOpen: boolean) => void;
};

/** Rendered by PRDEditor inside the prd-editor module to lay out the PRD header, editing body and footer once the document has loaded. */
export default function PrdEditorWorkspace({
  content,
  onContentChange,
  fileName,
  onFileNameChange,
  fileExtension,
  isNewFile,
  saving,
  saveSuccess,
  onSave,
  onDownload,
  onClose,
  loadError,
  onInnerDialogOpenChange,
}: PrdEditorWorkspaceProps) {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(true);
  const [previewMode, setPreviewMode] = useState<boolean>(false);
  const [wordWrap, setWordWrap] = useState<boolean>(true);
  const [showGenerateModal, setShowGenerateModal] = useState<boolean>(false);

  useEffect(() => {
    onInnerDialogOpenChange(showGenerateModal);
  }, [onInnerDialogOpenChange, showGenerateModal]);

  // The workspace unmounts while the editor reloads; a dialog it held open must not keep the editor's Escape switched off.
  useEffect(() => () => onInnerDialogOpenChange(false), [onInnerDialogOpenChange]);

  const handleOpenGenerateTasks = () => {
    if (!content.trim()) {
      alert('Please add content to the PRD before generating tasks.');
      return;
    }

    setShowGenerateModal(true);
  };

  return (
    <div
      className={cn(
        'fixed inset-0 z-[200] md:bg-black/50 md:flex md:items-center md:justify-center',
        isFullscreen ? 'md:p-0' : 'md:p-4',
      )}
    >
      {/* `pwa-notch-safe` rides the CARD, not the layer. Below `md` this layer has no background of
          its own (`md:bg-black/50`), so padding it would leave a strip of the app showing around
          the card on a phone in the home-screen app; the card's own header — where Close lives —
          takes the inset as padding instead. At `md` and up the layer keeps its `md:p-4`/`md:p-0`
          gutter untouched and this class, on the card, is 0 where the inset is 0. */}
      <div
        className={cn(
          'pwa-notch-safe bg-background shadow-2xl flex flex-col',
          'w-full h-full md:rounded-lg md:shadow-2xl',
          isFullscreen
            ? 'md:w-full md:h-full md:rounded-none'
            : 'md:w-full md:max-w-6xl md:h-[85vh] md:max-h-[85vh]',
        )}
      >
        {loadError && (
          <div className="border-b border-border bg-[var(--warn-soft)] px-4 py-3 text-sm text-[var(--warn-ink)]">
            {loadError}
          </div>
        )}

        <PrdEditorHeader
          fileName={fileName}
          onFileNameChange={onFileNameChange}
          isNewFile={isNewFile}
          previewMode={previewMode}
          onTogglePreview={() => setPreviewMode((current) => !current)}
          wordWrap={wordWrap}
          onToggleWordWrap={() => setWordWrap((current) => !current)}
          isDarkMode={isDarkMode}
          onToggleTheme={() => setIsDarkMode((current) => !current)}
          onDownload={onDownload}
          onOpenGenerateTasks={handleOpenGenerateTasks}
          canGenerateTasks={Boolean(content.trim())}
          onSave={onSave}
          saving={saving}
          saveSuccess={saveSuccess}
          isFullscreen={isFullscreen}
          onToggleFullscreen={() => setIsFullscreen((current) => !current)}
          onClose={onClose}
        />

        <div className="flex-1 overflow-hidden">
          <PrdEditorBody
            content={content}
            onContentChange={onContentChange}
            previewMode={previewMode}
            isDarkMode={isDarkMode}
            wordWrap={wordWrap}
          />
        </div>

        <PrdEditorFooter content={content} />
      </div>

      <GenerateTasksModal
        isOpen={showGenerateModal}
        fileName={ensurePrdExtension(fileName || 'prd', fileExtension)}
        onClose={() => setShowGenerateModal(false)}
      />
    </div>
  );
}
