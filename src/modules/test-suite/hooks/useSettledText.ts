import { useEffect, useState } from 'react';

/** What was typed, once the typing has rested `settleMs`: one read for a word, not one a letter. */
export function useSettledText(text: string, settleMs: number): string {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    if (text === settled) return undefined;
    const timer = setTimeout(() => setSettled(text), settleMs);
    return () => clearTimeout(timer);
  }, [text, settled, settleMs]);
  return settled;
}
