import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent } from 'react';
import { FolderOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button, Input } from '@/shared/ui';
import { browseFilesystemFolders } from '@/modules/project-creation-wizard/utils/workspaceApi';
import { getSuggestionRootPath } from '@/modules/project-creation-wizard/utils/pathUtils';
import type { FolderSuggestion } from '@/shared/types';
import FolderBrowserModal from '@/modules/project-creation-wizard/FolderBrowserModal';
import { OWNS_ESCAPE } from '@/shared/ui/overlayEscape';

const WORKSPACE_ROOT_FOLDER = '~';
const HTTP_FORBIDDEN = 403;

const isRefusedFolderError = (error: unknown): boolean =>
  error instanceof Error && (error as Error & { status?: number }).status === HTTP_FORBIDDEN;

// The server browses only inside its workspace root (WORKSPACES_ROOT, the home folder by default) and answers 403
// for any folder outside it, "/" and "/home" included. A typed prefix of the root ("/hom", "/home/ly") names such a
// parent; the root's own children are then the ones that can start with what was typed.
const browseSuggestionFolders = async (typedPath: string) => {
  const directoryPath = getSuggestionRootPath(typedPath);
  try {
    return await browseFilesystemFolders(directoryPath);
  } catch (error) {
    if (directoryPath === WORKSPACE_ROOT_FOLDER || !isRefusedFolderError(error)) {
      throw error;
    }
    return browseFilesystemFolders(WORKSPACE_ROOT_FOLDER);
  }
};

type WorkspacePathFieldProps = {
  /** The id the field's label points at. */
  inputId: string;
  value: string;
  disabled?: boolean;
  onChange: (path: string) => void;
  onAdvanceToConfirm: () => void;
};

/** Rendered by StepConfiguration to enter the workspace path with folder autocompletion and a browse button. */
export default function WorkspacePathField({
  inputId,
  value,
  disabled = false,
  onChange,
  onAdvanceToConfirm,
}: WorkspacePathFieldProps) {
  const { t } = useTranslation();
  const [pathSuggestions, setPathSuggestions] = useState<FolderSuggestion[]>([]);
  const [showPathDropdown, setShowPathDropdown] = useState(false);
  const [showFolderBrowser, setShowFolderBrowser] = useState(false);
  const fieldRef = useRef<HTMLDivElement>(null);
  const pathInputRef = useRef<HTMLInputElement>(null);
  const suggestionListId = useId();
  const isSuggestionListShown = showPathDropdown && pathSuggestions.length > 0;

  useEffect(() => {
    if (value.trim().length <= 2) {
      setPathSuggestions([]);
      setShowPathDropdown(false);
      return;
    }

    // Debounce path lookup to avoid firing a request for every keystroke.
    const timerId = window.setTimeout(async () => {
      try {
        const result = await browseSuggestionFolders(value);
        const normalizedInput = value.toLowerCase();

        const matchingSuggestions = result.suggestions
          .filter((suggestion) => {
            const normalizedSuggestion = suggestion.path.toLowerCase();
            return (
              normalizedSuggestion.startsWith(normalizedInput) &&
              normalizedSuggestion !== normalizedInput
            );
          })
          .slice(0, 5);

        setPathSuggestions(matchingSuggestions);
        // A lookup answering after focus has left the field must not put the list back over the next field.
        const isFieldFocused = fieldRef.current?.contains(document.activeElement) ?? false;
        setShowPathDropdown(matchingSuggestions.length > 0 && isFieldFocused);
      } catch (error) {
        console.error('Failed to load path suggestions:', error);
      }
    }, 200);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [value]);

  const handleSuggestionSelect = useCallback(
    (suggestion: FolderSuggestion) => {
      onChange(suggestion.path);
      setShowPathDropdown(false);
      // The focused row unmounts with the list; without this focus falls to the page body.
      pathInputRef.current?.focus();
    },
    [onChange],
  );

  useEffect(() => {
    if (!isSuggestionListShown) {
      return;
    }
    const closeOnPressOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !fieldRef.current?.contains(event.target)) {
        setShowPathDropdown(false);
      }
    };
    document.addEventListener('pointerdown', closeOnPressOutside, true);
    return () => {
      document.removeEventListener('pointerdown', closeOnPressOutside, true);
    };
  }, [isSuggestionListShown]);

  const handleFieldKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== 'Escape' || !isSuggestionListShown) {
        return;
      }
      // The list takes this Escape; the wizard behind it keeps the next one.
      event.preventDefault();
      event.stopPropagation();
      setShowPathDropdown(false);
      pathInputRef.current?.focus();
    },
    [isSuggestionListShown],
  );

  const handleFieldBlur = useCallback((event: FocusEvent<HTMLDivElement>) => {
    const nextFocused = event.relatedTarget;
    if (nextFocused instanceof Node && event.currentTarget.contains(nextFocused)) {
      return;
    }
    setShowPathDropdown(false);
  }, []);

  const handleFolderSelected = useCallback(
    (selectedPath: string, advanceToConfirm: boolean) => {
      onChange(selectedPath);
      setShowFolderBrowser(false);
      if (advanceToConfirm) {
        onAdvanceToConfirm();
      }
    },
    [onAdvanceToConfirm, onChange],
  );

  return (
    <>
      <div className="relative flex gap-2">
        <div
          ref={fieldRef}
          className="relative flex-1"
          onKeyDown={handleFieldKeyDown}
          onBlur={handleFieldBlur}
        >
          <Input
            ref={pathInputRef}
            id={inputId}
            type="text"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder="/path/to/project/workspace"
            className="w-full finger:min-h-11"
            disabled={disabled}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={isSuggestionListShown}
            aria-controls={suggestionListId}
          />

          {isSuggestionListShown && (
            // Keeping the press off the input's focus lets a row's click land before any blur closes the list.
            <div
              id={suggestionListId}
              role="listbox"
              {...OWNS_ESCAPE}
              onMouseDown={(event) => event.preventDefault()}
              className="absolute z-10 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-border bg-card shadow-lg"
            >
              {pathSuggestions.map((suggestion) => (
                <button
                  key={suggestion.path}
                  type="button"
                  role="option"
                  aria-selected={false}
                  onClick={() => handleSuggestionSelect(suggestion)}
                  className="w-full px-4 py-2 text-left text-sm hover:bg-muted"
                >
                  <div className="font-medium text-foreground">{suggestion.name}</div>
                  <div className="text-xs text-muted-foreground">{suggestion.path}</div>
                </button>
              ))}
            </div>
          )}
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={() => setShowFolderBrowser(true)}
          className="px-3 finger:min-h-11 finger:min-w-11"
          title={t('projectWizard.buttons.browseFolders')}
          aria-label={t('projectWizard.buttons.browseFolders')}
          disabled={disabled}
        >
          <FolderOpen className="h-4 w-4" />
        </Button>
      </div>

      <FolderBrowserModal
        isOpen={showFolderBrowser}
        autoAdvanceOnSelect={false}
        onClose={() => setShowFolderBrowser(false)}
        onFolderSelected={handleFolderSelected}
      />
    </>
  );
}
