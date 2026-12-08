/**
 * Whether a send must wait because the chat the address names (`/session/:sessionId`) is not yet the
 * session the composer is bound to. While a route switch resolves, the composer still holds the previous
 * chat (or none), so a send would land in the wrong conversation or allocate a second session.
 * An address that names no session (a new chat, the home) never holds a send back.
 */
export function isRouteSessionUnresolved(routeSessionId: string | null, boundSessionId: string | null): boolean {
  return routeSessionId !== null && routeSessionId !== boundSessionId;
}
