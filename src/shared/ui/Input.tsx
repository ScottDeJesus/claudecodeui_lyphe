import * as React from 'react';

import { cn } from '@/shared/utils';

type InputProps = React.InputHTMLAttributes<HTMLInputElement> & {
  /** The value is rejected. Paints the amber border; the sentence belongs to the Field around it. */
  invalid?: boolean;
};

/**
 * The application-wide text input, used by the app-switcher, auth, cerberus, chat, dispatcher,
 * file-tree, heal, kanban, mcp, notes, project-creation-wizard, rnd, roadmap, settings, sidebar, skills,
 * task-master and universe modules — in cerberus, Fleet's search, the time and date fields of a
 * lookup, the sheet's name for a check, and the Enroll dialog's name and description.
 *
 * Paint is `.vv-input` in verve/controls.css. The sizing utilities stay because they are the
 * app's own scale — Verve's padding would resize every input in the app. Under a finger the field
 * is 44px tall (the press a thumb needs) with 16px words, because iOS Safari zooms the page when it
 * focuses a field whose words are under 16px; the desk keeps 36px and 14px. `invalid` is amber,
 * never red (doctrine §5), and never the only signal: Field draws the ▲ and the message.
 */
export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, invalid = false, ...props }, ref) => {
    return (
      <input
        type={type}
        aria-invalid={invalid || undefined}
        className={cn('vv-input flex h-9 finger:h-11 w-full px-3 py-1 text-sm finger:text-base', invalid && 'vv-input--invalid', className)}
        ref={ref}
        {...props}
      />
    );
  }
);

Input.displayName = 'Input';

