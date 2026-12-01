import { useCallback, useEffect, useRef, useState } from 'react';

import { readCasesPage, sentenceOfFailure } from '@/modules/test-suite/testSuiteWire';
import type { CaseListed, SuiteCasesPage, SuiteQuery } from '@/shared/test-suite-types';

/** The rows a new query reads first, and what one more() adds. */
const PAGE = 50;
/** The most rows one request asks for (the relay's own ceiling on limit). */
const MOST_A_REQUEST = 200;

export type SuiteCasesRead = { rows: CaseListed[]; total: number; loading: boolean; error: string | null; more: () => void };

/**
 * The rows of one query, a page at a time. A new query reads its first 50; more() appends the next 50; when turn moves (a new
 * reading landed) the rows on screen are read again from offset 0, as many as are shown, 200 a request, and replace the old
 * ones only once they have all arrived, so a re-read never blanks the list. `query` must keep its identity while it means the
 * same thing (a module constant or a useMemo): a new object is a new query.
 */
export function useSuiteCases(query: SuiteQuery, turn: number): SuiteCasesRead {
  const [rows, setRows] = useState<CaseListed[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Every read that replaces the rows takes a new number; an answer carrying an older one is dropped, more()'s included.
  const generationRef = useRef(0);
  const shownRef = useRef(0);
  const askedQueryRef = useRef<SuiteQuery | null>(null);
  const moreInFlightRef = useRef<number | null>(null);
  // The generation whose replacing read is still out: a more() then would append rows the re-read is about to replace.
  const replacingRef = useRef<number | null>(null);

  useEffect(() => {
    const generation = ++generationRef.current;
    const queryMoved = askedQueryRef.current !== query;
    askedQueryRef.current = query;
    const count = queryMoved ? PAGE : Math.max(PAGE, shownRef.current);
    if (queryMoved) {
      setRows([]);
      setTotal(0);
      shownRef.current = 0;
    }
    setLoading(true);
    replacingRef.current = generation;
    readRows(query, 0, count).then(
      (page) => {
        if (generation !== generationRef.current) return;
        setRows(page.rows);
        setTotal(page.total);
        shownRef.current = page.rows.length;
        setError(null);
      },
      (caught: unknown) => {
        if (generation === generationRef.current) setError(sentenceOfFailure(caught));
      },
    ).finally(() => {
      if (replacingRef.current === generation) replacingRef.current = null;
      if (generation === generationRef.current) setLoading(false);
    });
    return () => {
      generationRef.current += 1;
    };
  }, [query, turn]);

  const more = useCallback(() => {
    const generation = generationRef.current;
    // A second press while the next page is out would ask for the same rows twice.
    if (moreInFlightRef.current === generation || replacingRef.current === generation) return;
    moreInFlightRef.current = generation;
    const offset = shownRef.current;
    setLoading(true);
    readRows(query, offset, PAGE).then(
      (page) => {
        if (generation !== generationRef.current) return;
        setRows((held) => [...held, ...page.rows]);
        setTotal(page.total);
        shownRef.current = offset + page.rows.length;
        setError(null);
      },
      (caught: unknown) => {
        if (generation === generationRef.current) setError(sentenceOfFailure(caught));
      },
    ).finally(() => {
      if (moreInFlightRef.current === generation) moreInFlightRef.current = null;
      if (generation === generationRef.current) setLoading(false);
    });
  }, [query]);

  return { rows, total, loading, error, more };
}

/** `count` rows from `offset`, asked MOST_A_REQUEST at a time; stops early when the list runs out. */
async function readRows(query: SuiteQuery, offset: number, count: number): Promise<SuiteCasesPage> {
  const rows: CaseListed[] = [];
  let page: SuiteCasesPage;
  let limit: number;
  do {
    limit = Math.min(MOST_A_REQUEST, count - rows.length);
    page = await readCasesPage(query, offset + rows.length, limit);
    rows.push(...page.rows);
  } while (rows.length < count && page.rows.length === limit && offset + rows.length < page.total);
  return { ...page, offset, rows };
}
