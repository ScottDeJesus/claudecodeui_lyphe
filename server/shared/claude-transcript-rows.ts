/**
 * Which `<synthetic>` assistant row of a Claude transcript is the CLI's resume placeholder rather than a reply.
 */

import type { AnyRecord } from '@/shared/types.js';

/** The only text of the stand-in reply the CLI writes when it resumes a session whose last row is a user row. */
const RESUME_PLACEHOLDER_TEXT = 'No response requested.';

/**
 * True for the CLI's `<synthetic>` assistant row whose only text is "No response requested." — the
 * stand-in it writes ahead of the operator's next message when a session resumes with a dangling
 * user row (after an interrupt, or an idle resume). It keeps the transcript's turns alternating; it
 * is not the assistant speaking, and read as a reply it answers a message nothing answered.
 *
 * The other `<synthetic>` rows are NOT this: a rate-limit refusal, an expired login or an API error
 * says something the reader needs, and carries `isApiErrorMessage: true`.
 *
 * Twin: `is_resume_placeholder_row` in `rust/transcript-engine/src/search/claude_row.rs`, which
 * transcript search reads with; the two change together.
 */
export function isResumePlaceholderRow(row: AnyRecord): boolean {
  if (row.type !== 'assistant' || row.message?.model !== '<synthetic>') {
    return false;
  }
  const content = row.message?.content;
  if (typeof content === 'string') {
    return content.trim() === RESUME_PLACEHOLDER_TEXT;
  }
  return Array.isArray(content)
    && content.length > 0
    && content.every((part: AnyRecord) => part?.type === 'text' && typeof part.text === 'string' && part.text.trim() === RESUME_PLACEHOLDER_TEXT);
}
