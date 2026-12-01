// The lane's target allowlist, on its own so the write plan (`memory-plan.ts`) and the door (`memory.service.ts`) both read
// this one copy without the plan importing the service, which closed a runtime import loop through `memory-assert.ts`.

/**
 * The memory-intake lane's verbs: what a session PROPOSES, and what a person reviews.
 *
 * WHY THIS IS NOT IN `server/modules/kanban`. A candidate has no board, no card, no lane and no
 * `board_id`; its write targets are the operator's own shelves and a project's memory directory; its
 * reader polls and has never consumed a board frame; and its wire types already live in
 * `server/shared/types.ts`. The only thing it once borrowed from the board was the sqlite file, and
 * that file belongs to `modules/database`. So this lane imports NO board module — not the id mint,
 * not a write seam, not a frame — and nothing here records an event row or rings a bell.
 *
 * THE LIFECYCLE MIRRORS THE LESSONS LANE, member for member, with the same opposite-actor split. A
 * session stages (an inert proposal — nothing reaches disk until a person says so); only a person
 * reviews, and an approval WRITES. That is why `stageMemoryCandidate` and `approveMemoryCandidate`
 * are not symmetrical: staging is ungated and takes its actor from the ingest path's own identity,
 * while an approval is a person's act, asserted to disk and recorded on the row.
 *
 * THE READ IS LEAN, THE READ-BY-ID IS FULL. A list serves the queue a person skims — name, target,
 * status, refusal — and never the body; the body arrives from the by-id read for the one candidate
 * that person opens.
 */
export const MEMORY_TARGETS = ['memory', 'topic', 'rules', 'requirements', 'claude'] as const;

/** One of the five sanctioned homes a candidate can name. Anything else is refused at the door. */
export type MemoryTarget = (typeof MEMORY_TARGETS)[number];
