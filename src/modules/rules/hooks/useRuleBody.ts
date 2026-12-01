import { useEffect, useRef, useState } from 'react';

import { rulesAnswer } from '@/modules/rules/hooks/useRulesRead';
import { api } from '@/shared/api';
import type { DocstoreRuleBody } from '@/shared/rules-types';

/**
 * One DocStore row's body, read on the row's FIRST open and held by the row alone: hundreds of rows are listed and only the ones
 * he opens are read. A read that failed is tried again on the next open.
 */
export function useRuleBody(token: string, open: boolean): { body: DocstoreRuleBody | undefined; bodyError: string | null } {
  const [body, setBody] = useState<DocstoreRuleBody | undefined>(undefined);
  const [bodyError, setBodyError] = useState<string | null>(null);
  const askedRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!open || askedRef.current) return;
    askedRef.current = true;
    setBodyError(null);
    void (async () => {
      try {
        const answer = await rulesAnswer<{ row: DocstoreRuleBody }>(await api.rules.docstoreRow(token));
        if (mountedRef.current) setBody(answer.row);
      } catch (caught) {
        askedRef.current = false;
        if (mountedRef.current) setBodyError(caught instanceof Error ? caught.message : String(caught));
      }
    })();
  }, [open, token]);

  return { body, bodyError };
}
