import { useEffect, useRef, useState } from 'react';

import { caseKey } from '@/modules/test-suite/suiteWords';
import type { CaseKey } from '@/modules/test-suite/suiteWords';
import { readCaseWhole, sentenceOfFailure } from '@/modules/test-suite/testSuiteWire';
import type { CaseWhole } from '@/shared/test-suite-types';

export type SuiteCaseRead = { whole: CaseWhole | null; loading: boolean; error: string | null };

/**
 * One case whole, for the open sheet: read when key is set and again when turn moves while it is. A turn's re-read keeps the
 * case on screen until the new one lands; another case blanks it first. A closed sheet (key null) reads nothing and keeps the
 * last case, so the sheet closes over what it showed.
 */
export function useSuiteCase(key: CaseKey | null, turn: number): SuiteCaseRead {
  const suite = key?.suite ?? null;
  const name = key?.name ?? null;
  const [whole, setWhole] = useState<CaseWhole | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shownRef = useRef<string | null>(null);

  useEffect(() => {
    if (suite === null || name === null) return undefined;
    const asked = caseKey({ suite, name });
    if (shownRef.current !== asked) {
      setWhole(null);
      setError(null);
      shownRef.current = asked;
    }
    let live = true;
    setLoading(true);
    readCaseWhole(suite, name).then(
      (next) => {
        if (!live) return;
        setWhole(next);
        setError(null);
      },
      (caught: unknown) => {
        if (live) setError(sentenceOfFailure(caught));
      },
    ).finally(() => {
      if (live) setLoading(false);
    });
    return () => {
      live = false;
    };
  }, [suite, name, turn]);

  return { whole, loading, error };
}
