import { useCallback, useEffect, useState } from 'react';

import { api } from '@/shared/api';
import type { PrdEditorFile } from '@/shared/types';
import {
  createDefaultPrdName,
  DEFAULT_PRD_EXTENSION,
  prdExtensionOf,
  sanitizeFileName,
  stripPrdExtension,
} from '@/modules/prd-editor/utils/fileName';

const PRD_TEMPLATE = `# Product Requirements Document

## 1. Overview
- Product Name:
- Owner:
- Last Updated:
- Version:

Describe what problem this product solves and who it serves.

## 2. Objectives
- Primary objective:
- Secondary objective:
- Out-of-scope:

## 3. User Stories
- As a <role>, I want <capability>, so that <benefit>.
- As a <role>, I want <capability>, so that <benefit>.

## 4. Functional Requirements
### Core Requirements
- Requirement 1
- Requirement 2

### Edge Cases
- Edge case 1
- Edge case 2

## 5. Non-Functional Requirements
- Performance:
- Security:
- Reliability:
- Accessibility:

## 6. Success Metrics
- Metric 1:
- Metric 2:

## 7. Technical Notes
- Architecture constraints:
- Dependencies:
- Integration points:

## 8. Release Plan
### Milestone 1
- Scope:
- Exit criteria:

### Milestone 2
- Scope:
- Exit criteria:

## 9. Risks and Mitigations
- Risk:
  - Impact:
  - Mitigation:

## 10. Open Questions
- Question 1
- Question 2
`;

type UsePrdDocumentArgs = {
  file?: PrdEditorFile | null;
  isNewFile: boolean;
  initialContent: string;
  projectPath?: string;
};

type UsePrdDocumentResult = {
  content: string;
  setContent: (nextContent: string) => void;
  fileName: string;
  setFileName: (nextFileName: string) => void;
  /** The opened file's extension (".md", ".txt"), re-applied to a filename typed without one; the default for a new PRD. */
  fileExtension: string;
  loading: boolean;
  loadError: string | null;
  /** The text as last loaded or saved; content differing from it is unsaved. */
  savedContent: string;
  markSaved: (savedText: string) => void;
};

export function usePrdDocument({
  file,
  isNewFile,
  initialContent,
  projectPath,
}: UsePrdDocumentArgs): UsePrdDocumentResult {
  const [content, setContent] = useState<string>(initialContent || '');
  const [fileName, setFileNameState] = useState<string>('');
  const [fileExtension, setFileExtension] = useState<string>(DEFAULT_PRD_EXTENSION);
  const [loading, setLoading] = useState<boolean>(!isNewFile);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savedContent, setSavedContent] = useState<string>(initialContent || '');

  const setFileName = useCallback((nextFileName: string) => {
    setFileNameState(sanitizeFileName(nextFileName));
  }, []);

  useEffect(() => {
    let isMounted = true;

    const showLoaded = (loadedText: string) => {
      setContent(loadedText);
      setSavedContent(loadedText);
    };

    const initialize = async () => {
      const defaultName = file?.name
        ? stripPrdExtension(file.name)
        : createDefaultPrdName(new Date());

      const openedExtension = (file?.name && prdExtensionOf(file.name)) || DEFAULT_PRD_EXTENSION;

      if (isMounted) {
        setFileNameState(defaultName);
        setFileExtension(openedExtension);
      }

      // Loading precedence:
      // 1) new file -> initial content or template
      // 2) provided content -> use it directly
      // 3) legacy file path -> fetch from API
      if (isNewFile) {
        if (!isMounted) {
          return;
        }

        showLoaded(initialContent || PRD_TEMPLATE);
        setLoadError(null);
        setLoading(false);
        return;
      }

      if (file?.content) {
        if (!isMounted) {
          return;
        }

        showLoaded(file.content);
        setLoadError(null);
        setLoading(false);
        return;
      }

      if (!file?.projectId || !file?.path) {
        if (!isMounted) {
          return;
        }

        showLoaded(initialContent || PRD_TEMPLATE);
        setLoadError(null);
        setLoading(false);
        return;
      }

      try {
        setLoading(true);

        // readFile uses the DB projectId to resolve the project's path server-side.
        const response = await api.readFile(file.projectId, file.path);
        if (!response.ok) {
          throw new Error(`Failed to load file: ${response.status} ${response.statusText}`);
        }

        const data = (await response.json()) as { content?: string };
        if (!isMounted) {
          return;
        }

        showLoaded(data.content || PRD_TEMPLATE);
        setLoadError(null);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        if (!isMounted) {
          return;
        }

        showLoaded(initialContent || PRD_TEMPLATE);
        setLoadError(`Unable to load file content: ${message}`);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    void initialize();

    return () => {
      isMounted = false;
    };
  }, [file, initialContent, isNewFile, projectPath]);

  return {
    content,
    setContent,
    fileName,
    setFileName,
    fileExtension,
    loading,
    loadError,
    savedContent,
    markSaved: setSavedContent,
  };
}
