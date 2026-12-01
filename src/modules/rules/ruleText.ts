/**
 * How a rule's own text is set where its row opens: the app's prose at the row's size. A rule's text may open with its own
 * heading (a CLAUDE.md section does); under its row that heading is detail, so every heading here is set at the size and the
 * weight of the title that opened it, never above.
 */
export const RULE_TEXT =
  'prose prose-sm max-w-none break-words dark:prose-invert [&>*:first-child]:mt-0 [&_h1]:text-sm [&_h1]:font-medium [&_h2]:text-sm [&_h2]:font-medium [&_h3]:text-sm [&_h3]:font-medium [&_h4]:text-sm [&_h4]:font-medium';
