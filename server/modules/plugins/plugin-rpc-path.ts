import type express from 'express';

// Case-insensitive because Express routes are: the guard must read a path the way the router does. The plugin rpc proxy forwards the client's own bytes to the plugin, so the stream must still be unread when it gets there.
const PLUGIN_RPC_PATH = /^\/api\/plugins\/[^/?]+\/rpc(?:[/?]|$)/i;

/** True for /api/plugins/:name/rpc/*, the one /api route whose request body belongs to the plugin, not to this server. */
export function isPluginRpcRequest(req: express.Request): boolean {
  return PLUGIN_RPC_PATH.test(req.originalUrl);
}

/** Wraps a body parser so it leaves plugin rpc requests unread; every other request meets the parser as before. */
export function skipForPluginRpc(parser: express.RequestHandler): express.RequestHandler {
  return (req, res, next) => (isPluginRpcRequest(req) ? next() : parser(req, res, next));
}
