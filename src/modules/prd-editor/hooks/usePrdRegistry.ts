import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '@/shared/api';
import type { ExistingPrdFile } from '@/shared/types';

type PrdListResponse = {
  prdFiles?: ExistingPrdFile[];
  prds?: ExistingPrdFile[];
};

type UsePrdRegistryArgs = {
  // DB primary key of the project (post migration).
  projectId?: string;
};

type UsePrdRegistryResult = {
  existingPrds: ExistingPrdFile[];
  refreshExistingPrds: () => Promise<void>;
};

function getPrdFiles(data: PrdListResponse): ExistingPrdFile[] {
  return data.prdFiles || data.prds || [];
}

export function usePrdRegistry({ projectId }: UsePrdRegistryArgs): UsePrdRegistryResult {
  const [existingPrds, setExistingPrds] = useState<ExistingPrdFile[]>([]);
  // Every read bumps this; an answer is applied only while it is still the latest,
  // so the editor never lists the previous project's PRD names.
  const prdRequestSeqRef = useRef(0);

  const refreshExistingPrds = useCallback(async () => {
    const requestSequence = ++prdRequestSeqRef.current;

    if (!projectId) {
      setExistingPrds([]);
      return;
    }

    try {
      const response = await api.taskmaster.prdFiles(projectId);
      if (requestSequence !== prdRequestSeqRef.current) {
        return;
      }

      if (!response.ok) {
        setExistingPrds([]);
        return;
      }

      const data = (await response.json()) as PrdListResponse;
      if (requestSequence !== prdRequestSeqRef.current) {
        return;
      }

      setExistingPrds(getPrdFiles(data));
    } catch (error) {
      if (requestSequence !== prdRequestSeqRef.current) {
        return;
      }

      console.error('Failed to fetch existing PRDs:', error);
      setExistingPrds([]);
    }
  }, [projectId]);

  useEffect(() => {
    void refreshExistingPrds();
  }, [refreshExistingPrds]);

  return {
    existingPrds,
    refreshExistingPrds,
  };
}
