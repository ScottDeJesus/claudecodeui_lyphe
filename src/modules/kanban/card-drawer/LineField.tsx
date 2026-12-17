import type { ComponentPropsWithoutRef } from 'react';

/**
 * ONE LINE OF THE OPEN CARD, READ WHOLE: its title, a tag, a step, a step's note, an issue, an answer in the reader's own words.
 *
 * It is a one-row `<textarea>` and never an `<input>`: an input cannot wrap, so a text longer than the Opening is wide was cut at
 * its right edge, mid-word. A one-row textarea under `field-sizing: content` (`.bug-field`, bugScreen.css) is one line while its
 * words fit and as many as they take when they do not, with nothing scrolling inside it.
 *
 * IT STILL HOLDS ONE LINE OF TEXT. Enter never types a line break: it is handed to `onEnter` (add, save, or leave the field), and
 * a line break that arrives in a paste becomes a space, with the caret left where the paste ended. `keepBreaks` is for the one
 * text that is read on the lines it was written on (a step's note): the breaks it already holds stay, and Enter is still its save.
 *
 * Rendered by DrawerTitle and DrawerBody (DrawerBody.tsx), DrawerChecklist, DrawerIssuesAndTokens and DrawerQuestions.
 */
type LineFieldProps = Omit<ComponentPropsWithoutRef<'textarea'>, 'value' | 'onChange' | 'onKeyDown' | 'rows' | 'className'> & {
  /** The draft, held by the section that saves it. */
  value: string;
  /** Every change of the draft, already free of line breaks unless `keepBreaks`. */
  onValue: (next: string) => void;
  /** Enter, outside an IME composition. It is handed the field, so a caller that saves on blur can leave it. */
  onEnter?: (field: HTMLTextAreaElement) => void;
  /** Leave the line breaks the text already holds. */
  keepBreaks?: boolean;
  /** A class beside `bug-field`: the title's type. */
  className?: string;
};

const LINE_BREAKS = /\s*[\r\n]+\s*/g;

export function LineField({ value, onValue, onEnter, keepBreaks = false, className, ...rest }: LineFieldProps) {
  return (
    <textarea
      {...rest}
      rows={1}
      value={value}
      onChange={(event) => {
        const field = event.target;
        const typed = field.value;
        if (keepBreaks || !/[\r\n]/.test(typed)) {
          onValue(typed);
          return;
        }
        // The caret stays where the paste ended: its place in what arrived, less what each replaced run before it gave up. The
        // field is written here, caret and all, so the render that follows finds its value already right and moves nothing;
        // left to that render, the rewritten value would throw the caret to the end.
        const arrived = field.selectionStart;
        let caret = arrived;
        const next = typed.replace(LINE_BREAKS, (run: string, at: number) => {
          if (at < arrived) caret -= Math.min(run.length, arrived - at) - 1;
          return ' ';
        });
        field.value = next;
        field.setSelectionRange(caret, caret);
        onValue(next);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        onEnter?.(event.currentTarget);
      }}
      className={className ? `bug-field ${className}` : 'bug-field'}
    />
  );
}
