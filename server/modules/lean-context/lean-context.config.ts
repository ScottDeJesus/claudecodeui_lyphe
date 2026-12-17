/** The service's own default address (`rust/lean-context`, `LEAN_CONTEXT_ADDR`); this is its twin. */
export const DEFAULT_SERVICE_ADDRESS = '127.0.0.1:18470';

/** A chat id as the service accepts it; the only thing a service path is built from. The runtime's seams hold the same pattern. */
export const CHAT_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * The service's base URL from the server's `LEAN_CONTEXT_ADDR` (`host:port`), read once when the module is built. An address that
 * is not a bare `host:port` is reported and the default is used: the service refuses to start on an address it cannot use, so a
 * typo here would otherwise mean every Lean chat answering "not running" with no hint why.
 */
export function resolveServiceUrl(address: string | undefined): string {
  const wanted = address?.trim() ? address.trim() : DEFAULT_SERVICE_ADDRESS;
  const url = parseBareAddress(wanted);
  if (url) return url;
  console.warn(`[lean-context] LEAN_CONTEXT_ADDR is not a host:port (${JSON.stringify(wanted)}); using ${DEFAULT_SERVICE_ADDRESS}`);
  return `http://${DEFAULT_SERVICE_ADDRESS}`;
}

function parseBareAddress(address: string): string | null {
  let url: URL;
  try {
    url = new URL(`http://${address}`);
  } catch {
    return null;
  }
  const isBare = url.port !== '' && url.pathname === '/' && url.search === '' && url.hash === '' && url.username === '' && url.password === '';
  return isBare ? `http://${url.host}` : null;
}
