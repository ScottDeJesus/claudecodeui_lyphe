import type { LucideIcon } from 'lucide-react';

import type { Tone } from '@/shared/types';
import { Badge } from '@/shared/ui';

type ProvingBadgeProps = {
  /** The state's tone, which lands on the badge as `data-tone`. */
  tone: Tone;
  /** The glyph that says the state without colour; absent for a figure that says itself (a percent). */
  icon?: LucideIcon;
  /** The state in words, which a reader without the colour reads. */
  words: string;
};

/**
 * A state in the face's one spelling: the kit `Badge` in the state's tone with its glyph and its word, so a state is never
 * colour alone. Phrasing content (`as="span"`), so it stands inside a row that is itself a button.
 *
 * Used by the proving-views module's Bulletin compare screens (a rule's confidence, its verdict and its review flag) and its
 * Shadow scoreboard screens (how a figure moved between two yardsticks, and a job line's outcome).
 */
export function ProvingBadge({ tone, icon: Icon, words }: ProvingBadgeProps) {
  return (
    <Badge as="span" tone={tone} className="max-w-full flex-none gap-1.5 whitespace-nowrap">
      {Icon !== undefined && <Icon className="size-3.5 flex-none" aria-hidden="true" />}
      <span>{words}</span>
    </Badge>
  );
}
