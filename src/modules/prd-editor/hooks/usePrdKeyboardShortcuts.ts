import { useEffect } from 'react';

import { useIsPageHeld } from '@/shared/context/HeldPageContext';

type UsePrdKeyboardShortcutsArgs = {
  onSave: () => void;
  onClose: () => void;
  /** True while any dialog of the editor's own is showing (the overwrite confirm, Generate Tasks): an Escape then is that
   * dialog's. A new dialog inside the editor plugs in here. */
  isInnerDialogOpen: boolean;
};

export function usePrdKeyboardShortcuts({
  onSave,
  onClose,
  isInnerDialogOpen,
}: UsePrdKeyboardShortcutsArgs): void {
  const isPageHeld = useIsPageHeld();
  useEffect(() => {
    // Keep shortcuts global so the editor behaves consistently in fullscreen and modal mode.
    const handleKeyDown = (event: KeyboardEvent) => {
      // The station on screen covers the page this editor is on: its keys are not the editor's.
      if (isPageHeld()) return;
      const loweredKey = event.key.toLowerCase();

      if ((event.ctrlKey || event.metaKey) && loweredKey === 's') {
        event.preventDefault();
        onSave();
        return;
      }

      if (event.key !== 'Escape') return;
      // CodeMirror's own Escape (closing its search panel or an autocomplete popup) preventDefaults the key but lets it
      // bubble here; that Escape was the panel's, not a request to close the editor.
      if (event.defaultPrevented) return;
      if (isInnerDialogOpen) return;
      event.preventDefault();
      onClose();
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isInnerDialogOpen, isPageHeld, onClose, onSave]);
}
