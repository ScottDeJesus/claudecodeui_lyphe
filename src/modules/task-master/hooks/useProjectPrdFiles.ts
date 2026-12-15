import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '@/shared/api';
import type { PrdFile } from '@/shared/types';

type UseProjectPrdFilesOptions = {
  // DB primary key of the project (post migration).
  projectId?: string;
};

type PrdResponse = {
  prdFiles?: PrdFile[];
  prds?: PrdFile[];
};

function normalizePrdResponse(responseData: PrdResponse): PrdFile[] {
  if (Array.isArray(responseData.prdFiles)) {
    return responseData.prdFiles;
  }

  if (Array.isArray(responseData.prds)) {
    return responseData.prds;
  }

  return [];
}

export function useProjectPrdFiles({ projectId }: UseProjectPrdFilesOptions) {
  const [prdFiles, setPrdFiles] = useState<PrdFile[]>([]);
  const [isLoadingPrdFiles, setIsLoadingPrdFiles] = useState(false);
  // Every read bumps this; an answer is applied only while it is still the latest,
  // so a late answer for the previous project never lands under the new one.
  const prdRequestSeqRef = useRef(0);

  const refreshPrdFiles = useCallback(async () => {
    const requestSequence = ++prdRequestSeqRef.current;

    if (!projectId) {
      setPrdFiles([]);
      setIsLoadingPrdFiles(false);
      return;
    }

    try {
      setIsLoadingPrdFiles(true);
      const response = await api.taskmaster.prdFiles(projectId);
      if (requestSequence !== prdRequestSeqRef.current) {
        return;
      }

      if (!response.ok) {
        setPrdFiles([]);
        return;
      }

      const data = (await response.json()) as PrdResponse;
      if (requestSequence !== prdRequestSeqRef.current) {
        return;
      }

      setPrdFiles(normalizePrdResponse(data));
    } catch (error) {
      if (requestSequence !== prdRequestSeqRef.current) {
        return;
      }

      console.error('Failed to load PRD files:', error);
      setPrdFiles([]);
    } finally {
      if (requestSequence === prdRequestSeqRef.current) {
        setIsLoadingPrdFiles(false);
      }
    }
  }, [projectId]);

  useEffect(() => {
    void refreshPrdFiles();
  }, [refreshPrdFiles]);

  return {
    prdFiles,
    isLoadingPrdFiles,
    refreshPrdFiles,
  };
}
