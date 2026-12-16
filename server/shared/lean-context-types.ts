/**
 * What the lean-context module answers the Claude runtime for one launch. Produced by the module's `launchFor`; read by the
 * runtime (`claude-lean-seams.ts`), which on `on: true` routes the chat's API traffic and one MCP server through the service
 * at `serviceUrl`. An off launch carrying `refusal` is a chat that must not start (the chat's word is on, but it cannot be served);
 * the runtime ends its turn with that plain line.
 */
export type ChatLeanLaunch =
  | { on: false; refusal?: string }
  | { on: true; serviceUrl: string; dropThinking: boolean };

/** What `GET /api/lean-context/reading` answers: whether Lean serves this provider and model, whether the service is running, and the chat's freed figure. */
export type LeanReading = {
  available: boolean;
  /** The plain line saying why `available` is false; null when it is true. */
  why: string | null;
  running: boolean;
  /** Null when no chat id came or the service did not answer its stats. */
  freedTokens: number | null;
  keys: number | null;
};

/**
 * The two hooks the lean-context module registers with the provider runtime (`useChatLean`); always present on the context,
 * inert until registered (`{ on: false }`, `{ ok: true }`).
 */
export type ChatLeanHooks = {
  /** Reads the chat's word. `onNode` is true for a chat that runs on another machine. */
  launchFor(input: { appSessionId: string; onNode: boolean }): Promise<ChatLeanLaunch>;
  /** Whether the service is running and accepts `upstream` (an origin); the `line` is the plain sentence a refused chat shows. */
  ready(input: { upstream: string }): Promise<{ ok: true } | { ok: false; line: string }>;
};
