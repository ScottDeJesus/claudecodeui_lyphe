/**
 * The four plain sentences Lean context shows a person, word for word as the design writes them. A refused chat's turn ends
 * with one of them as its error row; the composer's chip shows them as titles. They are exported from the module's barrel so no
 * other file restates one.
 */

export const DOWN_LINE =
  'Lean context is on for this chat, but its service is not running. Start it with "systemctl --user start cloudcli-lean", or turn Lean off for this chat.';

/** A template: `<origin>` stands where the chat's API endpoint goes; `upstreamLineFor` fills it. */
export const UPSTREAM_LINE =
  "Lean context's service does not accept this chat's API endpoint (<origin>). Add it to LEAN_CONTEXT_UPSTREAMS for cloudcli-lean, or turn Lean off for this chat.";

export const REMOTE_LINE = 'Lean context works only for chats that run on this machine. Turn Lean off for this chat.';

export const MODEL_LINE = 'Lean context works on Opus and Fable chats only.';

/** UPSTREAM_LINE for one origin. */
export function upstreamLineFor(origin: string): string {
  return UPSTREAM_LINE.replace('<origin>', origin);
}
