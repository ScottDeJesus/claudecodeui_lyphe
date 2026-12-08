/**
 * The countdown that ends a Shell PTY nobody is attached to. It is armed when the tab's socket closes
 * and re-armed by every chunk the PTY prints while detached, so a CLI still working in a closed tab is
 * kept and only a PTY silent for the whole span is ended.
 */
export const DETACHED_PTY_TIMEOUT_MS = 30 * 60 * 1000;

export type DetachablePtySession = {
  pty: { kill: () => void };
  ws: unknown;
  timeoutId: NodeJS.Timeout | null;
  projectPath: string;
  sessionId: string | null;
};

export function armDetachedPtyKill<T extends DetachablePtySession>(
  sessions: Map<string, T>,
  sessionKey: string,
  session: T,
  timeoutMs: number = DETACHED_PTY_TIMEOUT_MS,
): void {
  if (session.timeoutId) {
    clearTimeout(session.timeoutId);
  }
  session.timeoutId = setTimeout(() => {
    // A reconnect may win just as this timer becomes runnable. Re-check the
    // active socket so a queued cleanup can never kill a reattached PTY.
    if (sessions.get(sessionKey) !== session || session.ws !== null) {
      return;
    }
    console.log(
      `[shell] Ending detached PTY silent for ${Math.round(timeoutMs / 1000)} s (project: ${session.projectPath}, session: ${session.sessionId ?? 'none'})`,
    );
    session.pty.kill();
    sessions.delete(sessionKey);
  }, timeoutMs);
}
