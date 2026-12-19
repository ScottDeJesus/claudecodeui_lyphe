/** One small mark of a chart row: a word or two, never a sentence. */
type RowMark = { key: string; words: string };

/**
 * Used by the analytics module's Usage-saving mode and Lean context sections, under a chart row's name (their PairBars and
 * StackBars rows): the row's own facts (its model, its files, a gate sent back, a compaction) as quiet chips, read at a glance and
 * never as a sentence. Nothing at all when the row has no mark.
 */
export function RowMarks({ marks }: { marks: RowMark[] }) {
  if (marks.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {marks.map((mark) => (
        <span key={mark.key} className="rounded-[3px] border border-border px-1.5 text-[11px] leading-[18px] text-muted-foreground" data-row-mark={mark.key}>
          {mark.words}
        </span>
      ))}
    </span>
  );
}
