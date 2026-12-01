/**
 * Children started from a small helper process, never forked from the server itself: a fork copies the
 * caller's page tables on its event loop's thread, so in the large server every spawn stalls every socket.
 * Every frequent or per-request spawn in the server goes through here.
 */
export { execFileViaHelper, HelperExecError, type HelperExecOptions, type HelperExecResult } from './exec-file.js';
export { HELPER_LOST_CODE } from './helper-link.js';
export { RemoteChild, spawnViaHelper, type HelperSpawnOptions } from './remote-child.js';
