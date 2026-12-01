import { useCallback, useEffect, useRef, useState } from 'react';

import { readSummary, sentenceOfFailure } from '@/modules/test-suite/testSuiteWire';
import { useHostWindow } from '@/shared/context/HostWindowContext';
import { useWebSocket } from '@/shared/context/WebSocketContext';
import type { TestSuiteSummary } from '@/shared/test-suite-types';

/** The frames that mean the reading may have moved: a store write, or a socket that was away and may have missed one. */
const READ_AGAIN_FRAMES: ReadonlySet<string> = new Set(['test_suite_changed', 'websocket_reconnected']);

export type TestSuiteRead = {
  /** null until the first summary lands; a later failure keeps the last one. */
  summary: TestSuiteSummary | null;
  error: string | null;
  loading: boolean;
  /** Moves each time a summary lands with a new `at`: the face's lists and its sheet read again on it. */
  turn: number;
  /** Asks the relay to read the door again (fresh=1). */
  refresh: () => void;
};

/**
 * The Test Suite face's head. Read when the face mounts, on each test_suite_changed frame and on websocket_reconnected; never on
 * a clock. A frame that arrives while the page is hidden is remembered and read once at the next visibilitychange to visible,
 * so a hidden tab costs no reading. Only the open face reads: nothing here is mounted in App.tsx or put on the live bus.
 * The newest read wins: an answer that lands after a later read started is dropped.
 */
export function useTestSuite(): TestSuiteRead {
  const { subscribe } = useWebSocket();
  const hostWindow = useHostWindow();
  const [summary, setSummary] = useState<TestSuiteSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [turn, setTurn] = useState(0);
  const latestReadRef = useRef(0);
  const landedAtRef = useRef<number | null>(null);

  const read = useCallback(async (fresh: boolean) => {
    const readNumber = ++latestReadRef.current;
    setLoading(true);
    try {
      const next = await readSummary(fresh);
      if (readNumber !== latestReadRef.current) return;
      setSummary(next);
      setError(null);
      if (landedAtRef.current !== next.at) {
        landedAtRef.current = next.at;
        setTurn((count) => count + 1);
      }
    } catch (caught) {
      if (readNumber !== latestReadRef.current) return;
      setError(sentenceOfFailure(caught));
    } finally {
      if (readNumber === latestReadRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const page = hostWindow.document;
    let missedWhileHidden = false;
    const onVisibility = () => {
      if (page.visibilityState !== 'visible' || !missedWhileHidden) return;
      missedWhileHidden = false;
      void read(false);
    };
    const unsubscribe = subscribe((event) => {
      if (event.kind === undefined || !READ_AGAIN_FRAMES.has(event.kind)) return;
      if (page.visibilityState === 'hidden') {
        missedWhileHidden = true;
        return;
      }
      void read(false);
    });
    page.addEventListener('visibilitychange', onVisibility);
    void read(false);
    return () => {
      unsubscribe();
      page.removeEventListener('visibilitychange', onVisibility);
      // An answer landing after the face closed sets nothing.
      latestReadRef.current += 1;
    };
  }, [hostWindow, read, subscribe]);

  const refresh = useCallback(() => {
    void read(true);
  }, [read]);

  return { summary, error, loading, turn, refresh };
}
