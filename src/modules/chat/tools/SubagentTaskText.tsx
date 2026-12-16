import { useLayoutEffect, useRef, useState } from 'react';

import { cn } from '@/shared/utils';

/**
 * A subagent's task as its panel prints it: six lines, and under them a press that opens the whole of it and folds
 * it again. A prompt runs to thousands of characters and the timeline below is what the panel was opened for, so the
 * cut is a meant one and says so (data-cut). The press stands only where six lines really cut the words, and the
 * words stay words rather than a button: they can be selected, and a screen reader reads them as text.
 */
export function SubagentTaskText({ text }: { text: string }) {
  const wordsRef = useRef<HTMLDivElement>(null);
  // Whether the reader opened it. Local and unsaved on purpose: folded is where every panel starts.
  const [whole, setWhole] = useState(false);
  // Whether six lines cut it at this width. Kept while it stands open, so the press that folds it again stays.
  const [long, setLong] = useState(false);

  useLayoutEffect(() => {
    const words = wordsRef.current;
    if (words === null || whole) return undefined;
    const measure = () => setLong(words.scrollHeight - words.clientHeight > 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(words);
    return () => observer.disconnect();
  }, [text, whole]);

  return (
    <>
      <div ref={wordsRef} data-cut="intended" className={cn('whitespace-pre-wrap break-words', !whole && 'line-clamp-6')}>{text}</div>
      {long && (
        <button
          type="button"
          aria-expanded={whole}
          onClick={() => setWhole((wasWhole) => !wasWhole)}
          className="mt-1 rounded-sm text-xs font-medium text-foreground underline decoration-border underline-offset-2 hover:decoration-current finger:min-h-11"
        >
          {whole ? 'Show less' : 'Show the whole task'}
        </button>
      )}
    </>
  );
}
