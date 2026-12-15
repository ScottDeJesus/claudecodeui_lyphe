import type { NotSaved } from '@/modules/settings/hooks/notSaved';
import { useNotSavedWords } from '@/modules/settings/hooks/useNotSavedWords';

/**
 * THE LINE A REFUSED WRITE LEAVES UNDER ITS CONTROL: "Not saved:" and the server's own sentence. The row has already snapped back to
 * what the file holds, and a snap-back with no words reads as a save that worked. Amber with its mark, and `role="alert"` so it is
 * spoken when it arrives. Draws nothing while there is no refusal.
 *
 * For a row whose control is not a `Field` (a dropdown), and for a row with no value to draw; a `Field` carries the same words in its
 * own error slot. Used by `RunnerCrewRow`, `RunnerBugBoardRow` and `RunnerGeminiBudgetRow`.
 */
export default function NotSavedLine({ problem }: { problem: NotSaved | null }) {
  const words = useNotSavedWords();
  if (problem === null) return null;
  return (
    <p role="alert" data-tone="warn" data-not-saved="" className="mt-2 text-xs font-medium break-words text-tone-ink">
      <span aria-hidden="true">▲ </span>
      {words(problem)}
    </p>
  );
}
